<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Client extends Model
{
    use HasFactory;

    public const ENCRYPTED_COLUMNS = [
        'company_name',
        'phone',
        'email',
        'gst',
        'address',
        'notes',
    ];

    protected $fillable = [
        'name',
        'company_name',
        'phone',
        'phone_hash',
        'email',
        'email_hash',
        'gst',
        'address',
        'notes',
        'is_locked',
        'lock_pin',
        'locked_by',
        'locked_at',
    ];

    protected $hidden = [
        'lock_pin',
        'email_hash',
        'phone_hash',
    ];

    protected $casts = [
        'company_name' => 'encrypted',
        'phone' => 'encrypted',
        'email' => 'encrypted',
        'gst' => 'encrypted',
        'address' => 'encrypted',
        'notes' => 'encrypted',
        'is_locked' => 'boolean',
        'locked_at' => 'datetime',
    ];

    protected static function booted(): void
    {
        static::saving(function (Client $client) {
            $client->email_hash = static::hashEmail($client->email);
            $client->phone_hash = static::hashPhone($client->phone);
        });
    }

    public static function hashEmail(?string $email): ?string
    {
        $normalized = strtolower(trim((string) $email));
        if ($normalized === '') {
            return null;
        }
        return hash_hmac('sha256', $normalized, (string) config('app.key'));
    }

    public static function hashPhone(?string $phone): ?string
    {
        $digits = preg_replace('/\D+/', '', (string) $phone);
        if (!$digits) {
            return null;
        }
        if (strlen($digits) > 10) {
            $digits = substr($digits, -10);
        }
        return hash_hmac('sha256', $digits, (string) config('app.key'));
    }

    public function billings(): HasMany
    {
        return $this->hasMany(Billing::class);
    }

    public function projects(): HasMany
    {
        return $this->hasMany(Project::class);
    }

    public function accessPermissions(): HasMany
    {
        return $this->hasMany(ClientAccessPermission::class);
    }

    public function scopeVisibleTo(Builder $query, ?User $user): Builder
    {
        if (!$user) {
            return $query->whereRaw('1 = 0');
        }
        if ($user->isAdmin()) {
            return $query;
        }

        return $query->where(function (Builder $q) use ($user) {
            $q->where('is_locked', false)
              ->orWhereNull('is_locked')
              ->orWhereHas('accessPermissions', function (Builder $pq) use ($user) {
                  $pq->where('user_id', $user->id)
                     ->where('can_view', true);
              });
        });
    }

    public function canUserView(?User $user): bool
    {
        if (!$this->is_locked) {
            return true;
        }
        if (!$user) {
            return false;
        }
        if ($user->isAdmin()) {
            return true;
        }

        return $this->accessPermissions()
            ->where('user_id', $user->id)
            ->where('can_view', true)
            ->exists();
    }
}
