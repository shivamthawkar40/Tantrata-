<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Mail\LeadMeetingReminderMail;
use App\Models\ActivityLog;
use App\Models\Client;
use App\Models\Lead;
use App\Models\LeadCommunication;
use App\Models\LeadMeeting;
use App\Models\NotificationLog;
use App\Models\Reminder;
use App\Models\Service;
use App\Models\User;
use App\Services\WhatsAppService;
use App\Support\TextFormat;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;

class LeadController extends Controller
{
    public const STATUSES = ['New', 'Contacted', 'Interested', 'Qualified', 'Proposal Sent', 'Converted', 'Lost'];
    public const SOURCES = ['Website', 'WhatsApp', 'Referral', 'Call', 'Social Media', 'Other'];
    public const CALL_STATUSES = ['Called', 'Not Called', 'No Answer', 'Follow-up Required'];
    public const MEETING_STATUSES = ['Scheduled', 'Completed', 'Rescheduled', 'Cancelled', 'No Show'];

    public function __construct(
        private readonly WhatsAppService $whatsAppService,
    ) {
    }

    public function index(Request $request): JsonResponse
    {
        $query = Lead::query()
            ->with([
                'service:id,name,billing_cycle',
                'assignedUser:id,name,email,phone,role',
                'convertedClient:id,name',
                'communications' => fn ($q) => $q->with('loggedByUser:id,name,role')->limit(1),
                'meetings' => fn ($q) => $q->with('assignedStaff:id,name,email,phone,role'),
            ])
            ->withCount(['communications', 'meetings'])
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
        $searchTerm = $request->filled('search') ? mb_strtolower(trim($request->string('search')->toString())) : '';

        $leads = $query->get();
        if ($searchTerm !== '') {
            $leads = $leads->filter(function (Lead $lead) use ($searchTerm) {
                $haystacks = [
                    $lead->name,
                    $lead->company_name,
                    $lead->phone,
                    $lead->email,
                    $lead->service_interest,
                    $lead->costing_notes,
                ];
                foreach ($haystacks as $val) {
                    if ($val !== null && $val !== '' && str_contains(mb_strtolower((string) $val), $searchTerm)) {
                        return true;
                    }
                }
                return false;
            })->values();
        }

        $serviceMap = Service::query()->pluck('name', 'id')->all();

        $leads->each(function (Lead $lead) use ($serviceMap) {
            $this->attachComputedServiceNames($lead, $serviceMap);
        });

        return response()->json($leads);
    }

    public function show(Lead $lead): JsonResponse
    {
        $lead->load([
            'service:id,name,billing_cycle',
            'assignedUser:id,name,email,phone,role',
            'convertedClient:id,name',
            'communications.loggedByUser:id,name,role',
            'meetings.assignedStaff:id,name,email,phone,role',
            'meetings.createdByUser:id,name,role',
        ])->loadCount(['communications', 'meetings']);

        $serviceMap = Service::query()->pluck('name', 'id')->all();
        $this->attachComputedServiceNames($lead, $serviceMap);

        return response()->json($lead);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:140'],
            'company_name' => ['nullable', 'string', 'max:160'],
            'phone' => ['required', 'string', 'max:20', 'regex:/^(\+91[\-\s]?)?[6-9][0-9]{9}$/'],
            'email' => ['nullable', 'string', 'max:160', 'regex:/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/'],
            'service_id' => ['nullable', 'integer', 'exists:services,id'],
            'service_ids' => ['nullable', 'array'],
            'service_ids.*' => ['integer', 'exists:services,id'],
            'service_interest' => ['nullable', 'string', 'max:255'],
            'source' => ['nullable', 'string', 'max:60'],
            'status' => ['nullable', Rule::in(self::STATUSES)],
            'estimated_value' => ['nullable', 'numeric', 'min:0', 'max:99999999.99'],
            'costing_amount' => ['nullable', 'numeric', 'min:0', 'max:99999999.99'],
            'costing_notes' => ['nullable', 'string'],
            'follow_up_date' => ['nullable', 'date'],
            'assigned_to' => ['nullable', 'integer', 'exists:users,id'],
            'notes' => ['nullable', 'string'],
        ], [
            'phone.regex' => 'Enter a valid 10-digit Indian mobile number (starting with 6–9).',
            'email.regex' => 'Enter a valid email address (e.g. name@company.com).',
            'costing_amount.max' => 'Maximum allowed amount is ₹9,99,99,999.99.',
            'estimated_value.max' => 'Maximum allowed amount is ₹9,99,99,999.99.',
            'costing_amount.min' => 'Amount cannot be negative.',
            'estimated_value.min' => 'Amount cannot be negative.',
        ]);

        $validated['phone'] = $this->normalizeIndianPhone($validated['phone']);
        if (!empty($validated['email'])) {
            $validated['email'] = strtolower(trim($validated['email']));
            if ($emailErr = $this->validateEmailDomain($validated['email'])) {
                return response()->json([
                    'message' => $emailErr,
                    'errors' => ['email' => [$emailErr]],
                ], 422);
            }
        }

        $validated['name'] = TextFormat::capitalizeFirst($validated['name']);
        if (!empty($validated['company_name'])) {
            $validated['company_name'] = TextFormat::capitalizeFirst($validated['company_name']);
        }
        $validated['source'] = $validated['source'] ?: 'Website';
        $validated['status'] = $validated['status'] ?: 'New';

        $this->syncServiceFields($validated);

        $lead = Lead::create($validated);
        $lead->load([
            'service:id,name,billing_cycle',
            'assignedUser:id,name,email,phone,role',
            'convertedClient:id,name',
            'communications' => fn ($q) => $q->with('loggedByUser:id,name,role')->limit(1),
            'meetings' => fn ($q) => $q->with('assignedStaff:id,name,email,phone,role'),
        ])->loadCount(['communications', 'meetings']);

        $this->attachComputedServiceNames($lead, Service::query()->pluck('name', 'id')->all());

        $this->logLeadEvent(
            $request->user(),
            'Lead Created',
            "Added new lead \"{$lead->name}\" ({$lead->source})",
            [
                'lead_id' => $lead->id,
                'changes' => array_values(array_filter([
                    ['field' => 'Status', 'to' => $lead->status],
                    $lead->service_interest ? ['field' => 'Service', 'to' => $lead->service_interest] : null,
                    $lead->costing_amount !== null ? ['field' => 'Costing', 'to' => '₹' . number_format((float) $lead->costing_amount, 2)] : null,
                    $lead->estimated_value !== null ? ['field' => 'Est. Value', 'to' => '₹' . number_format((float) $lead->estimated_value, 2)] : null,
                ])),
            ]
        );

        return response()->json($lead, 201);
    }

    public function update(Request $request, Lead $lead): JsonResponse
    {
        $oldStatus = $lead->status;
        $oldVal = $lead->estimated_value !== null ? (float) $lead->estimated_value : null;
        $oldCosting = $lead->costing_amount !== null ? (float) $lead->costing_amount : null;

        $validated = $request->validate([
            'name' => ['sometimes', 'required', 'string', 'max:140'],
            'company_name' => ['nullable', 'string', 'max:160'],
            'phone' => ['sometimes', 'required', 'string', 'max:20', 'regex:/^(\+91[\-\s]?)?[6-9][0-9]{9}$/'],
            'email' => ['nullable', 'string', 'max:160', 'regex:/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/'],
            'service_id' => ['nullable', 'integer', 'exists:services,id'],
            'service_ids' => ['nullable', 'array'],
            'service_ids.*' => ['integer', 'exists:services,id'],
            'service_interest' => ['nullable', 'string', 'max:255'],
            'source' => ['nullable', 'string', 'max:60'],
            'status' => ['nullable', Rule::in(self::STATUSES)],
            'estimated_value' => ['nullable', 'numeric', 'min:0', 'max:99999999.99'],
            'costing_amount' => ['nullable', 'numeric', 'min:0', 'max:99999999.99'],
            'costing_notes' => ['nullable', 'string'],
            'follow_up_date' => ['nullable', 'date'],
            'assigned_to' => ['nullable', 'integer', 'exists:users,id'],
            'notes' => ['nullable', 'string'],
        ], [
            'phone.regex' => 'Enter a valid 10-digit Indian mobile number (starting with 6–9).',
            'email.regex' => 'Enter a valid email address (e.g. name@company.com).',
            'costing_amount.max' => 'Maximum allowed amount is ₹9,99,99,999.99.',
            'estimated_value.max' => 'Maximum allowed amount is ₹9,99,99,999.99.',
            'costing_amount.min' => 'Amount cannot be negative.',
            'estimated_value.min' => 'Amount cannot be negative.',
        ]);

        if (isset($validated['phone'])) {
            $validated['phone'] = $this->normalizeIndianPhone($validated['phone']);
        }
        if (array_key_exists('email', $validated) && !empty($validated['email'])) {
            $validated['email'] = strtolower(trim($validated['email']));
            if ($emailErr = $this->validateEmailDomain($validated['email'])) {
                return response()->json([
                    'message' => $emailErr,
                    'errors' => ['email' => [$emailErr]],
                ], 422);
            }
        }

        if (isset($validated['name'])) {
            $validated['name'] = TextFormat::capitalizeFirst($validated['name']);
        }
        if (!empty($validated['company_name'])) {
            $validated['company_name'] = TextFormat::capitalizeFirst($validated['company_name']);
        }

        if (array_key_exists('service_id', $validated) || array_key_exists('service_ids', $validated) || array_key_exists('service_interest', $validated)) {
            $this->syncServiceFields($validated);
        }

        $lead->update($validated);
        $lead->load([
            'service:id,name,billing_cycle',
            'assignedUser:id,name,email,phone,role',
            'convertedClient:id,name',
            'communications' => fn ($q) => $q->with('loggedByUser:id,name,role')->limit(1),
            'meetings' => fn ($q) => $q->with('assignedStaff:id,name,email,phone,role'),
        ])->loadCount(['communications', 'meetings']);

        $this->attachComputedServiceNames($lead, Service::query()->pluck('name', 'id')->all());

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
        $newCosting = $lead->costing_amount !== null ? (float) $lead->costing_amount : null;
        if ($oldCosting !== $newCosting) {
            $changes[] = [
                'field' => 'Costing',
                'from' => $oldCosting !== null ? '₹' . number_format($oldCosting, 2) : '-',
                'to' => $newCosting !== null ? '₹' . number_format($newCosting, 2) : '-',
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

    /* =========================================================
       Communication & Call Tracking
       ========================================================= */

    public function communications(Lead $lead): JsonResponse
    {
        $items = $lead->communications()
            ->with('loggedByUser:id,name,role')
            ->get();

        return response()->json($items);
    }

    public function storeCommunication(Request $request, Lead $lead): JsonResponse
    {
        $validated = $request->validate([
            'call_status' => ['required', Rule::in(self::CALL_STATUSES)],
            'communicated_at' => ['required', 'date'],
            'notes' => ['nullable', 'string'],
        ]);

        $comm = $lead->communications()->create([
            'call_status' => $validated['call_status'],
            'communicated_at' => Carbon::parse($validated['communicated_at']),
            'notes' => isset($validated['notes']) ? trim($validated['notes']) : null,
            'logged_by' => $request->user()?->id,
        ]);

        $this->refreshLeadCallSummary($lead);

        $comm->load('loggedByUser:id,name,role');

        $this->logLeadEvent(
            $request->user(),
            'Call Logged',
            "Logged {$comm->call_status} for lead \"{$lead->name}\"" . ($comm->notes ? ": {$comm->notes}" : ''),
            [
                'lead_id' => $lead->id,
                'communication_id' => $comm->id,
                'changes' => [
                    ['field' => 'Call Status', 'to' => $comm->call_status],
                ],
            ]
        );

        return response()->json([
            'communication' => $comm,
            'last_call_status' => $lead->last_call_status,
            'last_call_at' => $lead->last_call_at?->toIso8601String(),
        ], 201);
    }

    public function destroyCommunication(Request $request, Lead $lead, LeadCommunication $communication): JsonResponse
    {
        if ((int) $communication->lead_id !== (int) $lead->id) {
            return response()->json(['message' => 'Communication entry does not belong to this lead.'], 404);
        }

        $communication->delete();
        $this->refreshLeadCallSummary($lead);

        $this->logLeadEvent(
            $request->user(),
            'Call Log Deleted',
            "Removed a call log entry from lead \"{$lead->name}\"",
            ['lead_id' => $lead->id]
        );

        return response()->json([
            'message' => 'Communication log deleted.',
            'last_call_status' => $lead->last_call_status,
            'last_call_at' => $lead->last_call_at?->toIso8601String(),
        ]);
    }

    /* =========================================================
       Meeting Scheduling, Status & Automated Reminders
       ========================================================= */

    public function upcomingMeetings(Request $request): JsonResponse
    {
        $limit = max(1, min(50, (int) $request->input('limit', 12)));
        $today = Carbon::today()->toDateString();

        $meetings = LeadMeeting::query()
            ->with([
                'lead:id,name,company_name,phone,service_interest,costing_amount,estimated_value,status,converted_client_id',
                'assignedStaff:id,name,email,phone,role',
            ])
            ->whereNotIn('status', ['Cancelled'])
            ->where(function ($q) use ($today) {
                $q->whereDate('meeting_date', '>=', $today)
                    ->orWhereIn('status', ['Scheduled', 'Rescheduled']);
            })
            ->orderBy('meeting_date')
            ->orderBy('meeting_time')
            ->limit($limit)
            ->get();

        return response()->json($meetings);
    }

    public function meetings(Lead $lead): JsonResponse
    {
        $items = $lead->meetings()
            ->with(['assignedStaff:id,name,email,phone,role', 'createdByUser:id,name,role'])
            ->get();

        return response()->json($items);
    }

    public function storeMeeting(Request $request, Lead $lead): JsonResponse
    {
        $validated = $request->validate([
            'title' => ['required', 'string', 'max:180'],
            'meeting_date' => ['required', 'date'],
            'meeting_time' => ['required', 'string', 'max:16'],
            'assigned_staff_id' => ['nullable', 'integer', 'exists:users,id'],
            'status' => ['nullable', Rule::in(self::MEETING_STATUSES)],
            'mode' => ['nullable', 'string', 'max:60'],
            'location_or_link' => ['nullable', 'string', 'max:255'],
            'notes' => ['nullable', 'string'],
            'send_reminders' => ['nullable', 'boolean'],
        ]);

        $meeting = $lead->meetings()->create([
            'title' => trim($validated['title']),
            'meeting_date' => $validated['meeting_date'],
            'meeting_time' => trim($validated['meeting_time']),
            'assigned_staff_id' => $validated['assigned_staff_id'] ?? $lead->assigned_to,
            'status' => $validated['status'] ?? 'Scheduled',
            'mode' => isset($validated['mode']) ? trim($validated['mode']) : null,
            'location_or_link' => isset($validated['location_or_link']) ? trim($validated['location_or_link']) : null,
            'notes' => isset($validated['notes']) ? trim($validated['notes']) : null,
            'created_by' => $request->user()?->id,
        ]);

        $shouldRemind = $request->boolean('send_reminders', true);
        $dispatchSummary = null;
        if ($shouldRemind) {
            $dispatchSummary = $this->dispatchMeetingReminders($meeting, $lead, $request->user(), 'scheduled');
        }

        $meeting->load(['assignedStaff:id,name,email,phone,role', 'createdByUser:id,name,role']);

        $this->logLeadEvent(
            $request->user(),
            'Meeting Scheduled',
            "Scheduled meeting \"{$meeting->title}\" for lead \"{$lead->name}\" on "
                . Carbon::parse($meeting->meeting_date)->format('d/m/Y')
                . " at {$meeting->meeting_time}"
                . ($meeting->assignedStaff ? " (Assigned: {$meeting->assignedStaff->name})" : ''),
            [
                'lead_id' => $lead->id,
                'meeting_id' => $meeting->id,
                'dispatch' => $dispatchSummary,
                'changes' => array_values(array_filter([
                    ['field' => 'Meeting Status', 'to' => $meeting->status],
                    $dispatchSummary ? ['field' => 'Email', 'to' => $dispatchSummary['email_sent'] ? 'Sent' : 'Not sent'] : null,
                    $dispatchSummary ? ['field' => 'WhatsApp', 'to' => $dispatchSummary['whatsapp_sent'] ? 'Sent' : 'Not sent'] : null,
                ])),
            ]
        );

        return response()->json([
            'meeting' => $meeting,
            'dispatch' => $dispatchSummary,
        ], 201);
    }

    public function updateMeeting(Request $request, Lead $lead, LeadMeeting $meeting): JsonResponse
    {
        if ((int) $meeting->lead_id !== (int) $lead->id) {
            return response()->json(['message' => 'Meeting does not belong to this lead.'], 404);
        }

        $oldStatus = $meeting->status;
        $oldDate = $meeting->meeting_date?->toDateString();
        $oldTime = $meeting->meeting_time;
        $oldStaff = $meeting->assigned_staff_id;

        $validated = $request->validate([
            'title' => ['sometimes', 'required', 'string', 'max:180'],
            'meeting_date' => ['sometimes', 'required', 'date'],
            'meeting_time' => ['sometimes', 'required', 'string', 'max:16'],
            'assigned_staff_id' => ['nullable', 'integer', 'exists:users,id'],
            'status' => ['nullable', Rule::in(self::MEETING_STATUSES)],
            'mode' => ['nullable', 'string', 'max:60'],
            'location_or_link' => ['nullable', 'string', 'max:255'],
            'notes' => ['nullable', 'string'],
            'send_reminders' => ['nullable', 'boolean'],
        ]);

        unset($validated['send_reminders']);
        $meeting->update($validated);
        $meeting->refresh();

        $staffOrScheduleChanged = $oldStaff !== $meeting->assigned_staff_id
            || $oldDate !== $meeting->meeting_date?->toDateString()
            || $oldTime !== $meeting->meeting_time
            || ($oldStatus !== $meeting->status && $meeting->status === 'Rescheduled');

        $dispatchSummary = null;
        if ($request->boolean('send_reminders', $staffOrScheduleChanged) && !in_array($meeting->status, ['Cancelled', 'Completed'], true)) {
            $dispatchSummary = $this->dispatchMeetingReminders($meeting, $lead, $request->user(), 'updated');
        }

        $meeting->load(['assignedStaff:id,name,email,phone,role', 'createdByUser:id,name,role']);

        $changes = [];
        if ($oldStatus !== $meeting->status) {
            $changes[] = ['field' => 'Meeting Status', 'from' => $oldStatus, 'to' => $meeting->status];
        }
        if ($oldDate !== $meeting->meeting_date?->toDateString()) {
            $changes[] = [
                'field' => 'Meeting Date',
                'from' => $oldDate ? Carbon::parse($oldDate)->format('d/m/Y') : '-',
                'to' => $meeting->meeting_date?->format('d/m/Y') ?? '-',
            ];
        }
        if ($oldTime !== $meeting->meeting_time) {
            $changes[] = ['field' => 'Meeting Time', 'from' => $oldTime, 'to' => $meeting->meeting_time];
        }

        $this->logLeadEvent(
            $request->user(),
            $oldStatus !== $meeting->status ? 'Meeting Status Updated' : 'Meeting Updated',
            "Updated meeting \"{$meeting->title}\" for lead \"{$lead->name}\" ({$meeting->status})",
            [
                'lead_id' => $lead->id,
                'meeting_id' => $meeting->id,
                'dispatch' => $dispatchSummary,
                'changes' => $changes,
            ]
        );

        return response()->json([
            'meeting' => $meeting,
            'dispatch' => $dispatchSummary,
        ]);
    }

    public function remindMeeting(Request $request, Lead $lead, LeadMeeting $meeting): JsonResponse
    {
        if ((int) $meeting->lead_id !== (int) $lead->id) {
            return response()->json(['message' => 'Meeting does not belong to this lead.'], 404);
        }

        $dispatchSummary = $this->dispatchMeetingReminders($meeting, $lead, $request->user(), 'manual');
        $meeting->load(['assignedStaff:id,name,email,phone,role', 'createdByUser:id,name,role']);

        $this->logLeadEvent(
            $request->user(),
            'Meeting Reminder Sent',
            "Sent reminder for meeting \"{$meeting->title}\" (Lead: {$lead->name})",
            [
                'lead_id' => $lead->id,
                'meeting_id' => $meeting->id,
                'dispatch' => $dispatchSummary,
                'changes' => [
                    ['field' => 'Email', 'to' => $dispatchSummary['email_sent'] ? 'Sent' : ($dispatchSummary['email_status'] ?: 'Failed')],
                    ['field' => 'WhatsApp', 'to' => $dispatchSummary['whatsapp_sent'] ? 'Sent' : ($dispatchSummary['whatsapp_status'] ?: 'Not sent')],
                ],
            ]
        );

        return response()->json([
            'meeting' => $meeting,
            'dispatch' => $dispatchSummary,
        ]);
    }

    public function destroyMeeting(Request $request, Lead $lead, LeadMeeting $meeting): JsonResponse
    {
        if ((int) $meeting->lead_id !== (int) $lead->id) {
            return response()->json(['message' => 'Meeting does not belong to this lead.'], 404);
        }

        $title = $meeting->title;
        $meeting->delete();

        $this->logLeadEvent(
            $request->user(),
            'Meeting Deleted',
            "Deleted meeting \"{$title}\" from lead \"{$lead->name}\"",
            ['lead_id' => $lead->id]
        );

        return response()->json(['message' => 'Meeting deleted.']);
    }

    /* =========================================================
       Convert Lead to Client
       ========================================================= */

    public function convertToClient(Request $request, Lead $lead): JsonResponse
    {
        if ($lead->converted_client_id) {
            $existing = Client::find($lead->converted_client_id);
            if ($existing) {
                return response()->json([
                    'message' => 'This lead has already been converted to a client.',
                    'client' => $existing,
                    'lead' => $lead->load(['service:id,name,billing_cycle', 'assignedUser:id,name,email,phone,role', 'convertedClient:id,name']),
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

        $costing = $lead->costing_amount ?? $lead->estimated_value;
        $assignedName = $lead->assignedUser?->name;

        $normalizedPhone = $this->normalizeIndianPhone((string) $lead->phone);
        $clientPhone = preg_match('/^[6-9][0-9]{9}$/', $normalizedPhone) === 1
            ? '+91' . $normalizedPhone
            : null;

        $client = $existingClient ?: Client::create([
            'name' => TextFormat::capitalizeFirst($lead->name),
            'company_name' => $lead->company_name ? TextFormat::capitalizeFirst($lead->company_name) : null,
            'phone' => $clientPhone,
            'email' => $lead->email,
            'notes' => trim(implode("\n", array_filter([
                $lead->service_interest ? "Service Interest: {$lead->service_interest}" : null,
                $costing !== null ? 'Quoted Costing: ₹' . number_format((float) $costing, 2) : null,
                $lead->costing_notes ? "Costing Notes: {$lead->costing_notes}" : null,
                $assignedName ? "Assigned Staff: {$assignedName}" : null,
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

        $lead->load([
            'service:id,name,billing_cycle',
            'assignedUser:id,name,email,phone,role',
            'convertedClient:id,name',
            'communications' => fn ($q) => $q->with('loggedByUser:id,name,role')->limit(1),
            'meetings' => fn ($q) => $q->with('assignedStaff:id,name,email,phone,role'),
        ])->loadCount(['communications', 'meetings']);
        $this->attachComputedServiceNames($lead, Service::query()->pluck('name', 'id')->all());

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

    /* =========================================================
       Helpers
       ========================================================= */

    private function validateEmailDomain(string $email): ?string
    {
        $normalized = strtolower(trim($email));
        $parts = explode('@', $normalized);
        if (count($parts) !== 2 || $parts[0] === '' || $parts[1] === '') {
            return 'Enter a valid email address (e.g. name@company.com).';
        }
        $domain = $parts[1];

        $coreProviders = [
            'gmail.com',
            'googlemail.com',
            'yahoo.com',
            'outlook.com',
            'hotmail.com',
            'icloud.com',
            'proton.me',
        ];

        $trustedDomains = [
            'gmail.com',
            'googlemail.com',
            'yahoo.com',
            'yahoo.in',
            'yahoo.co.in',
            'ymail.com',
            'outlook.com',
            'hotmail.com',
            'live.com',
            'msn.com',
            'icloud.com',
            'me.com',
            'proton.me',
            'protonmail.com',
            'rediffmail.com',
            'zoho.com',
            'mail.com',
            'email.com',
            'aol.com',
        ];

        if (!in_array($domain, $trustedDomains, true)) {
            $bestMatch = null;
            $bestDist = PHP_INT_MAX;
            foreach ($coreProviders as $provider) {
                $dist = levenshtein($domain, $provider);
                if ($dist > 0 && $dist <= 2 && $dist < $bestDist) {
                    $bestDist = $dist;
                    $bestMatch = $provider;
                }
            }
            if ($bestMatch !== null) {
                return "Invalid email domain (@{$domain}). Please enter a valid email address (e.g. name@{$bestMatch}).";
            }
        }

        // Enforce Laravel email:rfc,dns validation when DNS is reachable (graceful skip when offline)
        if (function_exists('checkdnsrr')) {
            try {
                if (@checkdnsrr('gmail.com', 'MX')) {
                    $dnsValidator = Validator::make(
                        ['email' => $normalized],
                        ['email' => ['email:rfc,dns']]
                    );
                    if ($dnsValidator->fails()) {
                        return "Invalid email domain (@{$domain}). Please enter a valid email address (e.g. name@gmail.com).";
                    }
                }
            } catch (\Throwable) {
                // Skip DNS rejection if DNS lookup fails in offline environments
            }
        }

        return null;
    }

    private function normalizeIndianPhone(string $raw): string
    {
        $digits = preg_replace('/\D+/', '', $raw) ?? '';
        if (strlen($digits) === 12 && str_starts_with($digits, '91')) {
            $digits = substr($digits, 2);
        } elseif (strlen($digits) === 11 && str_starts_with($digits, '0')) {
            $digits = substr($digits, 1);
        }
        return strlen($digits) > 10 ? substr($digits, -10) : $digits;
    }

    private function syncServiceFields(array &$validated): void
    {
        $ids = [];
        if (!empty($validated['service_ids']) && is_array($validated['service_ids'])) {
            $ids = array_values(array_unique(array_map('intval', array_filter($validated['service_ids']))));
        }
        if (!empty($validated['service_id']) && !in_array((int) $validated['service_id'], $ids, true)) {
            array_unshift($ids, (int) $validated['service_id']);
        }

        if (!empty($ids)) {
            $validated['service_ids'] = $ids;
            $validated['service_id'] = $ids[0];
            $names = Service::whereIn('id', $ids)->pluck('name')->all();
            $custom = trim((string) ($validated['service_interest'] ?? ''));
            if ($custom === '') {
                $validated['service_interest'] = implode(', ', $names);
            }
        } else {
            if (array_key_exists('service_ids', $validated)) {
                $validated['service_ids'] = null;
            }
            if (array_key_exists('service_id', $validated)) {
                $validated['service_id'] = null;
            }
        }
    }

    private function attachComputedServiceNames(Lead $lead, array $serviceMap): void
    {
        $names = [];
        $ids = is_array($lead->service_ids) ? $lead->service_ids : [];
        if ($lead->service_id && !in_array($lead->service_id, $ids, true)) {
            array_unshift($ids, $lead->service_id);
        }
        foreach ($ids as $sid) {
            if (isset($serviceMap[$sid])) {
                $names[] = $serviceMap[$sid];
            }
        }
        $lead->setAttribute('service_names', $names);
        $lead->setAttribute('latest_communication', $lead->relationLoaded('communications') ? $lead->communications->first() : null);
    }

    private function refreshLeadCallSummary(Lead $lead): void
    {
        $latest = $lead->communications()
            ->orderByDesc('communicated_at')
            ->orderByDesc('id')
            ->first();

        $lead->update([
            'last_call_status' => $latest?->call_status,
            'last_call_at' => $latest?->communicated_at,
        ]);
    }

    private function dispatchMeetingReminders(LeadMeeting $meeting, Lead $lead, ?User $actor, string $stage): array
    {
        $lead->loadMissing('service:id,name');
        $staff = $meeting->assigned_staff_id ? User::find($meeting->assigned_staff_id) : null;

        $dateDisplay = $meeting->meeting_date?->format('d/m/Y') ?? '-';
        $timeDisplay = LeadMeetingReminderMail::formatTime12h($meeting->meeting_time);
        $costing = $lead->costing_amount ?? $lead->estimated_value;
        $costingText = $costing !== null && $costing !== '' ? '₹' . number_format((float) $costing, 2) : 'Not quoted';
        $serviceText = $lead->service_interest ?: ($lead->service?->name ?: 'General Enquiry');
        $modeText = trim(($meeting->mode ?: 'TBD') . ($meeting->location_or_link ? " ({$meeting->location_or_link})" : ''));

        // 1. In-App Notification in the existing Notifications bell
        $reminder = null;
        try {
            $reminderData = [
                'client_id' => $lead->converted_client_id,
                'related_type' => LeadMeeting::class,
                'related_id' => $meeting->id,
                'title' => "Meeting: {$meeting->title} ({$lead->name})",
                'description' => "Lead: {$lead->name} ({$lead->phone}) | Service: {$serviceText} | Quote: {$costingText} | Mode: {$modeText}"
                    . ($staff ? " | Assigned: {$staff->name}" : '')
                    . ($meeting->notes ? " | Notes: {$meeting->notes}" : ''),
                'category' => 'lead_meeting',
                'due_date' => $meeting->meeting_date?->toDateString() ?? now()->toDateString(),
                'reminder_date' => $meeting->meeting_date?->toDateString() ?? now()->toDateString(),
                'priority' => 'high',
                'notification_type' => 'in_app',
                'repeat_frequency' => 'none',
                'status' => 'pending',
                'is_auto_generated' => true,
                'created_by' => $actor?->name ?? 'Admin',
            ];

            if ($meeting->in_app_reminder_id) {
                $reminder = Reminder::find($meeting->in_app_reminder_id);
                $reminder?->update($reminderData);
            }
            if (!$reminder) {
                $reminder = Reminder::create($reminderData);
            }

            NotificationLog::create([
                'reminder_id' => $reminder->id,
                'client_id' => $lead->converted_client_id,
                'user_id' => $staff?->id ?? $actor?->id,
                'notification_type' => 'in_app',
                'recipient' => $staff?->name ?? 'Admin',
                'notification_stage' => "lead_meeting_{$stage}",
                'scheduled_at' => now(),
                'sent_at' => now(),
                'delivery_status' => 'sent',
            ]);
        } catch (\Throwable $e) {
            Log::warning('Lead meeting in-app notification failed', ['error' => $e->getMessage()]);
        }

        // 2. Email Reminder to assigned staff
        $emailSent = false;
        $emailStatus = 'No staff email available';
        if ($staff && !empty($staff->email)) {
            try {
                Mail::to($staff->email)->send(new LeadMeetingReminderMail($meeting, $lead, $staff));
                $emailSent = true;
                $emailStatus = "Sent to {$staff->email}";
            } catch (\Throwable $e) {
                $emailStatus = 'Email failed: ' . mb_substr($e->getMessage(), 0, 180);
                Log::warning('Lead meeting email failed', ['meeting_id' => $meeting->id, 'error' => $e->getMessage()]);
            }

            NotificationLog::create([
                'reminder_id' => $reminder?->id,
                'client_id' => $lead->converted_client_id,
                'user_id' => $staff->id,
                'notification_type' => 'email',
                'recipient' => $staff->email,
                'notification_stage' => "lead_meeting_{$stage}",
                'scheduled_at' => now(),
                'sent_at' => $emailSent ? now() : null,
                'delivery_status' => $emailSent ? 'sent' : 'failed',
                'error_message' => $emailSent ? null : $emailStatus,
            ]);
        }

        // 3. WhatsApp Reminder to assigned staff (via existing WhatsAppService / Node.js bot)
        $whatsappSent = false;
        $whatsappStatus = 'No staff phone available';
        $whatsappConfigured = $this->whatsAppService->isConfigured();
        if ($staff && !empty($staff->phone)) {
            $lines = [
                '*Tantrata Solution*',
                '------------------',
                "*Lead Meeting Reminder* ({$meeting->status})",
                '',
                "*Agenda:* {$meeting->title}",
                "*Lead:* {$lead->name}" . ($lead->company_name ? " ({$lead->company_name})" : ''),
                "*Phone:* {$lead->phone}",
                "*Service:* {$serviceText}",
                "*Costing:* {$costingText}",
                "*Date & Time:* {$dateDisplay} at {$timeDisplay}",
                "*Mode:* {$modeText}",
            ];
            if ($meeting->notes) {
                $lines[] = "*Notes:* {$meeting->notes}";
            }
            $lines[] = '';
            $lines[] = 'Regards,';
            $lines[] = "*Tantrata Solution* \u{1F60A}";
            $caption = implode("\n", $lines);

            $waRes = $this->whatsAppService->sendText($staff->phone, $caption);
            $whatsappSent = (bool) ($waRes['sent'] ?? false);
            $whatsappStatus = mb_substr((string) ($waRes['message'] ?? 'Unknown WhatsApp status'), 0, 220);

            NotificationLog::create([
                'reminder_id' => $reminder?->id,
                'client_id' => $lead->converted_client_id,
                'user_id' => $staff->id,
                'notification_type' => 'whatsapp',
                'recipient' => $staff->phone,
                'notification_stage' => "lead_meeting_{$stage}",
                'scheduled_at' => now(),
                'sent_at' => $whatsappSent ? now() : null,
                'delivery_status' => $whatsappSent ? 'sent' : 'failed',
                'error_message' => $whatsappSent ? null : $whatsappStatus,
            ]);
        }

        $meeting->update([
            'email_sent' => $emailSent,
            'email_status' => $emailStatus,
            'whatsapp_sent' => $whatsappSent,
            'whatsapp_status' => $whatsappStatus,
            'reminder_sent_at' => now(),
            'in_app_reminder_id' => $reminder?->id ?? $meeting->in_app_reminder_id,
        ]);

        return [
            'in_app_sent' => (bool) $reminder,
            'email_sent' => $emailSent,
            'email_status' => $emailStatus,
            'whatsapp_sent' => $whatsappSent,
            'whatsapp_configured' => $whatsappConfigured,
            'whatsapp_status' => $whatsappStatus,
        ];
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
