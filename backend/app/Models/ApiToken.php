<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Str;

class ApiToken extends Model
{
    protected $fillable = [
        'user_id',
        'name',
        'token_hash',
        'last_used_at',
        'expires_at',
    ];

    protected $casts = [
        'last_used_at' => 'datetime',
        'expires_at' => 'datetime',
    ];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /**
     * Issue a new random token, returning [plainTextToken, ApiToken model].
     *
     * @return array{0: string, 1: self}
     */
    public static function issue(User $user, string $name = 'web', ?int $days = null): array
    {
        $plain = bin2hex(random_bytes(32)) . '.' . Str::random(16);
        $record = static::create([
            'user_id' => $user->id,
            'name' => $name,
            'token_hash' => hash('sha256', $plain),
            'last_used_at' => now(),
            'expires_at' => $days ? now()->addDays($days) : null,
        ]);

        return [$plain, $record];
    }

    public static function findValidToken(string $plain): ?self
    {
        $hash = hash('sha256', $plain);
        $token = static::with('user')->where('token_hash', $hash)->first();

        if (!$token || !$token->user) {
            return null;
        }

        if ($token->expires_at && $token->expires_at->isPast()) {
            $token->delete();
            return null;
        }

        if (isset($token->user->is_active) && !$token->user->is_active) {
            return null;
        }

        return $token;
    }
}
