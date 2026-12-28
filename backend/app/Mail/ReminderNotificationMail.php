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

class ReminderNotificationMail extends Mailable
{
    use Queueable, SerializesModels;

    public string $serviceName = '-';
    public string $projectName = '-';
    public string $projectUrl = '';

    public function __construct(
        public readonly Reminder $reminder,
        public readonly string $stage = 'manual',
    ) {
        $this->reminder->loadMissing(['client', 'related']);
        $related = $this->reminder->related;
        $frontendUrl = rtrim((string) env('FRONTEND_URL', 'http://localhost:4200'), '/');

        $projectId = null;
        if ($related instanceof Project) {
            $related->loadMissing('service');
            $this->projectName = $related->project_name ?: ('Project #' . $related->id);
            $this->serviceName = $related->service?->name ?: '-';
            $projectId = $related->id;
        } elseif ($related instanceof ProjectServiceItem) {
            $related->loadMissing('project');
            $this->serviceName = $related->service_name ?: '-';
            $this->projectName = $related->project?->project_name ?: ($this->reminder->title ?: '-');
            $projectId = $related->project_id;
        } elseif ($related instanceof Billing) {
            $related->loadMissing('service');
            $this->serviceName = $related->service?->name ?: '-';
            $this->projectName = $related->domain_or_project ?: ($this->reminder->title ?: '-');
            $projectId = $related->project_id;
        } elseif ($related instanceof Service) {
            $this->serviceName = $related->name ?: '-';
            $this->projectName = $this->reminder->title ?: '-';
        } else {
            $this->projectName = $this->reminder->title ?: '-';
            $this->serviceName = $this->reminder->category ?: '-';
        }

        if ($this->reminder->client_id) {
            $this->projectUrl = "{$frontendUrl}/clients?clientId={$this->reminder->client_id}&tab=projects"
                . ($projectId ? "&projectId={$projectId}" : '');
        } else {
            $this->projectUrl = "{$frontendUrl}/projects";
        }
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
