<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\Client;
use App\Models\Lead;
use App\Models\User;
use App\Support\TextFormat;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Validation\Rule;

class LeadController extends Controller
{
    public const STATUSES = ['New', 'Contacted', 'Qualified', 'Proposal Sent', 'Converted', 'Lost'];
    public const SOURCES = ['Website', 'WhatsApp', 'Referral', 'Call', 'Social Media', 'Other'];

    public function index(Request $request): JsonResponse
    {
        $query = Lead::query()
            ->with(['assignedUser:id,name,email,role', 'convertedClient:id,name'])
            ->latest('id');

        if ($request->filled('status') && $request->string('status')->toString() !== 'all') {
            $query->where('status', $request->string('status')->toString());
        }
        if ($request->filled('source') && $request->string('source')->toString() !== 'all') {
            $query->where('source', $request->string('source')->toString());
        }
        if ($request->filled('assigned_to') && $request->string('assigned_to')->toString() !== 'all') {
            $query->where('assigned_to', (int) $request->input('assigned_to'));
        }
        if ($request->filled('search')) {
            $q = '%' . trim($request->string('search')->toString()) . '%';
            $query->where(function ($sub) use ($q) {
                $sub->where('name', 'like', $q)
                    ->orWhere('company_name', 'like', $q)
                    ->orWhere('phone', 'like', $q)
                    ->orWhere('email', 'like', $q)
                    ->orWhere('service_interest', 'like', $q);
            });
        }

        return response()->json($query->get());
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:140'],
            'company_name' => ['nullable', 'string', 'max:160'],
            'phone' => ['required', 'string', 'max:30'],
            'email' => ['nullable', 'email:rfc', 'max:160'],
            'service_interest' => ['nullable', 'string', 'max:160'],
            'source' => ['nullable', 'string', 'max:60'],
            'status' => ['nullable', Rule::in(self::STATUSES)],
            'estimated_value' => ['nullable', 'numeric', 'min:0'],
            'follow_up_date' => ['nullable', 'date'],
            'assigned_to' => ['nullable', 'integer', 'exists:users,id'],
            'notes' => ['nullable', 'string'],
        ]);

        $validated['name'] = TextFormat::capitalizeFirst($validated['name']);
        if (!empty($validated['company_name'])) {
            $validated['company_name'] = TextFormat::capitalizeFirst($validated['company_name']);
        }
        $validated['source'] = $validated['source'] ?: 'Website';
        $validated['status'] = $validated['status'] ?: 'New';

        $lead = Lead::create($validated);
        $lead->load(['assignedUser:id,name,email,role', 'convertedClient:id,name']);

        $this->logLeadEvent(
            $request->user(),
            'Lead Created',
            "Added new lead \"{$lead->name}\" ({$lead->source})",
            [
                'lead_id' => $lead->id,
                'changes' => array_values(array_filter([
                    ['field' => 'Status', 'to' => $lead->status],
                    $lead->estimated_value ? ['field' => 'Est. Value', 'to' => '₹' . number_format((float) $lead->estimated_value, 2)] : null,
                ])),
            ]
        );

        return response()->json($lead, 201);
    }

    public function update(Request $request, Lead $lead): JsonResponse
    {
        $oldStatus = $lead->status;
        $oldVal = $lead->estimated_value !== null ? (float) $lead->estimated_value : null;

        $validated = $request->validate([
            'name' => ['sometimes', 'required', 'string', 'max:140'],
            'company_name' => ['nullable', 'string', 'max:160'],
            'phone' => ['sometimes', 'required', 'string', 'max:30'],
            'email' => ['nullable', 'email:rfc', 'max:160'],
            'service_interest' => ['nullable', 'string', 'max:160'],
            'source' => ['nullable', 'string', 'max:60'],
            'status' => ['nullable', Rule::in(self::STATUSES)],
            'estimated_value' => ['nullable', 'numeric', 'min:0'],
            'follow_up_date' => ['nullable', 'date'],
            'assigned_to' => ['nullable', 'integer', 'exists:users,id'],
            'notes' => ['nullable', 'string'],
        ]);

        if (isset($validated['name'])) {
            $validated['name'] = TextFormat::capitalizeFirst($validated['name']);
        }
        if (!empty($validated['company_name'])) {
            $validated['company_name'] = TextFormat::capitalizeFirst($validated['company_name']);
        }

        $lead->update($validated);
        $lead->load(['assignedUser:id,name,email,role', 'convertedClient:id,name']);

        $changes = [];
        if ($oldStatus !== $lead->status) {
            $changes[] = ['field' => 'Status', 'from' => $oldStatus, 'to' => $lead->status];
        }
        $newVal = $lead->estimated_value !== null ? (float) $lead->estimated_value : null;
        if ($oldVal !== $newVal) {
            $changes[] = [
                'field' => 'Est. Value',
                'from' => $oldVal !== null ? '₹' . number_format($oldVal, 2) : '-',
                'to' => $newVal !== null ? '₹' . number_format($newVal, 2) : '-',
            ];
        }

        $this->logLeadEvent(
            $request->user(),
            $oldStatus !== $lead->status ? 'Lead Status Updated' : 'Lead Updated',
            "Updated lead \"{$lead->name}\" ({$lead->status})",
            ['lead_id' => $lead->id, 'changes' => $changes]
        );

        return response()->json($lead);
    }

    public function destroy(Request $request, Lead $lead): JsonResponse
    {
        $name = $lead->name;
        $id = $lead->id;
        $lead->delete();

        $this->logLeadEvent(
            $request->user(),
            'Lead Deleted',
            "Deleted lead \"{$name}\"",
            ['lead_id' => $id]
        );

        return response()->json(['message' => 'Lead deleted.']);
    }

    public function convertToClient(Request $request, Lead $lead): JsonResponse
    {
        if ($lead->converted_client_id) {
            $existing = Client::find($lead->converted_client_id);
            if ($existing) {
                return response()->json([
                    'message' => 'This lead has already been converted to a client.',
                    'client' => $existing,
                    'lead' => $lead->load(['assignedUser:id,name,email,role', 'convertedClient:id,name']),
                ], 422);
            }
        }

        // Prevent duplicate client creation using blind index hashes
        $phoneHash = Client::hashPhone($lead->phone);
        $emailHash = Client::hashEmail($lead->email);
        $existingClient = null;
        if ($phoneHash) {
            $existingClient = Client::where('phone_hash', $phoneHash)->first();
        }
        if (!$existingClient && $emailHash) {
            $existingClient = Client::where('email_hash', $emailHash)->first();
        }

        $client = $existingClient ?: Client::create([
            'name' => TextFormat::capitalizeFirst($lead->name),
            'company_name' => $lead->company_name ? TextFormat::capitalizeFirst($lead->company_name) : null,
            'phone' => $lead->phone,
            'email' => $lead->email,
            'notes' => trim(implode("\n", array_filter([
                $lead->service_interest ? "Service Interest: {$lead->service_interest}" : null,
                $lead->source ? "Lead Source: {$lead->source}" : null,
                $lead->notes,
            ]))) ?: null,
        ]);

        $oldStatus = $lead->status;
        $lead->update([
            'status' => 'Converted',
            'converted_client_id' => $client->id,
        ]);
        Cache::forget(DashboardController::CACHE_KEY);

        $lead->load(['assignedUser:id,name,email,role', 'convertedClient:id,name']);

        $this->logLeadEvent(
            $request->user(),
            'Lead Converted',
            "Converted lead \"{$lead->name}\" into client \"{$client->name}\"",
            [
                'lead_id' => $lead->id,
                'client_id' => $client->id,
                'changes' => [
                    ['field' => 'Status', 'from' => $oldStatus, 'to' => 'Converted'],
                    ['field' => 'Client Created', 'to' => $client->name],
                ],
            ]
        );

        return response()->json([
            'message' => $existingClient
                ? "Linked lead to existing client \"{$client->name}\" and marked Converted."
                : "Lead converted to client \"{$client->name}\" successfully.",
            'client' => $client,
            'lead' => $lead,
            'reused_existing' => (bool) $existingClient,
        ], $existingClient ? 200 : 201);
    }

    private function logLeadEvent(?User $actor, string $actionType, string $description, array $meta = []): void
    {
        $roleLabel = match ($actor?->role) {
            'super_admin' => 'Super Admin',
            'admin' => 'Admin',
            'staff' => 'Staff',
            default => null,
        };
        $actorName = $actor?->name ?: 'Admin';
        $formattedActor = $roleLabel ? "{$actorName} ({$roleLabel})" : $actorName;

        ActivityLog::create([
            'module' => 'leads',
            'action_type' => $actionType,
            'actor' => $formattedActor,
            'description' => $description,
            'meta' => array_merge($meta, $actor ? [
                'user_id' => $actor->id,
                'user_email' => $actor->email,
                'user_role' => $actor->role,
            ] : []),
        ]);
    }
}
