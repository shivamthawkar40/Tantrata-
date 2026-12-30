<?php

namespace App\Services;

use App\Http\Controllers\Api\DashboardController;
use App\Models\Billing;
use App\Models\Project;
use App\Models\ProjectServiceItem;
use App\Models\Reminder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class ProjectService
{
    public function list(array $filters = []): Collection
    {
        $query = Project::with(['client', 'service', 'staff', 'projectServices'])->latest();

        if (!empty($filters['client_id'])) {
            $query->where('client_id', (int) $filters['client_id']);
        }

        if (!empty($filters['service_id'])) {
            $query->where('service_id', (int) $filters['service_id']);
        }

        if (!empty($filters['payment_plan'])) {
            $query->where('payment_plan', $filters['payment_plan']);
        }

        return $query->get();
    }

    public function create(array $data): Project
    {
        $data = $this->syncFrequencyFields($data);
        $project = Project::create($data);
        Cache::forget(DashboardController::CACHE_KEY);

        return $project->load(['client', 'service', 'staff', 'projectServices']);
    }

    public function update(Project $project, array $data): Project
    {
        $data = $this->syncFrequencyFields($data);
        $project->update($data);
        Cache::forget(DashboardController::CACHE_KEY);

        return $project->load(['client', 'service', 'staff', 'projectServices']);
    }

    public function delete(Project $project): void
    {
        DB::transaction(function () use ($project) {
            $projectId = $project->id;
            $clientId = $project->client_id;
            $serviceId = $project->service_id;
            $projectName = trim((string) ($project->project_name ?? ''));

            // 1. Delete related billings (by project_id OR legacy name/service match)
            $billingIds = [];
            if (Schema::hasTable('billings')) {
                $billingQuery = Billing::query()->where(function ($q) use ($projectId, $clientId, $serviceId, $projectName) {
                    if (Schema::hasColumn('billings', 'project_id')) {
                        $q->where('project_id', $projectId);
                    }
                    $q->orWhere(function ($sub) use ($clientId, $serviceId, $projectName) {
                        $sub->where('client_id', $clientId);
                        if ($projectName !== '') {
                            $sub->where('domain_or_project', $projectName);
                        } else {
                            $sub->where('service_id', $serviceId)
                                ->where(function ($empty) {
                                    $empty->whereNull('domain_or_project')->orWhere('domain_or_project', '');
                                });
                        }
                    });
                });

                $billingIds = $billingQuery->pluck('id')->all();
                $billingQuery->delete();
            }

            // 2. Delete related project service items (and collect IDs for reminders)
            $psIds = [];
            if (Schema::hasTable('project_services')) {
                $psIds = ProjectServiceItem::where('project_id', $projectId)->pluck('id')->all();
                ProjectServiceItem::where('project_id', $projectId)->delete();
            }

            // 3. Delete related reminders (linked to Project, ProjectServiceItem, or deleted Billings)
            if (Schema::hasTable('reminders')) {
                Reminder::where(function ($q) use ($projectId, $psIds, $billingIds) {
                    $q->where(function ($sub) use ($projectId) {
                        $sub->where('related_type', Project::class)->where('related_id', $projectId);
                    });
                    if (!empty($psIds)) {
                        $q->orWhere(function ($sub) use ($psIds) {
                            $sub->where('related_type', ProjectServiceItem::class)->whereIn('related_id', $psIds);
                        });
                    }
                    if (!empty($billingIds)) {
                        $q->orWhere(function ($sub) use ($billingIds) {
                            $sub->where('related_type', Billing::class)->whereIn('related_id', $billingIds);
                        });
                    }
                })->delete();
            }

            // 4. Delete the project itself
            $project->delete();
        });
        Cache::forget(DashboardController::CACHE_KEY);
    }

    private function syncFrequencyFields(array $data): array
    {
        if (!empty($data['frequency']) && empty($data['payment_plan'])) {
            $data['payment_plan'] = $data['frequency'] === 'custom' ? 'one_time' : $data['frequency'];
        } elseif (!empty($data['payment_plan']) && empty($data['frequency'])) {
            $data['frequency'] = $data['payment_plan'];
        }
        return $data;
    }
}
