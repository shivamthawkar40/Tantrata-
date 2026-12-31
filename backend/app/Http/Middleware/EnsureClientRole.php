<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureClientRole
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if (!$user) {
            return response()->json([
                'message' => 'Unauthenticated. Please sign in to continue.',
            ], 401);
        }

        if (!$user->isClient() || !$user->client_id) {
            return response()->json([
                'message' => 'This endpoint is reserved for Client Portal accounts.',
            ], 403);
        }

        return $next($request);
    }
}
