<?php

namespace App\Services;

use App\Models\Billing;
use App\Models\Project;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Validation\ValidationException;

class BillingService
{
    public function list(array $filters = []): Collection
    {
        $query = Billing::with(['client', 'service'])->latest('billing_date');

        if (!empty($filters['status'])) {
            $query->where('status', $filters['status']);
        }

        if (!empty($filters['client_id'])) {
            $query->where('client_id', (int) $filters['client_id']);
        }

        return $query->get();
    }

    public function create(array $data): Billing
    {
        $this->assertWithinProjectBalance($data);
        $billing = Billing::create($data);

        return $billing->load(['client', 'service']);
    }

    public function update(Billing $billing, array $data): Billing
    {
        $this->assertWithinProjectBalance($data, $billing);

        if (($data['status'] ?? null) === 'paid' && !$billing->paid_at) {
            $data['paid_at'] = now();
        }

        $billing->update($data);

        return $billing->load(['client', 'service']);
    }

    public function markPaid(Billing $billing): Billing
    {
        $this->assertWithinProjectBalance([
            'amount' => $billing->amount,
            'status' => 'paid',
        ], $billing);

        $billing->update([
            'status' => 'paid',
            'paid_at' => now(),
        ]);

        return $billing->load(['client', 'service']);
    }

    public function delete(Billing $billing): void
    {
        $billing->delete();
    }

    private function assertWithinProjectBalance(array $data, ?Billing $exclude = null): void
    {
        $amount = round((float) ($data['amount'] ?? $exclude?->amount ?? 0), 2);
        if ($amount <= 0) {
            throw ValidationException::withMessages([
                'amount' => ['Payment amount must be greater than ₹0.00.'],
            ]);
        }

        $project = $this->resolveProject($data, $exclude);
        if (!$project) {
            return;
        }

        $quoted = round((float) ($project->total_price_quoted ?? $project->price ?? 0), 2);
        if ($quoted <= 0) {
            return;
        }

        $alreadyPaid = (float) Billing::query()
            ->where('client_id', $project->client_id)
            ->when($exclude?->id, fn ($q) => $q->where('id', '!=', $exclude->id))
            ->whereRaw('LOWER(status) IN (?, ?, ?, ?)', ['paid', 'full paid', 'partial paid', 'advance'])
            ->where(function ($q) use ($project) {
                $q->where('project_id', $project->id);
                if (!empty($project->project_name)) {
                    $q->orWhere(function ($sub) use ($project) {
                        $sub->whereNull('project_id')
                            ->where('domain_or_project', $project->project_name);
                    })->orWhere(function ($sub) use ($project) {
                        $sub->whereNull('project_id')
                            ->where('service_id', $project->service_id)
                            ->where(function ($s) {
                                $s->whereNull('domain_or_project')
                                    ->orWhere('domain_or_project', '');
                            });
                    });
                } else {
                    $q->orWhere(function ($sub) use ($project) {
                        $sub->whereNull('project_id')
                            ->where('service_id', $project->service_id);
                    });
                }
            })
            ->sum('amount');

        $remaining = round(max(0.0, $quoted - $alreadyPaid), 2);

        if ($amount > $remaining + 0.001) {
            $formatted = $this->formatInrAmount($remaining);
            throw ValidationException::withMessages([
                'amount' => ["Payment amount cannot exceed the remaining balance of ₹{$formatted}."],
            ]);
        }
    }

    private function resolveProject(array $data, ?Billing $exclude = null): ?Project
    {
        $projectId = $data['project_id'] ?? $exclude?->project_id ?? null;
        if ($projectId) {
            return Project::find((int) $projectId);
        }

        $clientId = $data['client_id'] ?? $exclude?->client_id ?? null;
        if (!$clientId) {
            return null;
        }

        $domainOrProject = trim((string) ($data['domain_or_project'] ?? $exclude?->domain_or_project ?? ''));
        if ($domainOrProject !== '') {
            $byName = Project::where('client_id', (int) $clientId)
                ->where('project_name', $domainOrProject)
                ->first();
            if ($byName) {
                return $byName;
            }
        }

        $serviceId = $data['service_id'] ?? $exclude?->service_id ?? null;
        if ($serviceId) {
            $matches = Project::where('client_id', (int) $clientId)
                ->where('service_id', (int) $serviceId)
                ->get();
            if ($matches->count() === 1) {
                return $matches->first();
            }
        }

        return null;
    }

    private function formatInrAmount(float $value): string
    {
        $fixed = number_format($value, 2, '.', '');
        [$intPart, $decPart] = explode('.', $fixed);
        $len = strlen($intPart);
        if ($len <= 3) {
            return "{$intPart}.{$decPart}";
        }
        $last3 = substr($intPart, -3);
        $rest = substr($intPart, 0, -3);
        $restFormatted = preg_replace('/\B(?=(\d{2})+(?!\d))/', ',', $rest);
        return "{$restFormatted},{$last3}.{$decPart}";
    }
}
