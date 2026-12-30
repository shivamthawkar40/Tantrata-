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
use App\Services\WhatsAppService;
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
        $user = $request->user();
        if ($user && !$user->isAdmin()) {
            $visibleIds = Client::visibleTo($user)->pluck('id')->all();
            $billings = $billings->filter(fn ($b) => in_array((int) $b->client_id, $visibleIds, true))->values();
        }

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
            'due_date' => 'nullable|string|max:60',
            'due_amount' => 'nullable|numeric|min:0',
            'total_due_override' => 'nullable|numeric|min:0',
            'total_paid_override' => 'nullable|numeric|min:0',
            'frequency' => 'nullable|string|max:80',
            'is_paid_invoice' => 'nullable|boolean',
            'invoice_mode' => 'nullable|string|in:paid,project,due',
            'invoice_status' => 'nullable|string|max:40',
            'invoice_ref' => 'nullable|string|max:60',
            'upi_id' => 'nullable|string|max:120',
            'start_date' => 'nullable|string|max:40',
            'project_due_date' => 'nullable|string|max:40',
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

        $invoiceMode = $validated['invoice_mode'] ?? (!empty($validated['is_paid_invoice']) ? 'paid' : ((!empty($validated['due_label']) && empty($validated['history'])) ? 'due' : 'project'));
        $isPaidInvoice = $invoiceMode === 'paid' || !empty($validated['is_paid_invoice']);
        $isDueInvoice = $invoiceMode === 'due';
        $isSingleEntry = !$isPaidInvoice && !$isDueInvoice && (!empty($validated['payment_id']) || !empty($validated['due_label']));
        $effectivePaidTotal = array_key_exists('total_paid_override', $validated) && $validated['total_paid_override'] !== null
            ? (float) $validated['total_paid_override']
            : $paidTotal;
        $remainingAmount = $isPaidInvoice ? 0.0 : $duePayment;
        $frequencyLabel = trim((string) ($validated['frequency'] ?? $project->billing_frequency ?? $project->service?->billing_cycle ?? ''));
        if ($frequencyLabel === '') {
            $frequencyLabel = '-';
        }
        $invoiceRef = !empty($validated['invoice_ref'])
            ? (string) $validated['invoice_ref']
            : 'INV-' . str_pad((string) $project->id, 4, '0', STR_PAD_LEFT);
        $invoiceStatus = strtoupper(trim((string) ($validated['invoice_status'] ?? '')));
        if ($invoiceStatus === '') {
            if ($isPaidInvoice) {
                $invoiceStatus = 'FULL PAID';
            } elseif ($isDueInvoice) {
                $invoiceStatus = 'DUE';
            } elseif ($totalQuoted > 0 && $effectivePaidTotal >= $totalQuoted) {
                $invoiceStatus = 'FULL PAID';
            } elseif ($effectivePaidTotal > 0) {
                $invoiceStatus = 'PARTIAL PAID';
            } else {
                $invoiceStatus = 'UNPAID';
            }
        }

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
            'client_company' => $client->company_name,
            'client_email' => $client->email,
            'client_phone' => $client->phone,
            'project_name' => $project->project_name ?: ($project->service?->name ?? 'Project'),
            'service_name' => $project->service?->name ?? 'Service',
            'frequency' => $frequencyLabel,
            'invoice_ref' => $invoiceRef,
            'invoice_mode' => $invoiceMode,
            'invoice_status' => $invoiceStatus,
            'issue_date' => now()->format('d/m/Y'),
            'start_date' => $validated['start_date'] ?? ($project->start_date ? Carbon::parse($project->start_date)->format('d/m/Y') : '-'),
            'project_due_date' => $validated['project_due_date'] ?? ($project->end_date ? Carbon::parse($project->end_date)->format('d/m/Y') : '-'),
            'is_paid_invoice' => $isPaidInvoice,
            'is_due_invoice' => $isDueInvoice,
            'total_quoted' => $totalQuoted,
            'total_quoted_formatted' => $this->formatInr($totalQuoted),
            'total_paid_formatted' => $this->formatInr($effectivePaidTotal),
            'remaining_formatted' => $this->formatInr($remainingAmount),
            'due_amount' => $isPaidInvoice ? 0.0 : $duePayment,
            'due_amount_formatted' => $this->formatInr($isPaidInvoice ? 0.0 : $duePayment),
            'due_label' => $validated['due_label'] ?? null,
            'due_date' => $validated['due_date'] ?? null,
            'is_single_entry' => $isSingleEntry,
            'history' => $historyRows,
            'upi_id' => $validated['upi_id'] ?? ($actor?->company_upi_id ?? null),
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

    public function sendInvoiceBoth(Request $request, WhatsAppService $whatsApp): JsonResponse
    {
        $validated = $request->validate([
            'client_id' => 'required|exists:clients,id',
            'project_id' => 'required|exists:projects,id',
            'invoice_mode' => 'nullable|string|in:paid,project,due',
            'invoice_status' => 'nullable|string|max:40',
            'invoice_ref' => 'nullable|string|max:60',
            'frequency' => 'nullable|string|max:80',
            'start_date' => 'nullable|string|max:40',
            'project_due_date' => 'nullable|string|max:40',
            'due_label' => 'nullable|string|max:120',
            'due_date' => 'nullable|string|max:60',
            'due_amount' => 'nullable|numeric|min:0',
            'total_due_override' => 'nullable|numeric|min:0',
            'total_paid_override' => 'nullable|numeric|min:0',
            'upi_id' => 'nullable|string|max:120',
            'history' => 'nullable|array',
            'whatsapp_caption' => 'nullable|string|max:2000',
            'pdf_base64' => 'nullable|string',
            'pdf_filename' => 'nullable|string|max:180',
            'send_email' => 'nullable|boolean',
            'send_whatsapp' => 'nullable|boolean',
        ]);

        $client = Client::findOrFail((int) $validated['client_id']);
        $project = Project::with(['service'])->findOrFail((int) $validated['project_id']);

        $doEmail = $validated['send_email'] ?? true;
        $doWhatsApp = $validated['send_whatsapp'] ?? true;

        $pdfBinary = null;
        if (!empty($validated['pdf_base64'])) {
            $rawB64 = $validated['pdf_base64'];
            if (str_contains($rawB64, ',')) {
                $rawB64 = substr($rawB64, strpos($rawB64, ',') + 1);
            }
            $decoded = base64_decode($rawB64, true);
            if ($decoded !== false) {
                $pdfBinary = $decoded;
            }
        }
        $pdfFilename = preg_replace('/[^a-zA-Z0-9._-]+/', '_', (string) ($validated['pdf_filename'] ?? 'Invoice.pdf')) ?: 'Invoice.pdf';
        if (!str_ends_with(strtolower($pdfFilename), '.pdf')) {
            $pdfFilename .= '.pdf';
        }

        $totalQuoted = (float) ($project->total_price_quoted ?? $project->price ?? 0);
        $paidTotal = (float) ($validated['total_paid_override'] ?? 0);
        $remaining = (float) ($validated['total_due_override'] ?? ($validated['due_amount'] ?? max(0.0, $totalQuoted - $paidTotal)));
        $invoiceMode = $validated['invoice_mode'] ?? 'project';
        $isPaid = $invoiceMode === 'paid';
        $isDue = $invoiceMode === 'due';
        $statusText = strtoupper(trim((string) ($validated['invoice_status'] ?? ($isPaid ? 'FULL PAID' : ($isDue ? 'DUE' : ($paidTotal > 0 ? 'PARTIAL PAID' : 'UNPAID'))))));
        $invoiceRef = (string) ($validated['invoice_ref'] ?? ('INV-' . str_pad((string) $project->id, 4, '0', STR_PAD_LEFT)));
        $frequencyLabel = (string) ($validated['frequency'] ?? $project->billing_frequency ?? $project->service?->billing_cycle ?? '-');
        $upiId = (string) ($validated['upi_id'] ?? config('services.tantrata.upi_id', 'tantrata@upi'));

        $actor = $request->user();
        $adminContact = $actor?->phone ?: User::whereIn('role', ['admin', 'super_admin'])->whereNotNull('phone')->value('phone');

        $historyRows = [];
        foreach (($validated['history'] ?? []) as $h) {
            $historyRows[] = [
                'date' => (string) ($h['date'] ?? '-'),
                'amount' => $this->formatInr((float) ($h['amount'] ?? 0)),
                'frequency' => (string) ($h['frequency'] ?? $frequencyLabel),
                'status' => (string) ($h['status'] ?? 'Paid'),
                'notes' => (string) ($h['notes'] ?? '-'),
                'is_due' => !empty($h['is_due']),
            ];
        }

        $emailSent = false;
        $emailMessage = 'Skipped';
        if ($doEmail) {
            if (empty($client->email)) {
                $emailMessage = "No email address saved for {$client->name}.";
            } else {
                $mailPayload = [
                    'client_name' => $client->name,
                    'client_company' => $client->company_name,
                    'client_email' => $client->email,
                    'client_phone' => $client->phone,
                    'project_name' => $project->project_name ?: ($project->service?->name ?? 'Project'),
                    'service_name' => $project->service?->name ?? 'Service',
                    'frequency' => $frequencyLabel,
                    'invoice_ref' => $invoiceRef,
                    'invoice_mode' => $invoiceMode,
                    'invoice_status' => $statusText,
                    'issue_date' => now()->format('d/m/Y'),
                    'start_date' => $validated['start_date'] ?? ($project->start_date ? Carbon::parse($project->start_date)->format('d/m/Y') : '-'),
                    'project_due_date' => $validated['project_due_date'] ?? ($project->end_date ? Carbon::parse($project->end_date)->format('d/m/Y') : '-'),
                    'is_paid_invoice' => $isPaid,
                    'is_due_invoice' => $isDue,
                    'total_quoted' => $totalQuoted,
                    'total_quoted_formatted' => $this->formatInr($totalQuoted),
                    'total_paid_formatted' => $this->formatInr($paidTotal),
                    'remaining_formatted' => $this->formatInr($isPaid ? 0.0 : $remaining),
                    'due_amount' => $isPaid ? 0.0 : $remaining,
                    'due_amount_formatted' => $this->formatInr($isPaid ? 0.0 : $remaining),
                    'due_label' => $validated['due_label'] ?? null,
                    'due_date' => $validated['due_date'] ?? null,
                    'is_single_entry' => false,
                    'history' => $historyRows,
                    'upi_id' => $upiId,
                    'admin_contact' => $adminContact,
                ];

                $defaultMailer = config('mail.default', 'log');
                try {
                    Mail::to($client->email)->send(new ProjectPaymentSummaryMail($mailPayload, $pdfBinary, $pdfFilename));
                    $emailSent = true;
                    $isLogged = in_array($defaultMailer, ['log', 'array'], true);
                    $emailMessage = $isLogged
                        ? "Invoice email prepared & logged for {$client->email} (MAIL_MAILER={$defaultMailer})."
                        : "Invoice email with PDF sent to {$client->email}.";
                } catch (\Throwable $e) {
                    $emailMessage = 'Failed to send email: ' . $e->getMessage();
                }
            }
        }

        $waResult = [
            'configured' => $whatsApp->isConfigured(),
            'sent' => false,
            'message' => 'Skipped',
            'provider' => $whatsApp->provider() ?: 'none',
        ];
        if ($doWhatsApp) {
            $caption = trim((string) ($validated['whatsapp_caption'] ?? ''));
            if ($caption === '') {
                $caption = "*Tantrata Solution Pvt. Ltd.*\n\nHello *{$client->name}*,\n\nPlease find attached your *{$statusText}* invoice ({$invoiceRef}) for *{$project->project_name}*.\n• Balance Due: *₹" . $this->formatInr($isPaid ? 0.0 : $remaining) . "*\n\nRegards,\nTantrata Solution Pvt. Ltd. 😊";
            }
            $waResult = $whatsApp->sendDocument($client->phone, $caption, $pdfBinary, $pdfFilename);
        }

        $summaryMessage = $emailSent && $waResult['sent']
            ? 'Invoice sent via Email and WhatsApp successfully.'
            : ($emailSent && !$waResult['configured']
                ? 'Email sent successfully. WhatsApp API not configured.'
                : ($emailSent ? $emailMessage : $emailMessage));

        return response()->json([
            'email_sent' => $emailSent,
            'email_message' => $emailMessage,
            'whatsapp_configured' => $waResult['configured'],
            'whatsapp_api_configured' => $waResult['configured'],
            'whatsapp_sent' => $waResult['sent'],
            'whatsapp_provider' => $waResult['provider'] ?? 'none',
            'whatsapp_message' => $waResult['message'],
            'message' => $summaryMessage,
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
