<?php

namespace App\Models;

use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;

class User extends Authenticatable
{
    /** @use HasFactory<UserFactory> */
    use HasFactory, Notifiable;

    protected $fillable = [
        'name',
        'phone',
        'email',
        'password',
        'role',
        'permissions',
        'is_active',
        'email_notifications_enabled',
    ];

    protected $hidden = [
        'password',
        'remember_token',
    ];

    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'permissions' => 'array',
            'is_active' => 'boolean',
            'email_notifications_enabled' => 'boolean',
        ];
    }

    public function isAdmin(): bool
    {
        return in_array(strtolower(trim((string) $this->role)), ['admin', 'super_admin'], true);
    }

    public function hasPermission(string $module): bool
    {
        if ($this->isAdmin()) {
            return true;
        }
        $perms = is_array($this->permissions) ? $this->permissions : [];
        if (empty($perms)) {
            return false;
        }

        $normalize = static function (string $val): string {
            $v = strtolower(trim($val));
            return match ($v) {
                'dashboard' => 'dashboard',
                'clients', 'client' => 'clients',
                'services', 'service' => 'services',
                'projects', 'project' => 'projects',
                'staff' => 'staff',
                'billings', 'billing', 'billing & renewals', 'billing and renewals' => 'billings',
                'notifications', 'notification', 'reminders', 'notifications & reminders', 'notifications and reminders' => 'notifications',
                'activity-log', 'activity_log', 'activity log', 'activity logs' => 'activity-log',
                default => $v,
            };
        };

        $target = $normalize($module);
        foreach ($perms as $p) {
            if (is_string($p) && $normalize($p) === $target) {
                return true;
            }
        }
        return false;
    }

    public function projects(): HasMany
    {
        return $this->hasMany(Project::class, 'staff_id');
    }

    public function apiTokens(): HasMany
    {
        return $this->hasMany(ApiToken::class);
    }
}
