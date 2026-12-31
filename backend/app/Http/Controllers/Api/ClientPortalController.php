<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\Billing;
use App\Models\Client;
use App\Models\NotificationLog;
use App\Models\Project;
use App\Models\Reminder;
use App\Models\User;
use App\Support\SimpleInvoicePdf;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Collection;

class ClientPortalController extends Controller
{
    private function resolveClient(Request $request): Client
    {
        $user = $request->user();
        abort_if(!$user || !$user->client_id, 403, 'Client profile not linked to this account.');
        $client = Client::find($user->client_id);
        abort_if(!$client, 404, 'Client record not found.');
        return $client;
    }

    private function getClientProjectsWithTotals(Client $client): Collection
    {
        $projects = Project::query()
            ->where('client_id', $client->id)
            ->with([
                'service:id,name,billing_cycle',
                'staff:id,name,email,phone',
                'billings' => fn ($q) => $q->orderByDesc('payment_date')->orderByDesc('billing_date')->orderByDesc('id'),
                'projectServices' => fn ($q) => $q->with([
                    'service:id,name,billing_cycle',
                    'staff:id,name',
                    'payments' => fn ($pq) => $pq->orderByDesc('payment_date')->orderByDesc('id'),
                    'periods' => fn ($pr) => $pr->orderByDesc('period_number'),
                ]),
            ])
            ->orderByDesc('id')
            ->get();

        $today = Carbon::today('Asia/Kolkata');

        return $projects->map(function (Project $p) use ($today) {
            $quoted = (float) ($p->total_price_quoted ?? $p->price ?? 0);
            if ($quoted <= 0 && $p->projectServices->isNotEmpty()) {
                $quoted = (float) $p->projectServices->sum('total_cost');
            }

            $paidBillings = $p->billings->filter(fn (Billing $b) => strtolower((string) $b->status) === 'paid');
            $paid = (float) $paidBillings->sum('amount');
            if ($paid <= 0 && $p->projectServices->isNotEmpty()) {
                $paid = (float) $p->projectServices->sum(fn ($ps) => $ps->payments->sum('amount'));
            }

            $due = max(0.0, round($quoted - $paid, 2));
            $paidPct = $quoted > 0 ? min(100, (int) round(($paid / $quoted) * 100)) : ($paid > 0 ? 100 : 0);
            $paymentStatus = $due <= 0.009 && $quoted > 0
                ? 'Full Paid'
                : ($paid > 0 ? 'Partial Paid' : 'Unpaid');

            $dueDateRaw = $p->end_date ?? $p->hosting_expiry ?? $p->domain_expiry;
            if (!$dueDateRaw) {
                $latestRenewal = $p->billings->whereNotNull('renewal_date')->sortByDesc('renewal_date')->first();
                $dueDateRaw = $latestRenewal?->renewal_date?->toDateString();
            }

            $daysLeft = null;
            if ($dueDateRaw) {
                try {
                    $dueCarbon = Carbon::parse($dueDateRaw, 'Asia/Kolkata')->startOfDay();
                    $daysLeft = (int) $today->diffInDays($dueCarbon, false);
                } catch (\Throwable) {
                    $daysLeft = null;
                }
            }

            $freqRaw = strtolower((string) ($p->frequency ?: $p->payment_plan ?: $p->service?->billing_cycle ?: 'one_time'));
            $freqLabel = match ($freqRaw) {
                'monthly', 'month' => 'Monthly',
                'quarterly', 'quarter' => 'Quarterly',
                'half_yearly', 'semi_annual', '6_months' => 'Half-Yearly',
                'yearly', 'annual', 'year' => 'Yearly',
                default => 'One Time',
            };

            $staffMembers = collect();
            if ($p->staff) {
                $staffMembers->push([
                    'id' => $p->staff->id,
                    'name' => $p->staff->name,
                    'initials' => $this->initials($p->staff->name),
                ]);
            }
            foreach ($p->projectServices as $ps) {
                if ($ps->staff && !$staffMembers->contains('id', $ps->staff->id)) {
                    $staffMembers->push([
                        'id' => $ps->staff->id,
                        'name' => $ps->staff->name,
                        'initials' => $this->initials($ps->staff->name),
                    ]);
                }
            }

            $invoiceRef = 'INV-' . str_pad((string) $p->id, 4, '0', STR_PAD_LEFT);

            return [
                'id' => $p->id,
                'invoice_ref' => $invoiceRef,
                'project_name' => $p->project_name ?: ($p->service?->name ?: 'Project #' . $p->id),
                'service_name' => $p->service?->name ?: ($p->projectServices->first()?->service_name ?: 'General Service'),
                'domain_name' => $p->domain_name,
                'hosting_provider' => $p->hosting_provider,
                'start_date' => $p->start_date,
                'due_date' => $dueDateRaw,
                'days_left' => $daysLeft,
                'frequency' => $freqRaw,
                'frequency_label' => $freqLabel,
                'status' => $p->status ?: ($paymentStatus === 'Full Paid' ? 'Completed' : 'Active'),
                'payment_status' => $paymentStatus,
                'quoted' => round($quoted, 2),
                'paid' => round($paid, 2),
                'due' => $due,
                'paid_pct' => $paidPct,
                'notes' => $p->project_notes,
                'assigned_team' => $staffMembers->values()->all(),
                'billings' => $p->billings->values()->map(fn (Billing $b) => [
                    'id' => $b->id,
                    'project_id' => $b->project_id,
                    'amount' => round((float) $b->amount, 2),
                    'status' => $b->status,
                    'billing_date' => $b->billing_date?->toDateString(),
                    'payment_date' => $b->payment_date?->toDateString() ?? $b->paid_at?->toDateString(),
                    'renewal_date' => $b->renewal_date?->toDateString(),
                    'notes' => $b->notes,
                ])->all(),
                'services' => $p->projectServices->values()->map(fn ($ps) => [
                    'id' => $ps->id,
                    'service_name' => $ps->service_name ?: ($ps->service?->name ?: 'Service'),
                    'description' => $ps->description,
                    'start_date' => $ps->start_date?->toDateString(),
                    'renewal_date' => $ps->renewal_date?->toDateString(),
                    'billing_frequency' => $ps->billing_frequency,
                    'total_cost' => round((float) $ps->total_cost, 2),
                    'paid_amount' => round((float) $ps->payments->sum('amount'), 2),
                    'service_status' => $ps->service_status ?: 'active',
                ])->all(),
            ];
        });
    }

    private function initials(?string $name): string
    {
        $parts = preg_split('/\s+/', trim((string) $name)) ?: [];
        if (empty($parts) || $parts[0] === '') {
            return 'TS';
        }
        $first = mb_substr($parts[0], 0, 1);
        $second = count($parts) > 1 ? mb_substr(end($parts), 0, 1) : mb_substr($parts[0], 1, 1);
        return mb_strtoupper($first . $second);
    }

    public function dashboard(Request $request): JsonResponse
    {
        $client = $this->resolveClient($request);
        $projects = $this->getClientProjectsWithTotals($client);

        $totalQuoted = round((float) $projects->sum('quoted'), 2);
        $paidCollected = round((float) $projects->sum('paid'), 2);
        $currentDue = round((float) $projects->sum('due'), 2);
        $paidPct = $totalQuoted > 0 ? min(100, (int) round(($paidCollected / $totalQuoted) * 100)) : ($paidCollected > 0 ? 100 : 0);

        $unreadNotifications = NotificationLog::where('client_id', $client->id)->whereNull('read_at')->count();

        // Build 6-month Paid vs Due spline chart series
        $months = [];
        $now = Carbon::now('Asia/Kolkata')->startOfMonth();
        $clientBillings = Billing::where('client_id', $client->id)->get();
        $runningPaid = 0.0;
        for ($i = 5; $i >= 0; $i--) {
            $m = $now->copy()->subMonths($i);
            $monthKey = $m->format('Y-m');
            $monthPaid = (float) $clientBillings
                ->filter(function (Billing $b) use ($monthKey) {
                    if (strtolower((string) $b->status) !== 'paid') {
                        return false;
                    }
                    $dt = $b->payment_date ?? $b->paid_at ?? $b->billing_date;
                    return $dt && Carbon::parse($dt)->format('Y-m') === $monthKey;
                })
                ->sum('amount');
            $runningPaid += $monthPaid;
            $months[] = [
                'label' => $m->format('M'),
                'paid' => round($runningPaid > 0 ? $runningPaid : ($i === 0 ? $paidCollected : 0), 2),
                'due' => round(max(0, $totalQuoted - ($runningPaid > 0 ? $runningPaid : ($i === 0 ? $paidCollected : 0))), 2),
                'monthly_paid' => round($monthPaid, 2),
            ];
        }
        // Ensure final point matches live KPIs
        if (!empty($months)) {
            $months[count($months) - 1]['paid'] = $paidCollected;
            $months[count($months) - 1]['due'] = $currentDue;
        }

        // Renewal Radar Nodes (next 90 days + overdue projects with due balance or recurring cycle)
        $radarCandidates = $projects
            ->filter(fn ($p) => $p['due_date'] !== null && ($p['due'] > 0 || $p['frequency'] !== 'one_time'))
            ->sortBy(fn ($p) => $p['days_left'] ?? 999)
            ->values();

        $radarNodes = [];
        $nodeCount = max(1, $radarCandidates->count());
        foreach ($radarCandidates->take(8)->values() as $idx => $p) {
            $days = $p['days_left'] ?? 30;
            // Ring radius: closer days = closer to center
            $radius = $days <= 7 ? 38 : ($days <= 21 ? 62 : ($days <= 45 ? 86 : 108));
            $angleDeg = (int) round(($idx * (360 / min($nodeCount, 8))) - 45);
            $rad = deg2rad($angleDeg);
            $radarNodes[] = [
                'project_id' => $p['id'],
                'invoice_ref' => $p['invoice_ref'],
                'project_name' => $p['project_name'],
                'service_name' => $p['service_name'],
                'due_date' => $p['due_date'],
                'days_left' => $days,
                'amount' => $p['due'] > 0 ? $p['due'] : $p['quoted'],
                'payment_status' => $p['payment_status'],
                'urgency' => $days <= 7 ? 'urgent' : ($days <= 21 ? 'soon' : 'upcoming'),
                'x' => round(130 + $radius * cos($rad), 1),
                'y' => round(130 + $radius * sin($rad), 1),
            ];
        }

        // Next Due highlight pill for top bar
        $nextDueProject = $projects
            ->filter(fn ($p) => $p['due'] > 0)
            ->sortBy(fn ($p) => $p['days_left'] ?? 999)
            ->first();

        $nextDue = $nextDueProject ? [
            'project_id' => $nextDueProject['id'],
            'project_name' => $nextDueProject['project_name'],
            'amount' => $nextDueProject['due'],
            'due_date' => $nextDueProject['due_date'],
            'days_left' => $nextDueProject['days_left'],
        ] : null;

        $pendingInvoices = $projects
            ->filter(fn ($p) => $p['due'] > 0)
            ->sortBy(fn ($p) => $p['days_left'] ?? 999)
            ->values()
            ->take(6)
            ->map(fn ($p) => [
                'project_id' => $p['id'],
                'invoice_ref' => $p['invoice_ref'],
                'project_name' => $p['project_name'],
                'service_name' => $p['service_name'],
                'due_date' => $p['due_date'],
                'days_left' => $p['days_left'],
                'amount' => $p['due'],
                'quoted' => $p['quoted'],
                'paid' => $p['paid'],
                'status' => $p['payment_status'],
            ])
            ->all();

        $recentPayments = Billing::where('client_id', $client->id)
            ->whereRaw('LOWER(status) = ?', ['paid'])
            ->with('project:id,project_name')
            ->orderByDesc('payment_date')
            ->orderByDesc('id')
            ->limit(6)
            ->get()
            ->map(fn (Billing $b) => [
                'id' => $b->id,
                'project_id' => $b->project_id,
                'project_name' => $b->project?->project_name ?: ($b->domain_or_project ?: 'Project Payment'),
                'amount' => round((float) $b->amount, 2),
                'date' => $b->payment_date?->toDateString() ?? $b->billing_date?->toDateString(),
                'notes' => $b->notes,
            ])
            ->all();

        return response()->json([
            'client' => [
                'id' => $client->id,
                'name' => $client->name,
                'company_name' => $client->company_name,
                'email' => $client->email,
                'phone' => $client->phone,
            ],
            'kpis' => [
                'total_quoted' => $totalQuoted,
                'paid_collected' => $paidCollected,
                'current_due' => $currentDue,
                'paid_pct' => $paidPct,
                'active_projects_count' => $projects->count(),
                'unread_notifications' => $unreadNotifications,
            ],
            'next_due' => $nextDue,
            'chart_series' => $months,
            'radar_nodes' => $radarNodes,
            'active_projects' => $projects->take(6)->values()->all(),
            'pending_invoices' => $pendingInvoices,
            'recent_payments' => $recentPayments,
            'company_upi_id' => config('services.tantrata.upi_id', 'tantrata@upi'),
        ]);
    }

    public function projects(Request $request): JsonResponse
    {
        $client = $this->resolveClient($request);
        $projects = $this->getClientProjectsWithTotals($client);

        return response()->json($projects->values()->all());
    }

    public function projectDetail(Request $request, int $id): JsonResponse
    {
        $client = $this->resolveClient($request);
        $project = $this->getClientProjectsWithTotals($client)->firstWhere('id', $id);
        if (!$project) {
            return response()->json(['message' => 'Project not found.'], 404);
        }

        return response()->json($project);
    }

    public function invoices(Request $request): JsonResponse
    {
        $client = $this->resolveClient($request);
        $filter = strtolower(trim((string) $request->query('status', 'all')));
        $projects = $this->getClientProjectsWithTotals($client);

        $rows = $projects->map(function ($p) {
            $normStatus = match ($p['payment_status']) {
                'Full Paid' => 'paid',
                'Partial Paid' => 'partial',
                default => 'unpaid',
            };
            return [
                'project_id' => $p['id'],
                'invoice_ref' => $p['invoice_ref'],
                'project_name' => $p['project_name'],
                'service_name' => $p['service_name'],
                'frequency_label' => $p['frequency_label'],
                'start_date' => $p['start_date'],
                'due_date' => $p['due_date'],
                'quoted' => $p['quoted'],
                'paid' => $p['paid'],
                'remaining' => $p['due'],
                'status' => $p['payment_status'],
                'status_key' => $normStatus,
                'payments_count' => count($p['billings']),
                'payments' => $p['billings'],
            ];
        });

        if (in_array($filter, ['paid', 'partial', 'unpaid'], true)) {
            $rows = $rows->filter(fn ($r) => $r['status_key'] === $filter);
        }

        return response()->json([
            'invoices' => $rows->values()->all(),
            'summary' => [
                'all' => $projects->count(),
                'paid' => $projects->where('payment_status', 'Full Paid')->count(),
                'partial' => $projects->where('payment_status', 'Partial Paid')->count(),
                'unpaid' => $projects->where('payment_status', 'Unpaid')->count(),
            ],
            'company_upi_id' => config('services.tantrata.upi_id', 'tantrata@upi'),
        ]);
    }

    public function invoicePdf(Request $request, int $projectId): Response|JsonResponse
    {
        $client = $this->resolveClient($request);
        $project = $this->getClientProjectsWithTotals($client)->firstWhere('id', $projectId);
        if (!$project) {
            return response()->json(['message' => 'Invoice not found.'], 404);
        }

        $history = collect($project['billings'])->map(fn ($b) => [
            'date' => $b['payment_date'] ? Carbon::parse($b['payment_date'])->format('d/m/Y') : ($b['billing_date'] ? Carbon::parse($b['billing_date'])->format('d/m/Y') : '-'),
            'notes' => $b['notes'] ?: ($project['project_name'] . ' Payment'),
            'frequency' => $project['frequency_label'],
            'amount' => $b['amount'],
            'status' => strtoupper((string) $b['status']),
            'is_due' => strtolower((string) $b['status']) !== 'paid',
        ])->all();

        $pdfData = [
            'invoice_ref' => $project['invoice_ref'],
            'invoice_status' => strtoupper($project['payment_status']),
            'is_paid_invoice' => $project['payment_status'] === 'Full Paid',
            'is_due_invoice' => false,
            'issue_date' => now('Asia/Kolkata')->format('d/m/Y'),
            'client_name' => $client->name,
            'client_company' => $client->company_name,
            'client_phone' => $client->phone,
            'client_email' => $client->email,
            'project_name' => $project['project_name'],
            'service_type' => $project['service_name'],
            'frequency' => $project['frequency_label'],
            'start_date' => $project['start_date'] ? Carbon::parse($project['start_date'])->format('d/m/Y') : '-',
            'project_due_date' => $project['due_date'] ? Carbon::parse($project['due_date'])->format('d/m/Y') : '-',
            'total_quoted' => $project['quoted'],
            'total_paid' => $project['paid'],
            'total_due' => $project['due'],
            'upi_id' => config('services.tantrata.upi_id', 'tantrata@upi'),
            'history' => $history,
        ];

        $binary = SimpleInvoicePdf::render($pdfData);
        $filename = 'Tantrata_' . $project['invoice_ref'] . '.pdf';
        $disposition = $request->query('download') ? 'attachment' : 'inline';

        return response($binary, 200, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => "{$disposition}; filename=\"{$filename}\"",
            'Cache-Control' => 'private, max-age=60',
        ]);
    }

    public function renewals(Request $request): JsonResponse
    {
        $client = $this->resolveClient($request);
        $projects = $this->getClientProjectsWithTotals($client);

        $upcoming = $projects
            ->filter(fn ($p) => $p['due_date'] !== null && ($p['due'] > 0 || $p['frequency'] !== 'one_time'))
            ->sortBy(fn ($p) => $p['days_left'] ?? 999)
            ->values()
            ->map(function ($p) {
                $d = $p['days_left'] ?? 0;
                $countdown = $d < 0 ? ('Overdue by ' . abs($d) . 'd') : ($d === 0 ? 'Due Today' : "Due in {$d}d");
                return [
                    'project_id' => $p['id'],
                    'invoice_ref' => $p['invoice_ref'],
                    'project_name' => $p['project_name'],
                    'service_name' => $p['service_name'],
                    'frequency_label' => $p['frequency_label'],
                    'renewal_date' => $p['due_date'],
                    'days_left' => $d,
                    'countdown_label' => $countdown,
                    'amount' => $p['due'] > 0 ? $p['due'] : $p['quoted'],
                    'payment_status' => $p['payment_status'],
                    'urgency' => $d <= 0 ? 'overdue' : ($d <= 7 ? 'urgent' : ($d <= 30 ? 'soon' : 'normal')),
                ];
            })
            ->all();

        $history = Billing::where('client_id', $client->id)
            ->whereRaw('LOWER(status) = ?', ['paid'])
            ->with(['project:id,project_name', 'service:id,name'])
            ->orderByDesc('payment_date')
            ->orderByDesc('id')
            ->get()
            ->map(fn (Billing $b) => [
                'id' => $b->id,
                'project_id' => $b->project_id,
                'project_name' => $b->project?->project_name ?: ($b->domain_or_project ?: 'Project'),
                'service_name' => $b->service?->name ?: 'Service',
                'paid_date' => $b->payment_date?->toDateString() ?? $b->billing_date?->toDateString(),
                'renewal_date' => $b->renewal_date?->toDateString(),
                'amount' => round((float) $b->amount, 2),
                'notes' => $b->notes,
            ])
            ->all();

        return response()->json([
            'upcoming' => $upcoming,
            'history' => $history,
        ]);
    }

    public function notifications(Request $request): JsonResponse
    {
        $client = $this->resolveClient($request);
        $logs = NotificationLog::where('client_id', $client->id)
            ->with('reminder:id,title,description,category,due_date,priority,related_type,related_id')
            ->orderByDesc('sent_at')
            ->orderByDesc('id')
            ->limit(60)
            ->get()
            ->map(fn (NotificationLog $l) => [
                'id' => $l->id,
                'title' => $l->reminder?->title ?: ucwords(str_replace('_', ' ', (string) ($l->notification_stage ?: 'Alert'))),
                'message' => $l->reminder?->description ?: 'Notification regarding your Tantrata account.',
                'category' => $l->reminder?->category ?: 'Billing',
                'channel' => $l->notification_type ?: 'in_app',
                'priority' => $l->reminder?->priority ?: 'medium',
                'due_date' => $l->reminder?->due_date?->toDateString(),
                'sent_at' => $l->sent_at?->toIso8601String() ?? $l->created_at?->toIso8601String(),
                'read_at' => $l->read_at?->toIso8601String(),
                'related_project_id' => str_contains((string) $l->reminder?->related_type, 'Project') ? $l->reminder?->related_id : null,
            ])
            ->all();

        $unreadCount = NotificationLog::where('client_id', $client->id)->whereNull('read_at')->count();

        return response()->json([
            'notifications' => $logs,
            'unread_count' => $unreadCount,
        ]);
    }

    public function markNotificationRead(Request $request, int $id): JsonResponse
    {
        $client = $this->resolveClient($request);
        $log = NotificationLog::where('client_id', $client->id)->where('id', $id)->first();
        if (!$log) {
            return response()->json(['message' => 'Notification not found.'], 404);
        }
        if (!$log->read_at) {
            $log->update(['read_at' => now()]);
        }
        $unreadCount = NotificationLog::where('client_id', $client->id)->whereNull('read_at')->count();

        return response()->json([
            'message' => 'Marked as read.',
            'unread_count' => $unreadCount,
        ]);
    }

    public function markAllNotificationsRead(Request $request): JsonResponse
    {
        $client = $this->resolveClient($request);
        NotificationLog::where('client_id', $client->id)->whereNull('read_at')->update(['read_at' => now()]);

        return response()->json([
            'message' => 'All notifications marked as read.',
            'unread_count' => 0,
        ]);
    }

    public function support(Request $request): JsonResponse
    {
        $this->resolveClient($request);
        $admin = User::whereIn('role', ['admin', 'super_admin'])->orderBy('id')->first();

        return response()->json([
            'admin_name' => $admin?->name ?: 'Tantrata Admin',
            'email' => $admin?->email ?: 'shivamthawkar67@gmail.com',
            'phone' => $admin?->phone ?: '+91 98765 43210',
            'office_hours' => 'Mon – Sat, 10:00 AM – 7:00 PM IST',
            'company_name' => 'Tantrata Solution Pvt. Ltd.',
            'company_upi_id' => config('services.tantrata.upi_id', 'tantrata@upi'),
        ]);
    }

    public function submitSupportInquiry(Request $request): JsonResponse
    {
        $client = $this->resolveClient($request);
        $validated = $request->validate([
            'subject' => ['required', 'string', 'max:140'],
            'message' => ['required', 'string', 'max:2000'],
        ]);

        $ticketRef = 'SUP-' . strtoupper(substr(md5($client->id . now()->timestamp), 0, 5));

        $reminder = Reminder::create([
            'client_id' => $client->id,
            'title' => "[{$ticketRef}] {$validated['subject']}",
            'description' => "From {$client->name} ({$client->email}): {$validated['message']}",
            'category' => 'Support Inquiry',
            'due_date' => now('Asia/Kolkata')->toDateString(),
            'reminder_date' => now('Asia/Kolkata')->toDateString(),
            'priority' => 'high',
            'notification_type' => 'in_app',
            'repeat_frequency' => 'none',
            'status' => 'active',
            'is_auto_generated' => false,
            'created_by' => $client->name,
        ]);

        $admin = User::whereIn('role', ['admin', 'super_admin'])->orderBy('id')->first();
        NotificationLog::create([
            'reminder_id' => $reminder->id,
            'client_id' => $client->id,
            'user_id' => $admin?->id,
            'notification_type' => 'in_app',
            'recipient' => $admin?->email ?: 'shivamthawkar67@gmail.com',
            'notification_stage' => 'support_inquiry',
            'scheduled_at' => now(),
            'sent_at' => now(),
            'delivery_status' => 'sent',
        ]);

        ActivityLog::create([
            'module' => 'client-portal',
            'action_type' => 'Support Inquiry',
            'actor' => "{$client->name} (Client)",
            'description' => "[{$ticketRef}] {$validated['subject']}",
            'meta' => ['client_id' => $client->id, 'ticket_ref' => $ticketRef],
        ]);

        return response()->json([
            'ticket_ref' => $ticketRef,
            'message' => "Inquiry {$ticketRef} sent to Tantrata Support. Our team will respond shortly.",
        ], 201);
    }

    public function supportChat(Request $request): JsonResponse
    {
        $client = $this->resolveClient($request);
        $validated = $request->validate([
            'message' => ['required', 'string', 'max:600'],
        ]);

        $q = strtolower(trim($validated['message']));
        $projects = $this->getClientProjectsWithTotals($client);
        $admin = User::whereIn('role', ['admin', 'super_admin'])->orderBy('id')->first();
        $supportEmail = $admin?->email ?: 'shivamthawkar67@gmail.com';
        $supportPhone = $admin?->phone ?: '+91 98765 43210';
        $upiId = config('services.tantrata.upi_id', 'tantrata@upi');

        $totalQuoted = (float) $projects->sum('quoted');
        $totalPaid = (float) $projects->sum('paid');
        $totalDue = (float) $projects->sum('due');
        $fmt = fn (float $n) => '₹' . number_format($n, 2);

        $reply = '';
        $suggestions = ['My Due Amount', 'Next Renewal', 'Active Projects', 'Contact Support'];

        if (preg_match('/\b(hi|hello|hey|namaste|good morning|good evening)\b/i', $q)) {
            $reply = "Hello {$client->name}! I'm your Tantrata Portal Assistant. I can check your live dues, upcoming renewals, active projects, invoices, or connect you with support.";
        } elseif (preg_match('/(due|pending|balance|remaining|baki|kitna|owe|unpaid)/i', $q)) {
            if ($totalDue <= 0) {
                $reply = "Great news, {$client->name}! Your account has **₹0.00 pending balance**. Total quoted: {$fmt($totalQuoted)}, Total paid: {$fmt($totalPaid)}.";
            } else {
                $dueList = $projects->filter(fn ($p) => $p['due'] > 0)->take(4)->map(fn ($p) => "• {$p['project_name']}: {$fmt($p['due'])}" . ($p['due_date'] ? ' (Due ' . Carbon::parse($p['due_date'])->format('d/m/Y') . ')' : ''))->implode("\n");
                $reply = "Your total pending payment is **{$fmt($totalDue)}** (Paid: {$fmt($totalPaid)} / Quoted: {$fmt($totalQuoted)}).\n\nBreakdown:\n{$dueList}\n\nYou can pay via UPI (`{$upiId}`) or open **Invoices & Payments** to view PDFs.";
                $suggestions = ['How to Pay?', 'Download Invoice PDF', 'Next Renewal'];
            }
        } elseif (preg_match('/(renew|next|expiry|expire|kab|due date|schedule)/i', $q)) {
            $next = $projects->filter(fn ($p) => $p['due_date'] !== null && ($p['due'] > 0 || $p['frequency'] !== 'one_time'))
                ->sortBy(fn ($p) => $p['days_left'] ?? 999)
                ->first();
            if (!$next) {
                $reply = "You don't have any upcoming renewals scheduled right now. All active project dates are visible in the **Renewals** section.";
            } else {
                $d = $next['days_left'];
                $when = $d < 0 ? ('overdue by ' . abs($d) . ' day(s)') : ($d === 0 ? 'due today' : "in {$d} day(s)");
                $amt = $next['due'] > 0 ? $next['due'] : $next['quoted'];
                $reply = "Your next renewal is **{$next['project_name']}** ({$next['service_name']}) on **" . Carbon::parse($next['due_date'])->format('d/m/Y') . "** — {$when}.\nAmount: **{$fmt($amt)}** ({$next['frequency_label']}).";
            }
        } elseif (preg_match('/(project|active|service|progress|status|work)/i', $q)) {
            if ($projects->isEmpty()) {
                $reply = "There are no projects linked to your account yet. Please contact {$supportEmail} if you believe this is a mistake.";
            } else {
                $list = $projects->take(5)->map(fn ($p) => "• **{$p['project_name']}** ({$p['service_name']}) — {$p['paid_pct']}% paid • {$p['payment_status']}")->implode("\n");
                $reply = "You have **{$projects->count()}** project(s) with Tantrata:\n\n{$list}\n\nOpen **My Projects** to inspect full timelines and payment history.";
            }
        } elseif (preg_match('/(invoice|pdf|download|receipt|bill)/i', $q)) {
            $reply = "To download your Invoice PDF:\n1. Open **Invoices & Payments** from the left menu (or bottom bar on mobile).\n2. Find your project row.\n3. Click **View / Download PDF** to preview or save a crisp printable PDF invoice.";
        } elseif (preg_match('/(upi|pay|payment|kaise|method|qr|transfer)/i', $q)) {
            $reply = "You can complete payment easily via UPI:\n• **UPI ID:** `{$upiId}`\n• Mention your **Invoice Ref** (e.g. INV-0001) in the payment remark.\n• Current Due: **{$fmt($totalDue)}**\n\nOr click any **Pay Now** button on your Dashboard or Invoices tab to copy the UPI ID directly.";
        } elseif (preg_match('/(paid|collected|history|receipt)/i', $q)) {
            $reply = "Total payments received on your account so far: **{$fmt($totalPaid)}** out of **{$fmt($totalQuoted)}** total quoted. You can view every dated payment inside **Invoices & Payments**.";
        } elseif (preg_match('/(contact|admin|support|help|phone|email|whatsapp|call|human)/i', $q)) {
            $reply = "You can reach Tantrata Support directly:\n• **Email:** {$supportEmail}\n• **Phone / WhatsApp:** {$supportPhone}\n• **Office Hours:** Mon – Sat, 10:00 AM – 7:00 PM IST\n\nYou can also send us a quick message using the Inquiry form on this page.";
        } else {
            $reply = "I'm not sure about that yet, {$client->name}. Here's what I can check live for you:\n• Total due: **{$fmt($totalDue)}**\n• Active projects: **{$projects->count()}**\n• Support email: **{$supportEmail}**\n\nTry tapping one of the quick options below!";
        }

        return response()->json([
            'reply' => $reply,
            'suggestions' => $suggestions,
            'timestamp' => now()->toIso8601String(),
        ]);
    }
}
