<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Billing;
use App\Models\Client;
use App\Models\Project;
use App\Models\ProjectServiceItem;
use Illuminate\Support\Facades\Schema;

class DashboardController extends Controller
{
    public function index()
    {
        $totalClients = Client::count();

        $projects = Schema::hasTable('projects')
            ? Project::query()->get()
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
            : 0;

        $totalQuoted = (float) $projects->sum('total_price_quoted');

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

        $totalCollected = 0.0;
        $pendingAmount = 0.0;
        $overdueBills = 0;
        $pendingBillsCount = 0;
        $upcomingRenewals = collect();

        if (Schema::hasTable('billings') && !empty($projectIds)) {
            $today = now('Asia/Kolkata')->toDateString();
            $thirtyDays = now('Asia/Kolkata')->addDays(30)->toDateString();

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
                ->sortBy(fn ($b) => $b->renewal_date?->toDateString() ?? '')
                ->values();
        }

        if (Schema::hasTable('project_services') && Schema::hasColumn('project_services', 'renewal_date') && !empty($projectIds)) {
            $psRenewals = ProjectServiceItem::with(['project.client'])
                ->whereIn('project_id', $projectIds)
                ->whereBetween('renewal_date', [
                    now('Asia/Kolkata')->toDateString(),
                    now('Asia/Kolkata')->addDays(30)->toDateString(),
                ])
                ->orderBy('renewal_date')
                ->get()
                ->map(function ($ps) {
                    return [
                        'id' => 'ps-' . $ps->id,
                        'service_name' => $ps->service_name,
                        'domain_or_project' => $ps->project?->project_name ?? $ps->service_name,
                        'renewal_date' => $ps->renewal_date,
                        'total_cost' => $ps->total_cost,
                        'amount' => $ps->total_cost,
                        'client' => $ps->project?->client,
                    ];
                });

            $upcomingRenewals = $upcomingRenewals->concat($psRenewals)->sortBy('renewal_date')->values();
        }

        $totalPayable = max($pendingAmount, max(0.0, $totalQuoted - $totalCollected));

        return response()->json([
            'total_quoted' => round($totalQuoted, 2),
            'total_collected' => round($totalCollected, 2),
            'total_paid' => round($totalCollected, 2),
            'total_payable' => round($totalPayable, 2),
            'pending_amount' => round($pendingAmount, 2),
            'pending_bills_count' => $pendingBillsCount,
            'open_bills_count' => $pendingBillsCount,
            'renewals_count' => $upcomingRenewals->count(),
            'total_clients' => $totalClients,
            'active_services_count' => $activeServices,
            'overdue_bills_count' => $overdueBills,
            'upcoming_renewals' => $upcomingRenewals,
        ]);
    }
}
