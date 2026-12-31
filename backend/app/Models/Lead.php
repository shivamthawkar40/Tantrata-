<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

class Lead extends Model
{
    use HasFactory;

    protected $fillable = [
        'name',
        'company_name',
        'phone',
        'email',
        'service_id',
        'service_ids',
        'service_interest',
        'source',
        'status',
        'estimated_value',
        'costing_amount',
        'costing_notes',
        'follow_up_date',
        'assigned_to',
        'notes',
        'last_call_status',
        'last_call_at',
        'converted_client_id',
    ];

    public const ENCRYPTED_COLUMNS = [
        'company_name',
        'phone',
        'email',
        'notes',
    ];

    protected $casts = [
        'company_name' => 'encrypted',
        'phone' => 'encrypted',
        'email' => 'encrypted',
        'notes' => 'encrypted',
        'service_ids' => 'array',
        'estimated_value' => 'decimal:2',
        'costing_amount' => 'decimal:2',
        'follow_up_date' => 'date:Y-m-d',
        'last_call_at' => 'datetime',
    ];

    public function service(): BelongsTo
    {
        return $this->belongsTo(Service::class, 'service_id');
    }

    public function assignedUser(): BelongsTo
    {
        return $this->belongsTo(User::class, 'assigned_to');
    }

    public function convertedClient(): BelongsTo
    {
        return $this->belongsTo(Client::class, 'converted_client_id');
    }

    public function communications(): HasMany
    {
        return $this->hasMany(LeadCommunication::class)->orderByDesc('communicated_at')->orderByDesc('id');
    }

    public function latestCommunication(): HasOne
    {
        return $this->hasOne(LeadCommunication::class)->latestOfMany('communicated_at');
    }

    public function meetings(): HasMany
    {
        return $this->hasMany(LeadMeeting::class)->orderBy('meeting_date')->orderBy('meeting_time')->orderByDesc('id');
    }
}
