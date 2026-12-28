<?php

namespace App\Http\Resources;

use App\Models\Billing;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class ProjectResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $quoted = (float) ($this->total_price_quoted ?? $this->price ?? 0);

        // Sum all paid billing records matching this project
        $paidAmount = (float) Billing::query()
            ->where('client_id', $this->client_id)
            ->whereRaw('LOWER(status) IN (?, ?, ?, ?)', ['paid', 'full paid', 'partial paid', 'advance'])
            ->where(function ($q) {
                $q->where('project_id', $this->id);
                if ($this->project_name) {
                    $q->orWhere('domain_or_project', $this->project_name)
                        ->orWhere(function ($sub) {
                            $sub->whereNull('project_id')
                                ->where('service_id', $this->service_id)
                                ->where(function ($s) {
                                    $s->whereNull('domain_or_project')
                                        ->orWhere('domain_or_project', '');
                                });
                        });
                } else {
                    $q->orWhere(function ($sub) {
                        $sub->whereNull('project_id')->where('service_id', $this->service_id);
                    });
                }
            })
            ->sum('amount');

        $pendingAmount = max(0.0, $quoted - $paidAmount);

        $computedStatus = $this->status;
        if (!$computedStatus) {
            if ($quoted > 0 && $paidAmount >= $quoted) {
                $computedStatus = 'Full Paid';
            } elseif ($paidAmount > 0 && $paidAmount < $quoted) {
                $computedStatus = 'Partial Paid';
            } else {
                $computedStatus = 'Unpaid';
            }
        }

        return [
            'id' => $this->id,
            'client_id' => $this->client_id,
            'service_id' => $this->service_id,
            'staff_id' => $this->staff_id,
            'project_name' => $this->project_name,
            'start_date' => $this->start_date,
            'end_date' => $this->end_date,
            'domain_name' => $this->domain_name,
            'domain_expiry' => $this->domain_expiry,
            'hosting_provider' => $this->hosting_provider,
            'hosting_expiry' => $this->hosting_expiry,
            'project_notes' => $this->project_notes,
            'payment_plan' => $this->payment_plan,
            'frequency' => $this->frequency ?? $this->payment_plan ?? 'one_time',
            'price' => $this->price,
            'total_price_quoted' => $this->total_price_quoted,
            'paid_amount' => round($paidAmount, 2),
            'pending_amount' => round($pendingAmount, 2),
            'payment_type' => $this->payment_type,
            'payment_mode' => $this->payment_mode,
            'status' => $computedStatus,
            'client' => $this->whenLoaded('client'),
            'service' => $this->whenLoaded('service'),
            'staff' => $this->whenLoaded('staff'),
            'project_services' => $this->whenLoaded('projectServices'),
            'created_at' => $this->created_at?->toISOString(),
            'updated_at' => $this->updated_at?->toISOString(),
        ];
    }
}
