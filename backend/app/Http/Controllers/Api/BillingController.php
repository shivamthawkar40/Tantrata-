<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\StoreBillingRequest;
use App\Http\Requests\UpdateBillingRequest;
use App\Http\Resources\BillingResource;
use App\Mail\ProjectPaymentSummaryMail;
use App\Models\Billing;
use App\Models\Client;
use App\Models\Project;
use App\Models\User;
use App\Services\BillingService;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Support\Facades\Mail;

class BillingController extends Controller
{
    public function __construct(
        private readonly BillingService $billingService,
    ) {
    }

    public function index(Request $request): AnonymousResourceCollection
    {
        $billings = $this->billingService->list($request->only(['status', 'client_id']));

        return BillingResource::collection($billings);
    }

    public function store(StoreBillingRequest $request): JsonResponse
    {
        $billing = $this->billingService->create($request->validated());

        return (new BillingResource($billing))
            ->response()
            ->setStatusCode(201);
    }

    public function show(Billing $billing): BillingResource
    {
        $billing->load(['client', 'service']);

        return new BillingResource($billing);
    }

    public function update(UpdateBillingRequest $request, Billing $billing): BillingResource
    {
        $updated = $this->billingService->update($billing, $request->validated());

        return new BillingResource($updated);
    }

    public function markPaid(Billing $billing): BillingResource
    {
        $updated = $this->billingService->markPaid($billing);

        return new BillingResource($updated);
    }

    public function destroy(Billing $billing): JsonResponse
    {
        $this->billingService->delete($billing);

        return response()->json(['message' => 'Billing deleted']);
    }

    public function sendProjectEmail(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'client_id' => 'required|exists:clients,id',
            'project_id' => 'required|exists:projects,id',
            'payment_id' => 'nullable|integer',
            'due_label' => 'nullable|string|max:120',
            'due_amount' => 'nullable|numeric|min:0',
            'total_due_override' => 'nullable|numeric|min:0',
            'total_paid_override' => 'nullable|numeric|min:0',
            'frequency' => 'nullable|string|max:80',
            'is_paid_invoice' => 'nullable|boolean',
            'history' => 'nullable|array',
        ]);

        $client = Client::findOrFail((int) $validated['client_id']);
        $project = Project::with(['service'])->findOrFail((int) $validated['project_id']);

        if (empty($client->email)) {
            return response()->json([
                'message' => "Client \"{$client->name}\" does not have an email address saved.",
            ], 422);
        }

        $totalQuoted = (float) ($project->total_price_quoted ?? $project->price ?? 0);
        $bills = Billing::where('client_id', $client->id)
            ->where(function ($q) use ($project) {
                $q->where('project_id', $project->id);
                if (!empty($project->project_name)) {
                    $q->orWhere(function ($sub) use ($project) {
                        $sub->whereNull('project_id')->where('domain_or_project', $project->project_name);
                    });
                }
            })
            ->latest('billing_date')
            ->get();

        $paidTotal = (float) $bills
            ->filter(fn ($b) => in_array(strtolower((string) $b->status), ['paid', 'full paid', 'partial paid', 'advance'], true))
            ->sum('amount');

        $duePayment = array_key_exists('due_amount', $validated) && $validated['due_amount'] !== null
            ? (float) $validated['due_amount']
            : (array_key_exists('total_due_override', $validated) && $validated['total_due_override'] !== null
                ? (float) $validated['total_due_override']
                : max(0.0, $totalQuoted - $paidTotal));

        $isPaidInvoice = !empty($validated['is_paid_invoice']);
        $isSingleEntry = !$isPaidInvoice && (!empty($validated['payment_id']) || !empty($validated['due_label']));
        $effectivePaidTotal = array_key_exists('total_paid_override', $validated) && $validated['total_paid_override'] !== null
            ? (float) $validated['total_paid_override']
            : $paidTotal;
        $remainingAmount = $isPaidInvoice ? 0.0 : $duePayment;
        $frequencyLabel = trim((string) ($validated['frequency'] ?? $project->billing_frequency ?? $project->service?->billing_cycle ?? ''));
        if ($frequencyLabel === '') {
            $frequencyLabel = '-';
        }
        $invoiceRef = 'INV-' . str_pad((string) $project->id, 4, '0', STR_PAD_LEFT);

        $historyRows = [];
        if (!$isSingleEntry) {
            if (!empty($validated['history']) && is_array($validated['history'])) {
                foreach ($validated['history'] as $h) {
                    $historyRows[] = [
                        'date' => (string) ($h['date'] ?? '-'),
                        'amount' => $this->formatInr((float) ($h['amount'] ?? 0)),
                        'frequency' => (string) ($h['frequency'] ?? $frequencyLabel),
                        'status' => (string) ($h['status'] ?? 'Paid'),
                        'notes' => (string) ($h['notes'] ?? '-'),
                        'is_due' => !empty($h['is_due']),
                    ];
                }
            } else {
                foreach ($bills as $b) {
                    $st = ucfirst(strtolower((string) ($b->status ?? 'paid')));
                    $historyRows[] = [
                        'date' => $b->billing_date ? Carbon::parse($b->billing_date)->format('d/m/Y') : '-',
                        'amount' => $this->formatInr((float) $b->amount),
                        'frequency' => $frequencyLabel,
                        'status' => $st,
                        'notes' => (string) ($b->notes ?: '-'),
                        'is_due' => strtolower($st) !== 'paid',
                    ];
                }
            }
        }

        $actor = $request->user();
        $adminContact = $actor?->phone ?: User::whereIn('role', ['admin', 'super_admin'])->whereNotNull('phone')->value('phone');

        $mailPayload = [
            'client_name' => $client->name,
            'client_email' => $client->email,
            'client_phone' => $client->phone,
            'project_name' => $project->project_name ?: ($project->service?->name ?? 'Project'),
            'service_name' => $project->service?->name ?? 'Service',
            'frequency' => $frequencyLabel,
            'invoice_ref' => $invoiceRef,
            'is_paid_invoice' => $isPaidInvoice,
            'total_quoted' => $totalQuoted,
            'total_quoted_formatted' => $this->formatInr($totalQuoted),
            'total_paid_formatted' => $this->formatInr($effectivePaidTotal),
            'remaining_formatted' => $this->formatInr($remainingAmount),
            'due_amount' => $isPaidInvoice ? 0.0 : $duePayment,
            'due_amount_formatted' => $this->formatInr($isPaidInvoice ? 0.0 : $duePayment),
            'due_label' => $validated['due_label'] ?? null,
            'is_single_entry' => $isSingleEntry,
            'history' => $historyRows,
            'admin_contact' => $adminContact,
        ];

        $defaultMailer = config('mail.default', 'log');
        try {
            Mail::to($client->email)->send(new ProjectPaymentSummaryMail($mailPayload));
        } catch (\Throwable $e) {
            return response()->json([
                'message' => 'Failed to send email: ' . $e->getMessage(),
            ], 500);
        }

        $isLogged = in_array($defaultMailer, ['log', 'array'], true);
        return response()->json([
            'status' => $isLogged ? 'logged' : 'sent',
            'message' => $isLogged
                ? "Email prepared & logged for {$client->email} (MAIL_MAILER={$defaultMailer})."
                : "Email sent successfully to {$client->email}.",
        ]);
    }

    private function formatInr(float $value): string
    {
        $fixed = number_format($value, 2, '.', '');
        [$intPart, $decPart] = explode('.', $fixed);
        if (strlen($intPart) <= 3) {
            return "{$intPart}.{$decPart}";
        }
        $last3 = substr($intPart, -3);
        $rest = substr($intPart, 0, -3);
        return preg_replace('/\B(?=(\d{2})+(?!\d))/', ',', $rest) . ",{$last3}.{$decPart}";
    }
}
