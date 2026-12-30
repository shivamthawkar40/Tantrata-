<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ActivityLogController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = ActivityLog::query()->latest('created_at')->latest('id');

        if ($request->filled('module') && $request->string('module')->toString() !== 'all') {
            $query->where('module', $request->string('module')->toString());
        }

        if ($request->filled('date')) {
            $query->whereDate('created_at', $request->string('date')->toString());
        }

        if ($request->filled('actor') && $request->string('actor')->toString() !== 'all') {
            $actorFilter = trim($request->string('actor')->toString());
            if (strtolower($actorFilter) === 'admin') {
                $query->where(function ($sub) {
                    $sub->where('actor', 'like', '%(Admin)%')
                        ->orWhere('actor', 'like', '%(Super Admin)%')
                        ->orWhere('actor', 'Admin');
                });
            } else {
                $query->where(function ($sub) use ($actorFilter) {
                    $sub->where('actor', $actorFilter)
                        ->orWhere('actor', 'like', $actorFilter . ' (%)')
                        ->orWhere('actor', 'like', $actorFilter . '%');
                });
            }
        }

        if ($request->filled('search')) {
            $q = '%' . $request->string('search')->toString() . '%';
            $query->where(function ($sub) use ($q) {
                $sub->where('description', 'like', $q)
                    ->orWhere('action_type', 'like', $q)
                    ->orWhere('module', 'like', $q)
                    ->orWhere('actor', 'like', $q);
            });
        }

        $limit = min(max((int) $request->input('limit', 200), 1), 500);

        $logs = $query->limit($limit)->get()->map(function (ActivityLog $log) {
            if ($log->module === 'auth' && in_array($log->action_type, ['Admin Login', 'Admin Logout'], true)) {
                $role = $log->meta['user_role'] ?? null;
                $actor = (string) ($log->actor ?? '');
                if ($role === 'staff' || ($role && !in_array($role, ['admin', 'super_admin'], true)) || str_contains($actor, '(Staff)')) {
                    $log->action_type = $log->action_type === 'Admin Login' ? 'Staff Login' : 'Staff Logout';
                }
            }
            $meta = is_array($log->meta) ? $log->meta : [];
            $log->setAttribute('changes', $meta['changes'] ?? []);
            $log->setAttribute('total_quoted', $meta['total_quoted'] ?? null);
            return $log;
        });

        return response()->json($logs);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'module' => ['required', 'string', 'max:60'],
            'action_type' => ['required', 'string', 'max:60'],
            'actor' => ['nullable', 'string', 'max:120'],
            'description' => ['required', 'string', 'max:500'],
            'meta' => ['nullable', 'array'],
        ]);

        $user = $request->user();
        $roleLabel = match ($user?->role) {
            'super_admin' => 'Super Admin',
            'admin' => 'Admin',
            'staff' => 'Staff',
            default => $user?->role ? ucfirst(str_replace('_', ' ', $user->role)) : null,
        };
        $actorName = $user?->name ?: ($validated['actor'] ?? 'Admin');
        $formattedActor = $roleLabel ? "{$actorName} ({$roleLabel})" : $actorName;

        $meta = $validated['meta'] ?? [];
        if ($user) {
            $meta['user_id'] = $user->id;
            $meta['user_email'] = $user->email;
            $meta['user_role'] = $user->role;
        }

        $log = ActivityLog::create([
            'module' => $validated['module'],
            'action_type' => $validated['action_type'],
            'actor' => $formattedActor,
            'description' => $validated['description'],
            'meta' => $meta ?: null,
        ]);

        return response()->json($log, 201);
    }

    public function destroy(ActivityLog $activityLog): JsonResponse
    {
        return response()->json([
            'message' => 'Activity log entries are read-only and cannot be deleted.',
        ], 403);
    }

    public function clearAll(): JsonResponse
    {
        return response()->json([
            'message' => 'Activity log entries are read-only and cannot be cleared.',
        ], 403);
    }
}
