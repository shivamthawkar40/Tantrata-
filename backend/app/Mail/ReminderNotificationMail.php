<?php

namespace App\Mail;

use App\Models\Reminder;
use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

class ReminderNotificationMail extends Mailable
{
    use Queueable, SerializesModels;

    public function __construct(
        public readonly Reminder $reminder,
        public readonly string $stage = 'manual',
    ) {
    }

    public function envelope(): Envelope
    {
        $dueDisplay = $this->reminder->due_date?->format('d/m/Y') ?? '-';
        return new Envelope(
            subject: "[Tantrata Alert] {$this->reminder->title} (Due: {$dueDisplay})",
        );
    }

    public function content(): Content
    {
        return new Content(
            view: 'emails.reminder',
        );
    }
}
