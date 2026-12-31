<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class LeadMeeting extends Model
{
    use HasFactory;

    protected $fillable = [
        'lead_id',
        'title',
        'meeting_date',
        'meeting_time',
        'assigned_staff_id',
        'status',
        'mode',
        'location_or_link',
        'notes',
        'email_sent',
        'email_status',
        'whatsapp_sent',
        'whatsapp_status',
        'reminder_sent_at',
        'in_app_reminder_id',
        'created_by',
    ];

    protected $casts = [
        'meeting_date' => 'date:Y-m-d',
        'email_sent' => 'boolean',
        'whatsapp_sent' => 'boolean',
        'reminder_sent_at' => 'datetime',
    ];

    public function lead(): BelongsTo
    {
        return $this->belongsTo(Lead::class);
    }

    public function assignedStaff(): BelongsTo
    {
        return $this->belongsTo(User::class, 'assigned_staff_id');
    }

    public function createdByUser(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function reminder(): BelongsTo
    {
        return $this->belongsTo(Reminder::class, 'in_app_reminder_id');
    }
}
