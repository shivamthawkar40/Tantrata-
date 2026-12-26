<?php

use App\Models\ActivityLog;
use App\Models\NotificationLog;
use App\Models\ProjectServiceHistory;
use App\Models\ProjectServiceItem;
use App\Models\User;
use App\Services\ReminderService;
use Carbon\Carbon;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Artisan::command('reminders:sync', function (ReminderService $reminderService) {
    $result = $reminderService->syncFromBillings();
    $this->info('Reminders synced: ' . json_encode($result));
})->purpose('Generate and dispatch automatic reminders from active billings and renewals');

Schedule::command('reminders:sync')
    ->dailyAt('09:00')
    ->timezone('Asia/Kolkata')
    ->withoutOverlapping();

Artisan::command('services:payment-reminders', function () {
    $today = Carbon::today('Asia/Kolkata');
    $sentCount = 0;

    $admins = User::whereIn('role', ['admin', 'super_admin'])
        ->where(function ($q) {
            $q->where('is_active', true)->orWhereNull('is_active');
        })
        ->get();

    if ($admins->isEmpty()) {
        $admins = User::limit(1)->get();
    }

    $services = ProjectServiceItem::with(['project.client', 'payments', 'histories'])
        ->where('service_status', 'active')
        ->whereIn('payment_type', ['post_payment', 'hybrid'])
        ->whereNotNull('renewal_date')
        ->get();

    foreach ($services as $service) {
        $summary = $service->payment_summary;
        $outstanding = (float) ($summary['outstanding_amount'] ?? 0);
        if ($outstanding <= 0) {
            continue;
        }

        $renewalDate = Carbon::parse($service->renewal_date, 'Asia/Kolkata')->startOfDay();
        $daysLeft = (int) $today->diffInDays($renewalDate, false);
        $targetDays = $service->billing_frequency === 'yearly' ? [10, 5, 2] : [5, 2];

        if (!in_array($daysLeft, $targetDays, true)) {
            continue;
        }

        $renewalStr = $renewalDate->format('Y-m-d');
        $renewalDisplay = $renewalDate->format('d/m/Y');
        $alreadySent = $service->histories->contains(function ($h) use ($daysLeft, $renewalStr) {
            return $h->event_type === 'payment_reminder_sent'
                && ($h->metadata['days_left'] ?? null) === $daysLeft
                && ($h->metadata['renewal_date'] ?? null) === $renewalStr;
        });
        if ($alreadySent) {
            continue;
        }

        $projectName = $service->project?->project_name ?: ('Project #' . $service->project_id);
        $clientName = $service->project?->client?->name ?: 'Client';
        $typeLabel = $service->payment_type === 'hybrid' ? 'Hybrid (50/50)' : 'Post-Payment';
        $amountFormatted = number_format($outstanding, 2);
        $isUrgent = $daysLeft <= 2;
        $bannerBg = $isUrgent ? '#DC2626' : '#333338';
        $bannerText = $isUrgent
            ? "URGENT: PAYMENT DUE IN {$daysLeft} DAYS"
            : "REMINDER: PAYMENT DUE IN {$daysLeft} DAYS";

        $subject = ($isUrgent ? '[URGENT] ' : '[Reminder] ') . "Payment Due ({$daysLeft}d left): {$service->service_name} - ₹{$amountFormatted}";
        $html = "
        <div style='font-family: Inter, Arial, sans-serif; max-width: 560px; margin: 0 auto; border: 1px solid #E5E7EB; border-radius: 12px; overflow: hidden; background: #FFFFFF;'>
          <div style='background: #1A1A1D; color: #FFFFFF; padding: 14px 20px; border-bottom: 3px solid {$bannerBg}; font-weight: 700; font-size: 14px;'>
            {$bannerText}
          </div>
          <div style='padding: 20px; color: #1A1A1D; font-size: 14px; line-height: 1.6;'>
            <table style='width: 100%; border-collapse: collapse; font-size: 13px;'>
              <tr><td style='padding: 6px 0; color: #6B7280;'>Project</td><td style='padding: 6px 0; font-weight: 600;'>{$projectName}</td></tr>
              <tr><td style='padding: 6px 0; color: #6B7280;'>Client</td><td style='padding: 6px 0; font-weight: 600;'>{$clientName}</td></tr>
              <tr><td style='padding: 6px 0; color: #6B7280;'>Service</td><td style='padding: 6px 0; font-weight: 600;'>{$service->service_name}</td></tr>
              <tr><td style='padding: 6px 0; color: #6B7280;'>Plan</td><td style='padding: 6px 0;'>" . ucfirst($service->billing_frequency) . " ({$typeLabel})</td></tr>
              <tr><td style='padding: 6px 0; color: #6B7280;'>Due / Renewal Date</td><td style='padding: 6px 0; font-weight: 600;'>{$renewalDisplay} ({$daysLeft} days left)</td></tr>
              <tr><td style='padding: 8px 0; color: #6B7280;'>Outstanding Amount</td><td style='padding: 8px 0; font-weight: 700; font-size: 16px; color: {$bannerBg};'>₹{$amountFormatted}</td></tr>
            </table>
          </div>
        </div>";

        foreach ($admins as $admin) {
            NotificationLog::create([
                'reminder_id' => null,
                'client_id' => $service->project?->client_id,
                'user_id' => $admin->id,
                'notification_type' => 'in_app',
                'recipient' => $admin->email,
                'notification_stage' => "{$daysLeft}_days_before",
                'scheduled_at' => now(),
                'sent_at' => now(),
                'delivery_status' => 'sent',
            ]);

            if ($admin->email && ($admin->email_notifications_enabled ?? true)) {
                $defaultMailer = config('mail.default', 'log');
                try {
                    Mail::html($html, fn ($msg) => $msg->to($admin->email)->subject($subject));
                    $isLocalLog = $defaultMailer === 'log' || $defaultMailer === 'array';
                    NotificationLog::create([
                        'reminder_id' => null,
                        'client_id' => $service->project?->client_id,
                        'user_id' => $admin->id,
                        'notification_type' => 'email',
                        'recipient' => $admin->email,
                        'notification_stage' => "{$daysLeft}_days_before",
                        'scheduled_at' => now(),
                        'sent_at' => now(),
                        'delivery_status' => $isLocalLog ? 'logged' : 'sent',
                    ]);
                } catch (\Throwable $e) {
                    NotificationLog::create([
                        'reminder_id' => null,
                        'client_id' => $service->project?->client_id,
                        'user_id' => $admin->id,
                        'notification_type' => 'email',
                        'recipient' => $admin->email,
                        'notification_stage' => "{$daysLeft}_days_before",
                        'scheduled_at' => now(),
                        'delivery_status' => 'failed',
                        'error_message' => $e->getMessage(),
                    ]);
                }
            }
        }

        ProjectServiceHistory::create([
            'project_service_id' => $service->id,
            'event_type' => 'payment_reminder_sent',
            'title' => "Payment reminder sent ({$daysLeft} days before {$renewalDisplay}, ₹{$amountFormatted} due)",
            'metadata' => ['days_left' => $daysLeft, 'renewal_date' => $renewalStr, 'outstanding_amount' => $outstanding],
        ]);

        ActivityLog::create([
            'module' => 'notifications',
            'action_type' => 'Renewal Alert Sent',
            'actor' => 'System',
            'description' => "Sent Web & Email payment reminder for {$projectName} - {$service->service_name} (Due: {$renewalDisplay}, ₹{$amountFormatted})",
        ]);

        $sentCount++;
    }

    $this->info("Service payment reminders processed. Sent: {$sentCount}");
})->purpose('Send Web and Email payment reminders for post_payment and hybrid services');

Schedule::command('services:payment-reminders')
    ->dailyAt('09:00')
    ->timezone('Asia/Kolkata')
    ->withoutOverlapping();
