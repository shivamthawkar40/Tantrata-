<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\Client;
use App\Models\ClientAccessPermission;
use App\Models\User;
use App\Support\EmailValidator;
use App\Support\TextFormat;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rule;

class ClientController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        $isAdmin = $user && $user->isAdmin();

        $clients = Client::query()
            ->visibleTo($user)
            ->with([
                'projects:id,client_id,total_price_quoted,frequency,status,start_date,end_date',
                'billings:id,client_id,project_id,amount,status,billing_date,renewal_date',
            ])
            ->withCount(['projects', 'billings'])
            ->latest('id')
            ->get()
            ->map(function (Client $c) use ($isAdmin) {
                $totals = $this->computeClientTotals($c);
                $arr = $c->toArray();
                unset($arr['projects'], $arr['billings']);
                $arr['total_quoted'] = $totals['total_quoted'];
                $arr['total_paid'] = $totals['total_paid'];
                $arr['due_amount'] = $totals['due_amount'];
                $arr['pending_amount'] = $totals['due_amount'];
                $arr['can_view'] = true;
                $arr['is_locked'] = (bool) $c->is_locked;
                if (!$isAdmin && $c->is_locked) {
                    $arr['can_view'] = true;
                }
                return $arr;
            })
            ->values();

        return response()->json($clients);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:120', 'regex:/^[\pL\s.\'-]+$/u'],
            'company_name' => ['nullable', 'string', 'max:150'],
            'phone' => ['nullable', 'string', 'max:20', 'regex:/^(\+91[\-\s]?)?[6-9]\d{9}$/'],
            'email' => ['nullable', 'string', 'max:150', EmailValidator::rule(false)],
            'gst' => ['nullable', 'string', 'max:30'],
            'gst_number' => ['nullable', 'string', 'max:30'],
            'address' => ['nullable', 'string'],
            'notes' => ['nullable', 'string'],
        ], [
            'name.regex' => 'Client name can only contain letters and spaces.',
            'phone.regex' => 'Enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.',
        ]);
        if (array_key_exists('email', $validated)) {
            $validated['email'] = EmailValidator::normalize($validated['email']);
        }

        $errors = [];
        $emailHash = Client::hashEmail($validated['email'] ?? null);
        if ($emailHash && Client::where('email_hash', $emailHash)->exists()) {
            $errors['email'] = ['A client with this email already exists.'];
        }
        $phoneHash = Client::hashPhone($validated['phone'] ?? null);
        if ($phoneHash && Client::where('phone_hash', $phoneHash)->exists()) {
            $errors['phone'] = ['A client with this phone number already exists.'];
        }
        if (!empty($errors)) {
            return response()->json([
                'message' => reset($errors)[0],
                'errors' => $errors,
            ], 422);
        }

        $validated['name'] = TextFormat::capitalizeFirst($validated['name']);
        if (!empty($validated['company_name'])) {
            $validated['company_name'] = TextFormat::capitalizeFirst($validated['company_name']);
        }
        if (array_key_exists('gst_number', $validated)) {
            $validated['gst'] = $validated['gst_number'] ?: ($validated['gst'] ?? null);
            unset($validated['gst_number']);
        }

        $client = Client::create($validated);
        Cache::forget(DashboardController::CACHE_KEY);
        return response()->json($client, 201);
    }

    public function show(Request $request, Client $client): JsonResponse
    {
        if (!$client->canUserView($request->user())) {
            return response()->json([
                'message' => 'This client is locked. You do not have permission to access it.',
            ], 403);
        }

        $client->load([
            'projects' => function ($q) {
                $q->with(['service', 'staff'])->latest('id');
            },
            'billings' => function ($q) {
                $q->with(['service'])->latest('id');
            },
        ]);
        $totals = $this->computeClientTotals($client);
        $client->setAttribute('total_quoted', $totals['total_quoted']);
        $client->setAttribute('total_paid', $totals['total_paid']);
        $client->setAttribute('due_amount', $totals['due_amount']);
        $client->setAttribute('pending_amount', $totals['due_amount']);
        $client->setAttribute('can_view', true);

        return response()->json($client);
    }

    public function update(Request $request, Client $client): JsonResponse
    {
        if (!$client->canUserView($request->user())) {
            return response()->json([
                'message' => 'This client is locked. You do not have permission to edit it.',
            ], 403);
        }

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:120', 'regex:/^[\pL\s.\'-]+$/u'],
            'company_name' => ['nullable', 'string', 'max:150'],
            'phone' => ['nullable', 'string', 'max:20', 'regex:/^(\+91[\-\s]?)?[6-9]\d{9}$/'],
            'email' => ['nullable', 'string', 'max:150', EmailValidator::rule(false)],
            'gst' => ['nullable', 'string', 'max:30'],
            'gst_number' => ['nullable', 'string', 'max:30'],
            'address' => ['nullable', 'string'],
            'notes' => ['nullable', 'string'],
        ], [
            'name.regex' => 'Client name can only contain letters and spaces.',
            'phone.regex' => 'Enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.',
        ]);
        if (array_key_exists('email', $validated)) {
            $validated['email'] = EmailValidator::normalize($validated['email']);
        }

        $errors = [];
        $emailHash = Client::hashEmail($validated['email'] ?? null);
        if ($emailHash && Client::where('email_hash', $emailHash)->where('id', '!=', $client->id)->exists()) {
            $errors['email'] = ['Another client already uses this email.'];
        }
        $phoneHash = Client::hashPhone($validated['phone'] ?? null);
        if ($phoneHash && Client::where('phone_hash', $phoneHash)->where('id', '!=', $client->id)->exists()) {
            $errors['phone'] = ['Another client already uses this phone number.'];
        }
        if (!empty($errors)) {
            return response()->json([
                'message' => reset($errors)[0],
                'errors' => $errors,
            ], 422);
        }

        $validated['name'] = TextFormat::capitalizeFirst($validated['name']);
        if (!empty($validated['company_name'])) {
            $validated['company_name'] = TextFormat::capitalizeFirst($validated['company_name']);
        }
        if (array_key_exists('gst_number', $validated)) {
            $validated['gst'] = $validated['gst_number'] ?: ($validated['gst'] ?? null);
            unset($validated['gst_number']);
        }

        $client->update($validated);
        Cache::forget(DashboardController::CACHE_KEY);
        $client->load([
            'projects' => function ($q) {
                $q->with(['service', 'staff'])->latest('id');
            },
            'billings' => function ($q) {
                $q->with(['service'])->latest('id');
            },
        ]);
        $totals = $this->computeClientTotals($client);
        $client->setAttribute('total_quoted', $totals['total_quoted']);
        $client->setAttribute('total_paid', $totals['total_paid']);
        $client->setAttribute('due_amount', $totals['due_amount']);
        $client->setAttribute('pending_amount', $totals['due_amount']);
        $client->setAttribute('can_view', true);

        return response()->json($client);
    }

    public function destroy(Request $request, Client $client): JsonResponse
    {
        if (!$client->canUserView($request->user())) {
            return response()->json([
                'message' => 'This client is locked. You do not have permission to delete it.',
            ], 403);
        }

        $client->delete();
        Cache::forget(DashboardController::CACHE_KEY);
        return response()->json(['message' => 'Client deleted']);
    }

    public function lock(Request $request, Client $client): JsonResponse
    {
        $actor = $request->user();
        if (!$actor || !$actor->isAdmin()) {
            return response()->json(['message' => 'Only administrators can lock clients or change the lock PIN.'], 403);
        }

        $validated = $request->validate([
            'pin' => ['required', 'string', 'regex:/^\d{4,6}$/'],
            'pin_confirmation' => ['nullable', 'string', 'same:pin'],
        ], [
            'pin.regex' => 'PIN must be 4 to 6 numeric digits.',
            'pin_confirmation.same' => 'PIN confirmation does not match.',
        ]);

        $wasLocked = (bool) $client->is_locked;
        $client->update([
            'is_locked' => true,
            'lock_pin' => Hash::make($validated['pin']),
            'locked_by' => $actor->id,
            'locked_at' => now(),
        ]);

        Cache::forget(DashboardController::CACHE_KEY);

        $actionType = $wasLocked ? 'Lock PIN Updated' : 'Client Locked';
        $this->logClientSecurityEvent(
            $actor,
            $actionType,
            $wasLocked
                ? "Updated lock PIN for client \"{$client->name}\""
                : "Locked client \"{$client->name}\" with a custom PIN",
            ['client_id' => $client->id, 'client_name' => $client->name]
        );

        return response()->json([
            'message' => $wasLocked ? 'Client lock PIN updated.' : 'Client locked successfully.',
            'is_locked' => true,
            'locked_at' => $client->locked_at,
        ]);
    }

    public function verifyPin(Request $request, Client $client): JsonResponse
    {
        $actor = $request->user();
        if (!$client->canUserView($actor)) {
            return response()->json([
                'message' => 'This client is locked. You do not have permission to access it.',
            ], 403);
        }

        if (!$client->is_locked || empty($client->lock_pin)) {
            return response()->json(['unlocked' => true]);
        }

        $validated = $request->validate([
            'pin' => ['required', 'string', 'max:12'],
        ]);

        if (!Hash::check($validated['pin'], (string) $client->lock_pin)) {
            return response()->json([
                'unlocked' => false,
                'message' => 'Invalid PIN. Please enter the correct 4–6 digit PIN.',
            ], 422);
        }

        return response()->json([
            'unlocked' => true,
            'message' => 'Client unlocked for this session.',
        ]);
    }

    public function unlock(Request $request, Client $client): JsonResponse
    {
        $actor = $request->user();
        if (!$actor || !$actor->isAdmin()) {
            return response()->json(['message' => 'Only administrators can remove a client lock.'], 403);
        }

        $client->update([
            'is_locked' => false,
            'lock_pin' => null,
            'locked_by' => null,
            'locked_at' => null,
        ]);

        $client->accessPermissions()->delete();
        Cache::forget(DashboardController::CACHE_KEY);

        $this->logClientSecurityEvent(
            $actor,
            'Client Unlocked',
            "Removed lock from client \"{$client->name}\"",
            ['client_id' => $client->id, 'client_name' => $client->name]
        );

        return response()->json([
            'message' => 'Client lock removed.',
            'is_locked' => false,
        ]);
    }

    public function permissions(Request $request, Client $client): JsonResponse
    {
        $actor = $request->user();
        if (!$actor || !$actor->isAdmin()) {
            return response()->json(['message' => 'Only administrators can view client access permissions.'], 403);
        }

        $existing = $client->accessPermissions()
            ->pluck('can_view', 'user_id')
            ->toArray();

        $staff = User::query()
            ->where('role', 'staff')
            ->orderBy('name')
            ->get(['id', 'name', 'email', 'role', 'is_active'])
            ->map(function (User $u) use ($existing) {
                return [
                    'user_id' => $u->id,
                    'name' => $u->name,
                    'email' => $u->email,
                    'is_active' => (bool) $u->is_active,
                    'can_view' => !empty($existing[$u->id]),
                ];
            });

        return response()->json([
            'client_id' => $client->id,
            'client_name' => $client->name,
            'is_locked' => (bool) $client->is_locked,
            'staff' => $staff,
        ]);
    }

    public function updatePermissions(Request $request, Client $client): JsonResponse
    {
        $actor = $request->user();
        if (!$actor || !$actor->isAdmin()) {
            return response()->json(['message' => 'Only administrators can manage client access permissions.'], 403);
        }

        $validated = $request->validate([
            'permissions' => ['required', 'array'],
            'permissions.*.user_id' => ['required', 'integer', 'exists:users,id'],
            'permissions.*.can_view' => ['required', 'boolean'],
        ]);

        $existing = $client->accessPermissions()->pluck('can_view', 'user_id')->toArray();
        $staffMap = User::whereIn('id', collect($validated['permissions'])->pluck('user_id')->all())
            ->pluck('name', 'id')
            ->toArray();

        $granted = [];
        $revoked = [];

        foreach ($validated['permissions'] as $row) {
            $uid = (int) $row['user_id'];
            $canView = (bool) $row['can_view'];
            $prev = !empty($existing[$uid]);

            ClientAccessPermission::updateOrCreate(
                ['client_id' => $client->id, 'user_id' => $uid],
                ['can_view' => $canView, 'granted_by' => $actor->id]
            );

            if ($canView && !$prev) {
                $granted[] = $staffMap[$uid] ?? "User #{$uid}";
            } elseif (!$canView && $prev) {
                $revoked[] = $staffMap[$uid] ?? "User #{$uid}";
            }
        }

        if (!empty($granted)) {
            $this->logClientSecurityEvent(
                $actor,
                'Client Access Granted',
                'Granted access to locked client "' . $client->name . '" for: ' . implode(', ', $granted),
                ['client_id' => $client->id, 'granted' => $granted]
            );
        }
        if (!empty($revoked)) {
            $this->logClientSecurityEvent(
                $actor,
                'Client Access Revoked',
                'Revoked access to locked client "' . $client->name . '" for: ' . implode(', ', $revoked),
                ['client_id' => $client->id, 'revoked' => $revoked]
            );
        }

        Cache::forget(DashboardController::CACHE_KEY);

        return response()->json([
            'message' => 'Client access permissions updated.',
            'granted' => $granted,
            'revoked' => $revoked,
        ]);
    }

    private function computeClientTotals(Client $client): array
    {
        $projects = $client->relationLoaded('projects') ? $client->projects : $client->projects()->get();
        $billings = $client->relationLoaded('billings') ? $client->billings : $client->billings()->get();

        $isPaidStatus = static function (?string $status): bool {
            $s = strtolower(trim((string) $status));
            return in_array($s, ['paid', 'full paid', 'completed', 'settled'], true);
        };

        $paidByProject = [];
        $unpaidFallback = 0.0;
        foreach ($billings as $b) {
            $amt = (float) ($b->amount ?? 0);
            if ($isPaidStatus($b->status)) {
                $pid = $b->project_id ? (int) $b->project_id : 0;
                if ($pid > 0) {
                    $paidByProject[$pid] = ($paidByProject[$pid] ?? 0.0) + $amt;
                }
            } else {
                $unpaidFallback += max(0.0, (float) ($b->balance_due ?? $amt));
            }
        }

        if ($projects->isEmpty()) {
            $due = round(max(0.0, $unpaidFallback), 2);
            return [
                'total_quoted' => 0.0,
                'total_paid' => 0.0,
                'due_amount' => $due,
            ];
        }

        $totalQuoted = 0.0;
        $totalPaid = 0.0;
        $totalDue = 0.0;
        foreach ($projects as $p) {
            $quoted = (float) ($p->total_price_quoted ?? $p->total_cost ?? $p->price ?? 0);
            $paid = (float) ($paidByProject[(int) $p->id] ?? 0.0);
            $remaining = max(0.0, $quoted - $paid);
            $totalQuoted += $quoted;
            $totalPaid += $paid;
            $totalDue += $remaining;
        }

        return [
            'total_quoted' => round($totalQuoted, 2),
            'total_paid' => round($totalPaid, 2),
            'due_amount' => round($totalDue, 2),
        ];
    }

    private function logClientSecurityEvent(User $actor, string $actionType, string $description, array $meta = []): void
    {
        $roleLabel = match ($actor->role) {
            'super_admin' => 'Super Admin',
            'admin' => 'Admin',
            default => 'Staff',
        };

        ActivityLog::create([
            'module' => 'clients',
            'action_type' => $actionType,
            'actor' => "{$actor->name} ({$roleLabel})",
            'description' => $description,
            'meta' => array_merge($meta, [
                'user_id' => $actor->id,
                'user_email' => $actor->email,
                'user_role' => $actor->role,
            ]),
        ]);
    }
}
