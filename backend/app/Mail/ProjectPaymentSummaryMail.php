<?php

namespace App\Mail;

use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Attachment;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

class ProjectPaymentSummaryMail extends Mailable
{
    use Queueable, SerializesModels;

    public function __construct(
        public readonly array $payload,
        public readonly ?string $pdfBinary = null,
        public readonly string $pdfFilename = 'Invoice.pdf',
    ) {
    }

    public function envelope(): Envelope
    {
        $project = $this->payload['project_name'] ?? 'Project';
        if (!empty($this->payload['is_paid_invoice'])) {
            $prefix = 'Paid Invoice';
        } elseif (!empty($this->payload['is_due_invoice'])) {
            $prefix = 'Due Invoice';
        } elseif (!empty($this->payload['is_single_entry'])) {
            $prefix = 'Payment Update';
        } else {
            $prefix = 'Invoice & Payment Summary';
        }

        return new Envelope(
            subject: "{$prefix} — {$project} | Tantrata",
        );
    }

    public function content(): Content
    {
        return new Content(
            view: 'emails.project-payment-summary',
            with: $this->payload,
        );
    }

    public function attachments(): array
    {
        if (empty($this->pdfBinary)) {
            return [];
        }

        return [
            Attachment::fromData(fn () => $this->pdfBinary, $this->pdfFilename)
                ->withMime('application/pdf'),
        ];
    }
}
