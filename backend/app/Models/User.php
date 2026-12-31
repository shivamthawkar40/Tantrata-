<?php

namespace App\Models;

use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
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
        'client_id',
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

    public const ALL_ACTIONS = ['read', 'add', 'edit', 'delete'];

    public function isAdmin(): bool
    {
        return in_array(strtolower(trim((string) $this->role)), ['admin', 'super_admin'], true);
    }

    public function isClient(): bool
    {
        return strtolower(trim((string) $this->role)) === 'client';
    }

    public function client(): BelongsTo
    {
        return $this->belongsTo(Client::class, 'client_id');
    }

    public static function normalizeModuleKey(string $val): string
    {
        $v = strtolower(trim($val));
        return match ($v) {
            'dashboard' => 'dashboard',
            'clients', 'client' => 'clients',
            'services', 'service' => 'services',
            'projects', 'project' => 'projects',
            'staff' => 'staff',
            'billings', 'billing', 'billing & renewals', 'billing and renewals' => 'billings',
            'notifications', 'notification', 'reminders', 'notifications & reminders', 'notifications and reminders' => 'notifications',
            'leads', 'lead', 'lead-generation', 'lead_generation', 'lead generation' => 'leads',
            'activity-log', 'activity_log', 'activity log', 'activity logs' => 'activity-log',
            default => $v,
        };
    }

    /**
     * Returns a normalized associative map: [moduleKey => ['read', 'add', 'edit', 'delete']].
     * Seamlessly supports both legacy string arrays (e.g. ['dashboard', 'clients'])
     * and granular objects (e.g. {'clients': ['read', 'add']}).
     */
    public function getNormalizedPermissions(): array
    {
        $allModules = [
            'dashboard', 'clients', 'services', 'projects',
            'staff', 'billings', 'notifications', 'leads', 'activity-log',
        ];
        if ($this->isAdmin()) {
            $map = [];
            foreach ($allModules as $m) {
                $map[$m] = self::ALL_ACTIONS;
            }
            return $map;
        }

        $perms = is_array($this->permissions) ? $this->permissions : [];
        if (empty($perms)) {
            return [];
        }

        $map = [];
        $isList = array_is_list($perms);
        if ($isList) {
            foreach ($perms as $p) {
                if (is_string($p) && trim($p) !== '') {
                    $key = self::normalizeModuleKey($p);
                    $map[$key] = self::ALL_ACTIONS;
                }
            }
        } else {
            foreach ($perms as $modKey => $actions) {
                if (!is_string($modKey)) {
                    continue;
                }
                $key = self::normalizeModuleKey($modKey);
                if (!is_array($actions)) {
                    if ($actions === true) {
                        $map[$key] = self::ALL_ACTIONS;
                    }
                    continue;
                }
                $clean = [];
                foreach ($actions as $act) {
                    $a = strtolower(trim((string) $act));
                    if (in_array($a, self::ALL_ACTIONS, true) && !in_array($a, $clean, true)) {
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
        }

        return $map;
    }

    public function hasPermission(string $module, ?string $action = null): bool
    {
        if ($this->isAdmin()) {
            return true;
        }
        $map = $this->getNormalizedPermissions();
        $target = self::normalizeModuleKey($module);
        if (!isset($map[$target]) || empty($map[$target])) {
            return false;
        }
        if ($action === null || $action === '') {
            return true;
        }
        $act = strtolower(trim($action));
        return in_array($act, $map[$target], true);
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
