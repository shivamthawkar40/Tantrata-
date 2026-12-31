<?php

namespace App\Mail;

use App\Models\Lead;
use App\Models\LeadMeeting;
use App\Models\User;
use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

class LeadMeetingReminderMail extends Mailable
{
    use Queueable, SerializesModels;

    public string $leadsUrl = '';
    public string $formattedDate = '-';
    public string $formattedTime = '-';
    public string $costingDisplay = '-';
    public string $serviceDisplay = '-';

    public function __construct(
        public readonly LeadMeeting $meeting,
        public readonly Lead $lead,
        public readonly ?User $staff = null,
    ) {
        $frontendUrl = rtrim((string) env('FRONTEND_URL', 'http://localhost:4200'), '/');
        $this->leadsUrl = "{$frontendUrl}/leads";
        $this->formattedDate = $meeting->meeting_date?->format('d/m/Y') ?? '-';
        $this->formattedTime = self::formatTime12h($meeting->meeting_time);

        $costing = $lead->costing_amount ?? $lead->estimated_value;
        $this->costingDisplay = $costing !== null && $costing !== ''
            ? '₹' . number_format((float) $costing, 2)
            : '-';

        $this->serviceDisplay = $lead->service_interest ?: ($lead->service?->name ?: '-');
    }

    public static function formatTime12h(?string $time): string
    {
        $raw = trim((string) $time);
        if ($raw === '') {
            return '-';
        }
        $ts = strtotime($raw);
        return $ts !== false ? date('h:i A', $ts) : $raw;
    }

    public function envelope(): Envelope
    {
        return new Envelope(
            subject: "[Tantrata Meeting] {$this->meeting->title} — {$this->lead->name} ({$this->formattedDate} {$this->formattedTime})",
        );
    }

    public function content(): Content
    {
        return new Content(
            view: 'emails.lead-meeting-reminder',
        );
    }
}
