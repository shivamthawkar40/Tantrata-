<?php

namespace App\Services;

use App\Mail\ReminderNotificationMail;
use App\Models\ActivityLog;
use App\Models\Billing;
use App\Models\NotificationLog;
use App\Models\Project;
use App\Models\Reminder;
use App\Models\ReminderSetting;
use App\Models\Service;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Mail;

class ReminderService
{
    public function ensureDefaultSettings(): void
    {
        $defaults = [
            ['billing_type' => 'monthly', 'reminder_days' => 5, 'stages' => [5, 1, 0]],
            ['billing_type' => 'yearly', 'reminder_days' => 10, 'stages' => [10, 5, 1, 0]],
            ['billing_type' => 'biennial', 'reminder_days' => 10, 'stages' => [10, 5, 1, 0]],
            ['billing_type' => 'custom', 'reminder_days' => 5, 'stages' => [5, 1, 0]],
        ];

        foreach ($defaults as $row) {
            ReminderSetting::firstOrCreate(
                ['billing_type' => $row['billing_type']],
                [
                    'reminder_days' => $row['reminder_days'],
                    'stages' => $row['stages'],
                    'notification_enabled' => true,
                    'in_app_enabled' => true,
                    'email_enabled' => true,
                    'repeat_enabled' => true,
                ]
            );
        }
    }

    public function resolveRelatedType(?string $module): ?string
    {
        return match ($module) {
            'billings', 'Billing', Billing::class => Billing::class,
            'services', 'Service', Service::class => Service::class,
            'projects', 'Project', Project::class => Project::class,
            default => null,
        };
    }

    public function list(array $filters = []): Collection
    {
        $query = Reminder::with(['client', 'related'])->orderBy('due_date');

        if (!empty($filters['status'])) {
            $query->where('status', $filters['status']);
        }

        if (!empty($filters['priority'])) {
            $query->where('priority', $filters['priority']);
        }

        if (!empty($filters['category'])) {
            $query->where('category', $filters['category']);
        }

        if (!empty($filters['client_id'])) {
            $query->where('client_id', (int) $filters['client_id']);
        }

        if (!empty($filters['scope'])) {
            $today = Carbon::today('Asia/Kolkata')->toDateString();
            if ($filters['scope'] === 'today') {
                $query->where('status', 'active')
                    ->where(function ($q) use ($today) {
                        $q->whereDate('reminder_date', $today)->orWhereDate('due_date', $today);
                    });
            } elseif ($filters['scope'] === 'upcoming') {
                $query->where('status', 'active')->whereDate('due_date', '>', $today);
            } elseif ($filters['scope'] === 'overdue') {
                $query->where('status', 'active')->whereDate('due_date', '<', $today);
            }
        }

        if (!empty($filters['search'])) {
            $s = $filters['search'];
            $query->where(function ($q) use ($s) {
                $q->where('title', 'like', "%{$s}%")
                    ->orWhere('category', 'like', "%{$s}%")
                    ->orWhereHas('client', fn ($cq) => $cq->where('name', 'like', "%{$s}%"));
            });
        }

        return $query->get();
    }

    public function dashboard(): array
    {
        $today = Carbon::today('Asia/Kolkata')->toDateString();

        $totalActive = Reminder::where('status', 'active')->count();
        $dueToday = Reminder::where('status', 'active')
            ->where(function ($q) use ($today) {
                $q->whereDate('reminder_date', $today)->orWhereDate('due_date', $today);
            })->count();
        $upcoming = Reminder::where('status', 'active')->whereDate('due_date', '>', $today)->count();
        $overdue = Reminder::where('status', 'active')->whereDate('due_date', '<', $today)->count();
        $completed = Reminder::where('status', 'completed')->count();

        return [
            'summary' => [
                'total_active' => $totalActive,
                'due_today' => $dueToday,
                'upcoming' => $upcoming,
                'overdue' => $overdue,
                'completed' => $completed,
            ],
            'today_notifications' => $this->list(['scope' => 'today']),
            'upcoming_reminders' => $this->list(['scope' => 'upcoming']),
            'overdue_reminders' => $this->list(['scope' => 'overdue']),
        ];
    }

    public function create(array $data): Reminder
    {
        $data['related_type'] = $this->resolveRelatedType($data['related_type'] ?? null);
        if (!$data['related_type']) {
            $data['related_id'] = null;
        }
        $data['created_by'] = Auth::id();
        $data['notification_type'] = $data['notification_type'] ?? 'both';

        $reminder = Reminder::create($data);
        $this->dispatchLog($reminder, 'manual');

        return $reminder->load(['client', 'related']);
    }

    public function update(Reminder $reminder, array $data): Reminder
    {
        if (array_key_exists('related_type', $data)) {
            $data['related_type'] = $this->resolveRelatedType($data['related_type']);
            if (!$data['related_type']) {
                $data['related_id'] = null;
            }
        }

        $reminder->update($data);

        return $reminder->load(['client', 'related']);
    }

    public function complete(Reminder $reminder): Reminder
    {
        $reminder->update([
            'status' => 'completed',
            'completed_at' => now(),
        ]);

        return $reminder->load(['client', 'related']);
    }

    public function snooze(Reminder $reminder, string $untilDate): Reminder
    {
        $reminder->update([
            'snoozed_until' => $untilDate,
            'reminder_date' => $untilDate,
        ]);

        return $reminder->load(['client', 'related']);
    }

    public function reschedule(Reminder $reminder, string $reminderDate, ?string $dueDate = null): Reminder
    {
        $payload = ['reminder_date' => $reminderDate, 'snoozed_until' => null];
        if ($dueDate) {
            $payload['due_date'] = $dueDate;
        }
        $reminder->update($payload);

        return $reminder->load(['client', 'related']);
    }

    public function cancel(Reminder $reminder): Reminder
    {
        $reminder->update(['status' => 'cancelled']);

        return $reminder->load(['client', 'related']);
    }

    public function syncFromBillings(): array
    {
        $this->ensureDefaultSettings();
        $today = Carbon::today('Asia/Kolkata');
        $created = 0;
        $updated = 0;
        $completed = 0;
        $logsCreated = 0;

        $settings = ReminderSetting::all()->keyBy('billing_type');
        $billings = Billing::with(['client', 'service'])->get();

        foreach ($billings as $billing) {
            if ($billing->status === 'paid') {
                $affected = Reminder::where('related_type', Billing::class)
                    ->where('related_id', $billing->id)
                    ->where('status', 'active')
                    ->update(['status' => 'completed', 'completed_at' => now()]);
                $completed += $affected;
                continue;
            }

            if ($billing->service && $billing->service->is_active === false) {
                Reminder::where('related_type', Billing::class)
                    ->where('related_id', $billing->id)
                    ->where('status', 'active')
                    ->update(['status' => 'cancelled']);
                continue;
            }

            $dueDateRaw = $billing->renewal_date ?? $billing->billing_date;
            if (!$dueDateRaw) {
                continue;
            }

            $dueDate = Carbon::parse($dueDateRaw, 'Asia/Kolkata')->startOfDay();
            $cycle = $billing->service?->billing_cycle ?? 'yearly';
            $settingKey = in_array($cycle, ['monthly', 'yearly', 'biennial'], true) ? $cycle : 'custom';
            $setting = $settings->get($settingKey);

            if ($setting && !$setting->notification_enabled) {
                continue;
            }

            $daysBefore = $setting?->reminder_days ?? ($settingKey === 'monthly' ? 5 : 10);
            $reminderDate = $dueDate->copy()->subDays($daysBefore);

            $existing = Reminder::where('related_type', Billing::class)
                ->where('related_id', $billing->id)
                ->where('is_auto_generated', true)
                ->first();

            if ($existing) {
                if ($existing->status === 'active' && $existing->due_date->toDateString() !== $dueDate->toDateString()) {
                    $existing->update([
                        'due_date' => $dueDate->toDateString(),
                        'reminder_date' => $reminderDate->toDateString(),
                    ]);
                    $updated++;
                }
                $reminder = $existing;
            } else {
                $title = ($billing->service?->name ?? 'Service') . ' Renewal' . ($billing->domain_or_project ? " ({$billing->domain_or_project})" : '');
                $category = $cycle === 'monthly' ? 'Monthly Payment' : 'Yearly Payment';
                $reminder = Reminder::create([
                    'client_id' => $billing->client_id,
                    'related_type' => Billing::class,
                    'related_id' => $billing->id,
                    'title' => $title,
                    'description' => "Auto-generated {$cycle} reminder for ₹" . number_format((float) $billing->amount, 2),
                    'category' => $category,
                    'due_date' => $dueDate->toDateString(),
                    'reminder_date' => $reminderDate->toDateString(),
                    'priority' => $dueDate->isPast() ? 'high' : 'medium',
                    'notification_type' => 'both',
                    'repeat_frequency' => $cycle === 'monthly' ? 'monthly' : ($cycle === 'yearly' ? 'yearly' : 'one_time'),
                    'status' => 'active',
                    'is_auto_generated' => true,
                    'created_by' => Auth::id(),
                ]);
                $created++;
            }

            if ($reminder->status !== 'active') {
                continue;
            }

            $stages = $setting?->stages ?? ($settingKey === 'monthly' ? [5, 1, 0] : [10, 5, 1, 0]);
            $daysRemaining = $today->diffInDays($dueDate, false);

            foreach ($stages as $stageDays) {
                if ($daysRemaining <= (int) $stageDays) {
                    $stageName = (int) $stageDays === 0 ? 'due_date' : "{$stageDays}_days_before";
                    if ($this->dispatchLog($reminder, $stageName, $setting)) {
                        $logsCreated++;
                    }
                }
            }
        }

        return compact('created', 'updated', 'completed', 'logsCreated');
    }

    /**
     * Resolve target admin recipients: currently authenticated user if present,
     * otherwise all active admin/super_admin users.
     *
     * @return \Illuminate\Support\Collection<int, User>
     */
    private function resolveAdminRecipients()
    {
        $current = Auth::user();
        if ($current instanceof User) {
            return collect([$current]);
        }

        $admins = User::whereIn('role', ['admin', 'super_admin'])
            ->where(function ($q) {
                $q->where('is_active', true)->orWhereNull('is_active');
            })
            ->get();

        if ($admins->isNotEmpty()) {
            return $admins;
        }

        return User::limit(1)->get();
    }

    public function dispatchLog(Reminder $reminder, string $stage, ?ReminderSetting $setting = null): bool
    {
        $createdAny = false;
        $type = $reminder->notification_type ?: 'both';
        $reminder->loadMissing('client');
        $recipients = $this->resolveAdminRecipients();

        $sendInApp = in_array($type, ['in_app', 'both'], true) && ($setting?->in_app_enabled ?? true);
        $sendEmail = in_array($type, ['email', 'both'], true) && ($setting?->email_enabled ?? true);

        $dispatchedChannels = [];

        foreach ($recipients as $admin) {
            // 1. Web App (In-App Notification Log)
            if ($sendInApp) {
                $log = NotificationLog::firstOrCreate(
                    [
                        'reminder_id' => $reminder->id,
                        'notification_type' => 'in_app',
                        'notification_stage' => $stage,
                        'user_id' => $admin->id,
                    ],
                    [
                        'client_id' => $reminder->client_id,
                        'recipient' => $admin->email,
                        'scheduled_at' => now(),
                        'sent_at' => now(),
                        'delivery_status' => 'sent',
                    ]
                );
                if ($log->wasRecentlyCreated) {
                    $createdAny = true;
                    $dispatchedChannels[] = 'Web App';
                }
            }

            // 2. Email
            if ($sendEmail && $admin->email && ($admin->email_notifications_enabled ?? true)) {
                $emailLog = NotificationLog::firstOrCreate(
                    [
                        'reminder_id' => $reminder->id,
                        'notification_type' => 'email',
                        'notification_stage' => $stage,
                        'user_id' => $admin->id,
                    ],
                    [
                        'client_id' => $reminder->client_id,
                        'recipient' => $admin->email,
                        'scheduled_at' => now(),
                        'delivery_status' => 'pending',
                    ]
                );

                if ($emailLog->wasRecentlyCreated) {
                    $defaultMailer = config('mail.default', 'log');
                    try {
                        Mail::to($admin->email)->send(new ReminderNotificationMail($reminder, $stage));
                        $isLocalLog = $defaultMailer === 'log' || $defaultMailer === 'array';
                        $emailLog->update([
                            'sent_at' => now(),
                            'delivery_status' => $isLocalLog ? 'logged' : 'sent',
                            'error_message' => $isLocalLog ? "Logged locally (MAIL_MAILER={$defaultMailer}). Configure SMTP in .env for real email delivery." : null,
                        ]);
                        $createdAny = true;
                        $dispatchedChannels[] = "Email ({$admin->email}" . ($isLocalLog ? ', logged' : '') . ')';
                    } catch (\Throwable $e) {
                        $rawErr = $e->getMessage();
                        $friendlyErr = str_contains($rawErr, '535') || str_contains($rawErr, 'BadCredentials') || str_contains($rawErr, 'Username and Password not accepted')
                            ? 'Gmail rejected MAIL_PASSWORD. Use a 16-character Google App Password in backend/.env.'
                            : $rawErr;
                        $emailLog->update(['delivery_status' => 'failed', 'error_message' => $friendlyErr]);
                    }
                }
            }
        }

        if ($createdAny && !empty($dispatchedChannels)) {
            $channelList = implode(', ', array_unique($dispatchedChannels));
            ActivityLog::create([
                'module' => 'notifications',
                'action_type' => 'Reminder Sent',
                'actor' => Auth::user()?->name ?? 'System',
                'description' => "Sent reminder \"{$reminder->title}\" ({$stage}) via {$channelList}",
                'meta' => [
                    'reminder_id' => $reminder->id,
                    'stage' => $stage,
                    'channels' => array_values(array_unique($dispatchedChannels)),
                ],
            ]);
        }

        return $createdAny;
    }
}
