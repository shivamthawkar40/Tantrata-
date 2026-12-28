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

        foreach ($modules as $module) {
            if ($user->hasPermission($module)) {
                return $next($request);
            }
        }

        return response()->json([
            'message' => 'You do not have permission to access this module.',
        ], 403);
    }
}
