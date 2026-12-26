<?php

namespace App\Http\Middleware;

use App\Models\ApiToken;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Symfony\Component\HttpFoundation\Response;

class AuthenticateApiToken
{
    public function handle(Request $request, Closure $next): Response
    {
        $plain = $request->bearerToken();

        if (!$plain) {
            return response()->json([
                'message' => 'Unauthenticated. Please sign in to continue.',
            ], 401);
        }

        $token = ApiToken::findValidToken($plain);

        if (!$token) {
            return response()->json([
                'message' => 'Session expired or invalid token. Please sign in again.',
            ], 401);
        }

        $token->forceFill(['last_used_at' => now()])->saveQuietly();
        Auth::setUser($token->user);
        $request->setUserResolver(fn () => $token->user);
        $request->attributes->set('api_token', $token);

        return $next($request);
    }
}
