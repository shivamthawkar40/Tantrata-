<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rule;

class StaffController extends Controller
{
    public const ALL_MODULES = [
        'dashboard',
        'clients',
        'services',
        'projects',
        'staff',
        'billings',
        'notifications',
        'activity-log',
    ];

    public function index(): JsonResponse
    {
        return response()->json(User::latest()->get());
    }

    public function store(Request $request): JsonResponse
    {
        $actor = $request->user();
        if (!$actor || !$actor->isAdmin()) {
            return response()->json(['message' => 'Only administrators can create staff or manage permissions.'], 403);
        }

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'phone' => ['nullable', 'string', 'max:14', 'regex:/^(\+91[\-\s]?)?[6-9]\d{9}$/'],
            'email' => ['nullable', 'email', 'max:255', Rule::unique('users', 'email')],
            'role' => 'sometimes|in:super_admin,admin,staff',
            'is_active' => 'sometimes|boolean',
            'permissions' => 'sometimes|nullable|array',
            'permissions.*' => ['string', Rule::in(self::ALL_MODULES)],
            'password' => 'required|string|min:6|confirmed',
        ]);

        $validated['name'] = $this->capitalizeName($validated['name']);
        if (!empty($validated['email'])) {
            $validated['email'] = strtolower(trim($validated['email']));
        }
        $validated['password'] = Hash::make($validated['password']);
        $role = $validated['role'] ?? 'staff';
        $validated['permissions'] = in_array($role, ['admin', 'super_admin'], true)
            ? self::ALL_MODULES
            : array_values(array_unique($validated['permissions'] ?? []));

        $staff = User::create($validated);

        return response()->json($staff, 201);
    }

    public function show(User $staff): JsonResponse
    {
        return response()->json($staff->load('projects'));
    }

    public function update(Request $request, User $staff): JsonResponse
    {
        $actor = $request->user();
        if (!$actor || !$actor->isAdmin()) {
            return response()->json(['message' => 'Only administrators can update staff or manage permissions.'], 403);
        }

        $validated = $request->validate([
            'name' => ['sometimes', 'required', 'string', 'max:255'],
            'phone' => ['nullable', 'string', 'max:14', 'regex:/^(\+91[\-\s]?)?[6-9]\d{9}$/'],
            'email' => ['nullable', 'email', 'max:255', Rule::unique('users', 'email')->ignore($staff->id)],
            'role' => 'sometimes|in:super_admin,admin,staff',
            'is_active' => 'sometimes|boolean',
            'permissions' => 'sometimes|nullable|array',
            'permissions.*' => ['string', Rule::in(self::ALL_MODULES)],
            'password' => 'nullable|string|min:6|confirmed',
        ]);

        if (isset($validated['name'])) {
            $validated['name'] = $this->capitalizeName($validated['name']);
        }
        if (!empty($validated['email'])) {
            $validated['email'] = strtolower(trim($validated['email']));
        }

        if (empty($validated['password'])) {
            unset($validated['password']);
        } else {
            $validated['password'] = Hash::make($validated['password']);
        }

        $effectiveRole = $validated['role'] ?? $staff->role;
        if (in_array($effectiveRole, ['admin', 'super_admin'], true)) {
            $validated['permissions'] = self::ALL_MODULES;
        } elseif (array_key_exists('permissions', $validated)) {
            $validated['permissions'] = array_values(array_unique($validated['permissions'] ?? []));
        }

        $staff->update($validated);

        return response()->json($staff);
    }

    public function destroy(Request $request, User $staff): JsonResponse
    {
        $actor = $request->user();
        if (!$actor || !$actor->isAdmin()) {
            return response()->json(['message' => 'Only administrators can delete staff accounts.'], 403);
        }

        $staff->delete();

        return response()->json(['message' => 'Staff deleted']);
    }

    private function capitalizeName(string $name): string
    {
        $trimmed = trim($name);
        if ($trimmed === '') {
            return '';
        }

        return (string) preg_replace_callback(
            '/(^|\s)(\p{L})/u',
            static fn (array $m): string => $m[1] . mb_strtoupper($m[2], 'UTF-8'),
            $trimmed
        );
    }
}
