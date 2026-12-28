<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\MorphTo;

class Reminder extends Model
{
    use HasFactory;

    protected $fillable = [
        'client_id',
        'related_type',
        'related_id',
        'title',
        'description',
        'category',
        'due_date',
        'reminder_date',
        'days_before_due',
        'emails_per_day',
        'stop_on_acknowledge',
        'priority',
        'notification_type',
        'repeat_frequency',
        'status',
        'completed_at',
        'acknowledged_at',
        'acknowledged_by',
        'snoozed_until',
        'emails_sent_today',
        'last_email_sent_date',
        'last_email_sent_at',
        'is_auto_generated',
        'created_by',
    ];

    protected $casts = [
        'due_date' => 'date:Y-m-d',
        'reminder_date' => 'date:Y-m-d',
        'snoozed_until' => 'date:Y-m-d',
        'completed_at' => 'datetime',
        'acknowledged_at' => 'datetime',
        'last_email_sent_date' => 'date:Y-m-d',
        'last_email_sent_at' => 'datetime',
        'days_before_due' => 'integer',
        'emails_per_day' => 'integer',
        'emails_sent_today' => 'integer',
        'stop_on_acknowledge' => 'boolean',
        'is_auto_generated' => 'boolean',
    ];

    public function client(): BelongsTo
    {
        return $this->belongsTo(Client::class);
    }

    public function acknowledgedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'acknowledged_by');
    }

    public function related(): MorphTo
    {
        return $this->morphTo();
    }

    public function notificationLogs(): HasMany
    {
        return $this->hasMany(NotificationLog::class);
    }
}
