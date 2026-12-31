<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class CheckModulePermission
{
    public function handle(Request $request, Closure $next, string ...$modules): Response
    {
        $user = $request->user();

        if (!$user) {
            return response()->json(['message' => 'Unauthenticated.'], 401);
        }

        if ($user->isAdmin()) {
            return $next($request);
        }

        if ($user->isClient()) {
            return response()->json([
                'message' => 'Access denied. Clients can only access the Client Portal.',
            ], 403);
        }

        $method = strtoupper($request->method());
        $requiredAction = match ($method) {
            'POST' => 'add',
            'PUT', 'PATCH' => 'edit',
            'DELETE' => 'delete',
            default => 'read',
        };

        if ($requiredAction === 'read') {
            foreach ($modules as $module) {
                if ($user->hasPermission($module, 'read')) {
                    return $next($request);
                }
            }

            return response()->json([
                'message' => 'You do not have permission to access this module.',
            ], 403);
        }

        // Write requests (add/edit/delete): allow if user has the required action on the primary module
        // (or on any listed module for cross-module sub-actions like marking paid from Clients).
        $primary = $modules[0] ?? null;
        if ($primary && $user->hasPermission($primary, $requiredAction)) {
            return $next($request);
        }
        foreach (array_slice($modules, 1) as $fallbackModule) {
            if ($user->hasPermission($fallbackModule, $requiredAction)) {
                return $next($request);
            }
        }

        // Differentiate between "no access to module" vs "read-only"
        $hasReadAny = false;
        foreach ($modules as $module) {
            if ($user->hasPermission($module, 'read')) {
                $hasReadAny = true;
                break;
            }
        }
        $label = ucfirst($requiredAction);

        return response()->json([
            'message' => $hasReadAny
                ? "You do not have '{$label}' permission in this module."
                : 'You do not have permission to access this module.',
        ], 403);
    }
}
