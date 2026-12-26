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

        $activeServices = Schema::hasTable('project_services')
            ? ProjectServiceItem::count()
            : 0;

        $totalQuoted = Schema::hasTable('projects')
            ? (float) Project::sum('total_price_quoted')
            : 0.0;

        $totalCollected = Schema::hasTable('billings')
            ? (float) Billing::where('status', 'paid')->sum('amount')
            : 0.0;

        $pendingAmount = 0.0;
        $overdueBills = 0;
        $pendingBillsCount = 0;
        $upcomingRenewals = collect();

        if (Schema::hasTable('billings')) {
            $amountCol = Schema::hasColumn('billings', 'balance_due') ? 'balance_due' : 'amount';
            $dueCol = Schema::hasColumn('billings', 'due_date') ? 'due_date' : 'renewal_date';

            $pendingQuery = Billing::query()->whereIn('status', ['pending', 'partial', 'overdue']);
            $pendingAmount = (float) $pendingQuery->sum($amountCol);
            $pendingBillsCount = (int) $pendingQuery->count();

            $overdueBills = (int) Billing::query()
                ->where('status', 'overdue')
                ->orWhere(function ($q) use ($dueCol) {
                    $q->whereIn('status', ['pending', 'partial'])
                        ->whereNotNull($dueCol)
                        ->whereDate($dueCol, '<', now('Asia/Kolkata')->toDateString());
                })
                ->count();

            $upcomingBillRenewals = Billing::with(['client', 'service'])
                ->whereNotNull('renewal_date')
                ->where('status', '!=', 'paid')
                ->whereBetween('renewal_date', [
                    now('Asia/Kolkata')->toDateString(),
                    now('Asia/Kolkata')->addDays(30)->toDateString(),
                ])
                ->orderBy('renewal_date')
                ->get();

            $upcomingRenewals = $upcomingBillRenewals;
        }

        if (Schema::hasTable('project_services') && Schema::hasColumn('project_services', 'renewal_date')) {
            $psRenewals = ProjectServiceItem::with(['project.client'])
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
            'total_quoted' => $totalQuoted,
            'total_collected' => $totalCollected,
            'total_payable' => $totalPayable,
            'pending_amount' => $pendingAmount,
            'pending_bills_count' => $pendingBillsCount,
            'renewals_count' => $upcomingRenewals->count(),
            'total_clients' => $totalClients,
            'active_services_count' => $activeServices,
            'overdue_bills_count' => $overdueBills,
            'upcoming_renewals' => $upcomingRenewals,
        ]);
    }
}
