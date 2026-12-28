<?php

namespace App\Mail;

use App\Models\Billing;
use App\Models\Project;
use App\Models\ProjectServiceItem;
use App\Models\Reminder;
use App\Models\Service;
use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

class ClientReminderNotificationMail extends Mailable
{
    use Queueable, SerializesModels;

    public string $serviceName = '-';
    public string $projectName = '-';

    public function __construct(
        public readonly Reminder $reminder,
    ) {
        $this->reminder->loadMissing(['related']);
        $related = $this->reminder->related;

        if ($related instanceof Project) {
            $related->loadMissing('service');
            $this->projectName = $related->project_name ?: ('Project #' . $related->id);
            $this->serviceName = $related->service?->name ?: '-';
        } elseif ($related instanceof ProjectServiceItem) {
            $related->loadMissing('project');
            $this->serviceName = $related->service_name ?: '-';
            $this->projectName = $related->project?->project_name ?: ($this->reminder->title ?: '-');
        } elseif ($related instanceof Billing) {
            $related->loadMissing('service');
            $this->serviceName = $related->service?->name ?: '-';
            $this->projectName = $related->domain_or_project ?: ($this->reminder->title ?: '-');
        } elseif ($related instanceof Service) {
            $this->serviceName = $related->name ?: '-';
            $this->projectName = $this->reminder->title ?: '-';
        } else {
            $this->projectName = $this->reminder->title ?: '-';
            $this->serviceName = $this->reminder->category ?: '-';
        }
    }

    public function envelope(): Envelope
    {
        $dueDisplay = $this->reminder->due_date?->format('d/m/Y') ?? '-';
        return new Envelope(
            subject: "Reminder: {$this->projectName} (Due: {$dueDisplay}) — Tantrata Solution",
        );
    }

    public function content(): Content
    {
        return new Content(
            view: 'emails.client-reminder',
        );
    }
}
