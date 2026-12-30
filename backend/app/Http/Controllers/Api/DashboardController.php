<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Billing;
use App\Models\Client;
use App\Models\Project;
use App\Models\ProjectServiceItem;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Schema;

class DashboardController extends Controller
{
    public const CACHE_KEY = 'tantrata_dashboard_summary';

    public function index(Request $request)
    {
        $user = $request->user();
        if ($user && $user->isAdmin()) {
            $payload = Cache::remember(self::CACHE_KEY, 15, function () use ($user) {
                return $this->buildSummaryPayload($user);
            });
        } else {
            // Staff dashboards must strictly exclude unauthorized locked clients
            $payload = $this->buildSummaryPayload($user);
        }

        return response()->json($payload);
    }

    private function buildSummaryPayload(?User $user = null): array
    {
        $todayCarbon = now('Asia/Kolkata')->startOfDay();
        $today = $todayCarbon->toDateString();
        $thirtyDaysCarbon = $todayCarbon->copy()->addDays(30);
        $thirtyDays = $thirtyDaysCarbon->toDateString();

        $clients = Client::query()->visibleTo($user)->latest('id')->get();
        $visibleClientIds = $clients->pluck('id')->all();
        $totalClients = $clients->count();

        $projects = Schema::hasTable('projects')
            ? Project::with(['client', 'service'])
                ->whereIn('client_id', $visibleClientIds)
                ->latest('id')
                ->get()
            : collect();
        $projectIds = $projects->pluck('id')->all();
        $projectNamesByClient = [];
        $projectServicesByClient = [];
        foreach ($projects as $proj) {
            $cid = (int) $proj->client_id;
            if (!empty($proj->project_name)) {
                $projectNamesByClient[$cid][] = mb_strtolower(trim($proj->project_name));
            }
            if ($proj->service_id) {
                $projectServicesByClient[$cid][] = (int) $proj->service_id;
            }
        }

        $activeServices = (Schema::hasTable('project_services') && !empty($projectIds))
            ? ProjectServiceItem::whereIn('project_id', $projectIds)->count()
            : $projects->count();

        $totalQuoted = (float) $projects->sum(fn ($p) => (float) ($p->total_price_quoted ?? $p->price ?? 0));

        $billingBelongsToActiveProject = function ($b) use ($projectIds, $projectNamesByClient, $projectServicesByClient): bool {
            if (!empty($b->project_id)) {
                return in_array((int) $b->project_id, $projectIds, true);
            }
            $cid = (int) $b->client_id;
            $domain = mb_strtolower(trim((string) ($b->domain_or_project ?? '')));
            if ($domain !== '') {
                return in_array($domain, $projectNamesByClient[$cid] ?? [], true);
            }
            return in_array((int) $b->service_id, $projectServicesByClient[$cid] ?? [], true);
        };

        $activeBillings = collect();
        $totalCollected = 0.0;
        $pendingAmount = 0.0;
        $overdueBills = 0;
        $pendingBillsCount = 0;
        $upcomingRenewals = collect();

        if (Schema::hasTable('billings') && !empty($projectIds)) {
            $activeBillings = Billing::with(['client', 'service'])
                ->get()
                ->filter($billingBelongsToActiveProject)
                ->values();

            $totalCollected = (float) $activeBillings
                ->filter(fn ($b) => in_array(mb_strtolower(trim((string) $b->status)), ['paid', 'full paid', 'partial paid', 'advance'], true))
                ->sum('amount');

            $pendingList = $activeBillings
                ->filter(fn ($b) => in_array(mb_strtolower(trim((string) $b->status)), ['pending', 'partial', 'overdue'], true));

            $pendingAmount = (float) $pendingList->sum(fn ($b) => (float) ($b->balance_due ?? $b->amount ?? 0));
            $pendingBillsCount = (int) $pendingList->count();

            $overdueBills = (int) $activeBillings
                ->filter(function ($b) use ($today) {
                    $status = mb_strtolower(trim((string) $b->status));
                    if ($status === 'overdue') {
                        return true;
                    }
                    if (!in_array($status, ['pending', 'partial'], true)) {
                        return false;
                    }
                    $due = $b->due_date ?? $b->renewal_date;
                    return $due && $due->toDateString() < $today;
                })
                ->count();

            $upcomingRenewals = $activeBillings
                ->filter(function ($b) use ($today, $thirtyDays) {
                    $status = mb_strtolower(trim((string) $b->status));
                    if ($status === 'paid' || !$b->renewal_date) {
                        return false;
                    }
                    $rd = $b->renewal_date->toDateString();
                    return $rd >= $today && $rd <= $thirtyDays;
                })
                ->map(function ($b) use ($todayCarbon) {
                    $rdCarbon = Carbon::parse($b->renewal_date)->startOfDay();
                    return [
                        'id' => 'b-' . $b->id,
                        'project_id' => $b->project_id,
                        'client_id' => $b->client_id,
                        'service_name' => $b->service?->name ?? 'Service',
                        'domain_or_project' => $b->domain_or_project ?: ($b->service?->name ?? 'Project'),
                        'renewal_date' => $rdCarbon->toDateString(),
                        'days_until' => (int) max(0, $todayCarbon->diffInDays($rdCarbon, false)),
                        'total_cost' => (float) ($b->amount ?? 0),
                        'amount' => (float) ($b->amount ?? 0),
                        'category' => $b->service?->name ?? 'Billing',
                        'client' => $b->client ? [
                            'id' => $b->client->id,
                            'name' => $b->client->name,
                            'email' => $b->client->email,
                            'phone' => $b->client->phone,
                        ] : null,
                    ];
                })
                ->values();
        }

        // Include upcoming Project renewals (projects whose end_date is within next 30 days)
        $seenRenewalKeys = $upcomingRenewals
            ->map(fn ($r) => ($r['project_id'] ?? '') . '|' . ($r['domain_or_project'] ?? '') . '|' . ($r['renewal_date'] ?? ''))
            ->all();

        foreach ($projects as $proj) {
            if (empty($proj->end_date)) {
                continue;
            }
            $endCarbon = Carbon::parse($proj->end_date)->startOfDay();
            $endStr = $endCarbon->toDateString();
            if ($endStr >= $today && $endStr <= $thirtyDays) {
                $key = $proj->id . '|' . ($proj->project_name ?? '') . '|' . $endStr;
                if (in_array($key, $seenRenewalKeys, true)) {
                    continue;
                }
                $seenRenewalKeys[] = $key;
                $quotedAmt = (float) ($proj->total_price_quoted ?? $proj->price ?? 0);
                $upcomingRenewals->push([
                    'id' => 'proj-' . $proj->id,
                    'project_id' => $proj->id,
                    'client_id' => $proj->client_id,
                    'service_name' => $proj->service?->name ?? 'Service',
                    'domain_or_project' => $proj->project_name ?: ($proj->service?->name ?? 'Project'),
                    'renewal_date' => $endStr,
                    'days_until' => (int) max(0, $todayCarbon->diffInDays($endCarbon, false)),
                    'total_cost' => $quotedAmt,
                    'amount' => $quotedAmt,
                    'category' => ucfirst(str_replace('_', ' ', (string) ($proj->frequency ?? $proj->payment_plan ?? 'Renewal'))),
                    'client' => $proj->client ? [
                        'id' => $proj->client->id,
                        'name' => $proj->client->name,
                        'email' => $proj->client->email,
                        'phone' => $proj->client->phone,
                    ] : null,
                ]);
            }
        }

        if (Schema::hasTable('project_services') && Schema::hasColumn('project_services', 'renewal_date') && !empty($projectIds)) {
            $psRenewals = ProjectServiceItem::with(['project.client'])
                ->whereIn('project_id', $projectIds)
                ->whereBetween('renewal_date', [$today, $thirtyDays])
                ->orderBy('renewal_date')
                ->get()
                ->map(function ($ps) use ($todayCarbon) {
                    $rdCarbon = Carbon::parse($ps->renewal_date)->startOfDay();
                    return [
                        'id' => 'ps-' . $ps->id,
                        'project_id' => $ps->project_id,
                        'client_id' => $ps->project?->client_id,
                        'service_name' => $ps->service_name,
                        'domain_or_project' => $ps->project?->project_name ?? $ps->service_name,
                        'renewal_date' => $rdCarbon->toDateString(),
                        'days_until' => (int) max(0, $todayCarbon->diffInDays($rdCarbon, false)),
                        'total_cost' => (float) ($ps->total_cost ?? 0),
                        'amount' => (float) ($ps->total_cost ?? 0),
                        'category' => ucfirst(str_replace('_', ' ', (string) ($ps->billing_frequency ?? 'Service'))),
                        'client' => $ps->project?->client ? [
                            'id' => $ps->project->client->id,
                            'name' => $ps->project->client->name,
                            'email' => $ps->project->client->email,
                            'phone' => $ps->project->client->phone,
                        ] : null,
                    ];
                });

            $upcomingRenewals = $upcomingRenewals->concat($psRenewals);
        }

        $upcomingRenewals = $upcomingRenewals->sortBy('renewal_date')->values();

        // Compute real project-level pending balances & client constellation nodes
        $paidByProject = [];
        foreach ($activeBillings as $b) {
            $st = mb_strtolower(trim((string) $b->status));
            if (!in_array($st, ['paid', 'full paid', 'partial paid', 'advance'], true)) {
                continue;
            }
            if (!empty($b->project_id)) {
                $pid = (int) $b->project_id;
                $paidByProject[$pid] = ($paidByProject[$pid] ?? 0.0) + (float) $b->amount;
            }
        }

        $pendingInvoices = collect();
        $dueByClient = [];
        $projectCountByClient = [];
        $primaryProjectByClient = [];
        $overdueProjectCount = 0;

        foreach ($projects as $proj) {
            $cid = (int) $proj->client_id;
            $projectCountByClient[$cid] = ($projectCountByClient[$cid] ?? 0) + 1;
            if (!isset($primaryProjectByClient[$cid]) && !empty($proj->project_name)) {
                $primaryProjectByClient[$cid] = $proj->project_name;
            }

            $q = (float) ($proj->total_price_quoted ?? $proj->price ?? 0);
            $paid = (float) ($paidByProject[$proj->id] ?? 0.0);
            $rem = round(max(0.0, $q - $paid), 2);
            if ($rem <= 0.001) {
                continue;
            }

            $dueByClient[$cid] = ($dueByClient[$cid] ?? 0.0) + $rem;

            $dueDateStr = $proj->end_date ? Carbon::parse($proj->end_date)->toDateString() : null;
            $isOverdue = $dueDateStr && $dueDateStr < $today;
            $isDueSoon = $dueDateStr && $dueDateStr >= $today && $dueDateStr <= $todayCarbon->copy()->addDays(7)->toDateString();
            if ($isOverdue) {
                $overdueProjectCount++;
            }

            $statusLabel = $paid > 0 ? 'Partial' : ($isOverdue ? 'Due' : ($isDueSoon ? 'Due Soon' : 'Unpaid'));
            $pendingInvoices->push([
                'id' => 'inv-' . $proj->id,
                'project_id' => $proj->id,
                'client_id' => $proj->client_id,
                'reference' => 'PRJ-' . str_pad((string) $proj->id, 3, '0', STR_PAD_LEFT),
                'project_name' => $proj->project_name ?: ($proj->service?->name ?? 'Project'),
                'service_name' => $proj->service?->name ?? 'Service',
                'due_date' => $dueDateStr,
                'quoted_amount' => round($q, 2),
                'paid_amount' => round($paid, 2),
                'remaining_amount' => $rem,
                'amount' => $rem,
                'status' => $statusLabel,
                'is_overdue' => (bool) $isOverdue,
                'client' => $proj->client ? [
                    'id' => $proj->client->id,
                    'name' => $proj->client->name,
                    'email' => $proj->client->email,
                    'phone' => $proj->client->phone,
                ] : null,
            ]);
        }

        $pendingInvoices = $pendingInvoices->sortByDesc('remaining_amount')->values();

        $clientNodes = $clients->take(8)->map(function ($c) use ($dueByClient, $projectCountByClient, $primaryProjectByClient) {
            $name = trim((string) ($c->name ?: 'Client'));
            $parts = preg_split('/\s+/', $name) ?: [];
            $initials = count($parts) >= 2
                ? mb_strtoupper(mb_substr($parts[0], 0, 1) . mb_substr($parts[1], 0, 1))
                : mb_strtoupper(mb_substr($name, 0, 2));
            return [
                'id' => $c->id,
                'name' => $name,
                'initials' => $initials,
                'projects_count' => (int) ($projectCountByClient[$c->id] ?? 0),
                'primary_project' => $primaryProjectByClient[$c->id] ?? null,
                'due_amount' => round((float) ($dueByClient[$c->id] ?? 0.0), 2),
            ];
        })->values();

        $adminPhone = User::whereIn('role', ['admin', 'super_admin'])->whereNotNull('phone')->value('phone');

        $totalPayable = max($pendingAmount, max(0.0, $totalQuoted - $totalCollected));
        $effectiveOpenCount = max($pendingBillsCount, $pendingInvoices->count());
        $effectiveOverdueCount = max($overdueBills, $overdueProjectCount);

        return [
            'total_quoted' => round($totalQuoted, 2),
            'total_collected' => round($totalCollected, 2),
            'total_paid' => round($totalCollected, 2),
            'total_payable' => round($totalPayable, 2),
            'pending_amount' => round($totalPayable, 2),
            'pending_bills_count' => $effectiveOpenCount,
            'open_bills_count' => $effectiveOpenCount,
            'renewals_count' => $upcomingRenewals->count(),
            'total_clients' => $totalClients,
            'active_services_count' => $activeServices,
            'overdue_bills_count' => $effectiveOverdueCount,
            'upcoming_renewals' => $upcomingRenewals,
            'pending_invoices' => $pendingInvoices,
            'client_nodes' => $clientNodes,
            'admin_contact' => $adminPhone,
        ];
    }
}
