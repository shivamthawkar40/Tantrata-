<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\EmailValidator;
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
        'leads',
        'activity-log',
    ];

    public function store(Request $request): JsonResponse
    {
        $actor = $request->user();
        if (!$actor || !$actor->isAdmin()) {
            return response()->json(['message' => 'Only administrators can create staff or manage permissions.'], 403);
        }

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'phone' => ['nullable', 'string', 'max:14', 'regex:/^(\+91[\-\s]?)?[6-9]\d{9}$/'],
            'email' => ['nullable', 'string', 'max:255', EmailValidator::rule(false), Rule::unique('users', 'email')],
            'role' => 'sometimes|in:super_admin,admin,staff',
            'is_active' => 'sometimes|boolean',
            'permissions' => 'sometimes|nullable|array',
            'module_permissions' => 'sometimes|nullable|array',
            'password' => 'required|string|min:6|confirmed',
        ]);

        $validated['name'] = $this->capitalizeName($validated['name']);
        if (!empty($validated['email'])) {
            $validated['email'] = strtolower(trim($validated['email']));
        }
        $validated['password'] = Hash::make($validated['password']);
        $role = $validated['role'] ?? 'staff';
        $validated['permissions'] = $this->sanitizePermissions($role, $validated['module_permissions'] ?? $validated['permissions'] ?? []);
        unset($validated['module_permissions']);

        $staff = User::create($validated);

        return response()->json($this->formatStaff($staff), 201);
    }

    public function index(): JsonResponse
    {
        $items = User::latest()->get()->map(fn (User $u) => $this->formatStaff($u));
        return response()->json($items);
    }

    public function show(User $staff): JsonResponse
    {
        return response()->json($this->formatStaff($staff->load('projects')));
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
            'email' => ['nullable', 'string', 'max:255', EmailValidator::rule(false), Rule::unique('users', 'email')->ignore($staff->id)],
            'role' => 'sometimes|in:super_admin,admin,staff',
            'is_active' => 'sometimes|boolean',
            'permissions' => 'sometimes|nullable|array',
            'module_permissions' => 'sometimes|nullable|array',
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
            $validated['permissions'] = $this->sanitizePermissions($effectiveRole, []);
        } elseif (array_key_exists('module_permissions', $validated) || array_key_exists('permissions', $validated)) {
            $validated['permissions'] = $this->sanitizePermissions($effectiveRole, $validated['module_permissions'] ?? $validated['permissions'] ?? []);
        }
        unset($validated['module_permissions']);

        $staff->update($validated);

        return response()->json($this->formatStaff($staff->fresh()));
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

    private function sanitizePermissions(string $role, array $raw): array
    {
        if (in_array($role, ['admin', 'super_admin'], true)) {
            $full = [];
            foreach (self::ALL_MODULES as $m) {
                $full[$m] = User::ALL_ACTIONS;
            }
            return $full;
        }

        if (empty($raw)) {
            return [];
        }

        if (array_is_list($raw)) {
            $map = [];
            foreach ($raw as $m) {
                if (is_string($m)) {
                    $key = User::normalizeModuleKey($m);
                    if (in_array($key, self::ALL_MODULES, true)) {
                        $map[$key] = User::ALL_ACTIONS;
                    }
                }
            }
            return $map;
        }

        $map = [];
        foreach ($raw as $modKey => $actions) {
            if (!is_string($modKey) || !is_array($actions)) {
                continue;
            }
            $key = User::normalizeModuleKey($modKey);
            if (!in_array($key, self::ALL_MODULES, true)) {
                continue;
            }
            $clean = [];
            foreach ($actions as $act) {
                $a = strtolower(trim((string) $act));
                if (in_array($a, User::ALL_ACTIONS, true) && !in_array($a, $clean, true)) {
                    $clean[] = $a;
                }
            }
            if (!empty($clean)) {
                if (!in_array('read', $clean, true)) {
                    array_unshift($clean, 'read');
                }
                $map[$key] = $clean;
            }
        }

        return $map;
    }

    private function formatStaff(User $user): array
    {
        $map = $user->getNormalizedPermissions();
        return [
            'id' => $user->id,
            'name' => $user->name,
            'phone' => $user->phone,
            'email' => $user->email,
            'role' => $user->role,
            'is_active' => (bool) ($user->is_active ?? true),
            'permissions' => array_values(array_keys($map)),
            'module_permissions' => $map,
            'created_at' => $user->created_at?->toISOString(),
            'updated_at' => $user->updated_at?->toISOString(),
        ];
    }
}
