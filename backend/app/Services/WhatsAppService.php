<?php

namespace App\Services;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class WhatsAppService
{
    public function provider(): string
    {
        return strtolower(trim((string) config('services.whatsapp.provider', '')));
    }

    public function isConfigured(): bool
    {
        $provider = $this->provider();
        if ($provider === 'bot' || $provider === 'local') {
            return !empty(config('services.whatsapp.bot_url'));
        }
        if ($provider === 'meta') {
            return !empty(config('services.whatsapp.token')) && !empty(config('services.whatsapp.phone_id'));
        }
        if ($provider === 'twilio') {
            return !empty(config('services.whatsapp.twilio_sid'))
                && !empty(config('services.whatsapp.twilio_token'))
                && !empty(config('services.whatsapp.twilio_from'));
        }
        if ($provider === 'ultramsg') {
            return !empty(config('services.whatsapp.ultramsg_instance'))
                && !empty(config('services.whatsapp.ultramsg_token'));
        }
        return false;
    }

    public function sanitizePhone(?string $raw): ?string
    {
        $digits = preg_replace('/\D+/', '', (string) $raw);
        if (!$digits) {
            return null;
        }
        if (strlen($digits) === 11 && str_starts_with($digits, '0')) {
            $digits = substr($digits, 1);
        }
        if (strlen($digits) === 10) {
            return '91' . $digits;
        }
        return strlen($digits) >= 11 ? $digits : null;
    }

    /**
     * Sends a plain UTF-8 text message via the configured WhatsApp provider.
     * Returns ['configured' => bool, 'sent' => bool, 'message' => string, 'provider' => string].
     */
    public function sendText(?string $phoneRaw, string $message): array
    {
        $provider = $this->provider() ?: 'none';
        if (!$this->isConfigured()) {
            return [
                'configured' => false,
                'sent' => false,
                'provider' => $provider,
                'message' => 'WhatsApp API not configured.',
            ];
        }

        $phone = $this->sanitizePhone($phoneRaw);
        if (!$phone) {
            return [
                'configured' => true,
                'sent' => false,
                'provider' => $provider,
                'message' => 'Recipient does not have a valid WhatsApp phone number.',
            ];
        }

        try {
            if ($provider === 'bot' || $provider === 'local') {
                $botUrl = rtrim((string) config('services.whatsapp.bot_url', 'http://127.0.0.1:3001'), '/');
                $send = Http::timeout(8)->post("{$botUrl}/send-invoice", [
                    'phone' => $phone,
                    'message' => $message,
                ]);
                if (!$send->successful() || !$send->json('sent')) {
                    return [
                        'configured' => true,
                        'sent' => false,
                        'provider' => 'bot',
                        'message' => $send->json('message') ?: "WhatsApp bot returned status {$send->status()}.",
                    ];
                }
                return [
                    'configured' => true,
                    'sent' => true,
                    'provider' => 'bot',
                    'message' => 'WhatsApp reminder sent automatically via local bot.',
                ];
            }

            if ($provider === 'meta') {
                $token = (string) config('services.whatsapp.token');
                $phoneId = (string) config('services.whatsapp.phone_id');
                $apiVersion = (string) config('services.whatsapp.api_version', 'v21.0');
                $send = Http::timeout(5)->withToken($token)
                    ->post("https://graph.facebook.com/{$apiVersion}/{$phoneId}/messages", [
                        'messaging_product' => 'whatsapp',
                        'to' => $phone,
                        'type' => 'text',
                        'text' => ['body' => $message],
                    ]);
                if (!$send->successful()) {
                    return [
                        'configured' => true,
                        'sent' => false,
                        'provider' => 'meta',
                        'message' => 'Meta text failed: ' . ($send->json('error.message') ?? $send->status()),
                    ];
                }
                return [
                    'configured' => true,
                    'sent' => true,
                    'provider' => 'meta',
                    'message' => 'WhatsApp reminder sent via Meta API.',
                ];
            }

            if ($provider === 'ultramsg') {
                $instance = (string) config('services.whatsapp.ultramsg_instance');
                $token = (string) config('services.whatsapp.ultramsg_token');
                $send = Http::timeout(5)->asForm()->post("https://api.ultramsg.com/{$instance}/messages/chat", [
                    'token' => $token,
                    'to' => '+' . $phone,
                    'body' => $message,
                ]);
                if (!$send->successful()) {
                    return [
                        'configured' => true,
                        'sent' => false,
                        'provider' => 'ultramsg',
                        'message' => 'UltraMsg text failed: ' . $send->body(),
                    ];
                }
                return [
                    'configured' => true,
                    'sent' => true,
                    'provider' => 'ultramsg',
                    'message' => 'WhatsApp reminder sent via UltraMsg.',
                ];
            }

            if ($provider === 'twilio') {
                return $this->sendViaTwilioTextFallback($phone, $message);
            }
        } catch (\Throwable $e) {
            $friendly = $this->friendlyErrorMessage($e, $provider);
            Log::warning('WhatsApp text send failed', [
                'provider' => $provider,
                'error' => $e->getMessage(),
            ]);
            return [
                'configured' => true,
                'sent' => false,
                'provider' => $provider,
                'message' => $friendly,
            ];
        }

        return [
            'configured' => false,
            'sent' => false,
            'provider' => $provider,
            'message' => 'Unsupported WhatsApp provider configured.',
        ];
    }

    /**
     * Sends a WhatsApp document (PDF) with a UTF-8 caption via the configured provider.
     * Returns ['configured' => bool, 'sent' => bool, 'message' => string, 'provider' => string].
     */
    public function sendDocument(
        ?string $phoneRaw,
        string $caption,
        ?string $pdfBinary,
        string $filename = 'Invoice.pdf'
    ): array {
        $provider = $this->provider() ?: 'none';
        if (!$this->isConfigured()) {
            return [
                'configured' => false,
                'sent' => false,
                'provider' => $provider,
                'message' => 'WhatsApp API not configured — downloaded PDF & opened WhatsApp Web.',
            ];
        }

        $phone = $this->sanitizePhone($phoneRaw);
        if (!$phone) {
            return [
                'configured' => true,
                'sent' => false,
                'provider' => $provider,
                'message' => 'Client does not have a valid WhatsApp phone number.',
            ];
        }

        if (empty($pdfBinary)) {
            return [
                'configured' => true,
                'sent' => false,
                'provider' => $provider,
                'message' => 'Invoice PDF payload is missing.',
            ];
        }

        try {
            if ($provider === 'bot' || $provider === 'local') {
                return $this->sendViaLocalBot($phone, $caption, $pdfBinary, $filename);
            }
            if ($provider === 'meta') {
                return $this->sendViaMeta($phone, $caption, $pdfBinary, $filename);
            }
            if ($provider === 'ultramsg') {
                return $this->sendViaUltraMsg($phone, $caption, $pdfBinary, $filename);
            }
            if ($provider === 'twilio') {
                return $this->sendViaTwilioTextFallback($phone, $caption);
            }
        } catch (\Throwable $e) {
            $friendly = $this->friendlyErrorMessage($e, $provider);
            Log::warning('WhatsApp send failed', [
                'provider' => $provider,
                'error' => $e->getMessage(),
            ]);
            return [
                'configured' => true,
                'sent' => false,
                'provider' => $provider,
                'message' => $friendly,
            ];
        }

        return [
            'configured' => false,
            'sent' => false,
            'provider' => $provider,
            'message' => 'Unsupported WhatsApp provider configured.',
        ];
    }

    private function friendlyErrorMessage(\Throwable $e, string $provider): string
    {
        $raw = strtolower($e->getMessage());
        $isConnectionRefused = $e instanceof ConnectionException
            || str_contains($raw, 'curl error 7')
            || str_contains($raw, 'failed to connect')
            || str_contains($raw, 'connection refused')
            || str_contains($raw, 'timed out')
            || str_contains($raw, 'could not resolve host');

        if ($isConnectionRefused && ($provider === 'bot' || $provider === 'local')) {
            return 'WhatsApp bot server is offline. Please start whatsapp-bot on port 3001 and try again.';
        }

        if ($isConnectionRefused) {
            return 'Unable to reach the WhatsApp server. Please check your connection and try again.';
        }

        return 'WhatsApp delivery failed. Please check the WhatsApp configuration and try again.';
    }

    private function sendViaLocalBot(string $phone, string $caption, string $pdfBinary, string $filename): array
    {
        $botUrl = rtrim((string) config('services.whatsapp.bot_url', 'http://127.0.0.1:3001'), '/');
        $send = Http::timeout(8)->post("{$botUrl}/send-invoice", [
            'phone' => $phone,
            'message' => $caption,
            'pdf_base64' => base64_encode($pdfBinary),
            'filename' => $filename,
        ]);

        if (!$send->successful() || !$send->json('sent')) {
            return [
                'configured' => true,
                'sent' => false,
                'provider' => 'bot',
                'message' => $send->json('message') ?: "WhatsApp bot returned status {$send->status()}.",
            ];
        }

        return [
            'configured' => true,
            'sent' => true,
            'provider' => 'bot',
            'message' => 'Invoice PDF sent automatically via local WhatsApp bot.',
        ];
    }

    private function sendViaMeta(string $phone, string $caption, string $pdfBinary, string $filename): array
    {
        $token = (string) config('services.whatsapp.token');
        $phoneId = (string) config('services.whatsapp.phone_id');
        $apiVersion = (string) config('services.whatsapp.api_version', 'v21.0');

        $upload = Http::timeout(5)->withToken($token)
            ->attach('file', $pdfBinary, $filename, ['Content-Type' => 'application/pdf'])
            ->post("https://graph.facebook.com/{$apiVersion}/{$phoneId}/media", [
                'messaging_product' => 'whatsapp',
                'type' => 'application/pdf',
            ]);

        if (!$upload->successful() || empty($upload->json('id'))) {
            return [
                'configured' => true,
                'sent' => false,
                'provider' => 'meta',
                'message' => 'Meta media upload failed: ' . ($upload->json('error.message') ?? $upload->status()),
            ];
        }

        $mediaId = $upload->json('id');
        $send = Http::timeout(5)->withToken($token)
            ->post("https://graph.facebook.com/{$apiVersion}/{$phoneId}/messages", [
                'messaging_product' => 'whatsapp',
                'to' => $phone,
                'type' => 'document',
                'document' => [
                    'id' => $mediaId,
                    'caption' => $caption,
                    'filename' => $filename,
                ],
            ]);

        if (!$send->successful()) {
            return [
                'configured' => true,
                'sent' => false,
                'provider' => 'meta',
                'message' => 'Meta message failed: ' . ($send->json('error.message') ?? $send->status()),
            ];
        }

        return [
            'configured' => true,
            'sent' => true,
            'provider' => 'meta',
            'message' => 'Invoice PDF sent automatically via WhatsApp.',
        ];
    }

    private function sendViaUltraMsg(string $phone, string $caption, string $pdfBinary, string $filename): array
    {
        $instance = (string) config('services.whatsapp.ultramsg_instance');
        $token = (string) config('services.whatsapp.ultramsg_token');
        $base64 = base64_encode($pdfBinary);

        $send = Http::timeout(5)->asForm()->post("https://api.ultramsg.com/{$instance}/messages/document", [
            'token' => $token,
            'to' => '+' . $phone,
            'filename' => $filename,
            'document' => "data:application/pdf;base64,{$base64}",
            'caption' => $caption,
        ]);

        if (!$send->successful()) {
            return [
                'configured' => true,
                'sent' => false,
                'provider' => 'ultramsg',
                'message' => 'UltraMsg delivery failed: ' . $send->body(),
            ];
        }

        return [
            'configured' => true,
            'sent' => true,
            'provider' => 'ultramsg',
            'message' => 'Invoice PDF sent automatically via WhatsApp.',
        ];
    }

    private function sendViaTwilioTextFallback(string $phone, string $caption): array
    {
        $sid = (string) config('services.whatsapp.twilio_sid');
        $token = (string) config('services.whatsapp.twilio_token');
        $from = (string) config('services.whatsapp.twilio_from');

        // Twilio requires a publicly reachable MediaUrl for PDF attachments; sends caption cleanly.
        $send = Http::timeout(5)->withBasicAuth($sid, $token)
            ->asForm()
            ->post("https://api.twilio.com/2010-04-01/Accounts/{$sid}/Messages.json", [
                'From' => str_starts_with($from, 'whatsapp:') ? $from : "whatsapp:{$from}",
                'To' => "whatsapp:+{$phone}",
                'Body' => $caption,
            ]);

        if (!$send->successful()) {
            return [
                'configured' => true,
                'sent' => false,
                'provider' => 'twilio',
                'message' => 'Twilio delivery failed: ' . ($send->json('message') ?? $send->status()),
            ];
        }

        return [
            'configured' => true,
            'sent' => true,
            'provider' => 'twilio',
            'message' => 'Invoice summary sent via Twilio WhatsApp.',
        ];
    }
}
