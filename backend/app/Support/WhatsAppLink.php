<?php

namespace App\Support;

class WhatsAppLink
{
    public const BRAND_NAME = 'Tantrata Solution';
    public const DIVIDER = '━━━━━━━━━━━━━━━━━━';
    public const SMILE_EMOJI = '😊';

    /**
     * Strips spaces, dashes, '+' signs, and any non-digit characters.
     * Automatically prepends '91' for 10-digit Indian mobile numbers.
     */
    public static function sanitizePhone(?string $raw): ?string
    {
        if ($raw === null || trim($raw) === '') {
            return null;
        }

        $digits = preg_replace('/\D+/', '', str_replace([' ', '-', '+', '(', ')'], '', $raw)) ?? '';
        if ($digits === '') {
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
     * Wraps message body lines with the branded Tantrata Solution header & footer.
     *
     * @param array<int, string> $bodyLines
     */
    public static function formatMessage(array $bodyLines): string
    {
        $lines = array_merge(
            ['*' . self::BRAND_NAME . '*', self::DIVIDER, ''],
            $bodyLines,
            ['', 'Regards,', '*' . self::BRAND_NAME . '* ' . self::SMILE_EMOJI]
        );

        return implode("\n", $lines);
    }

    /**
     * Builds a properly encoded https://wa.me/<phone>?text=<encoded> URL using urlencode().
     * Preserves WhatsApp formatting (*...*), line breaks, emojis, and the ₹ symbol.
     */
    public static function buildUrl(?string $phoneRaw, string $message): ?string
    {
        $waNumber = self::sanitizePhone($phoneRaw);
        if ($waNumber === null) {
            return null;
        }

        return 'https://wa.me/' . $waNumber . '?text=' . urlencode($message);
    }

    /**
     * Convenience helper that wraps body lines with branding and returns the wa.me URL.
     *
     * @param array<int, string> $bodyLines
     */
    public static function buildBrandedUrl(?string $phoneRaw, array $bodyLines): ?string
    {
        return self::buildUrl($phoneRaw, self::formatMessage($bodyLines));
    }
}
