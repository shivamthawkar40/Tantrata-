<?php

namespace App\Support;

use Closure;
use Illuminate\Support\Facades\Validator;

class EmailValidator
{
    public const STRICT_REGEX = '/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/';

    public const DEFAULT_FORMAT_ERROR = 'Please enter a valid email address (e.g., name@gmail.com).';

    private const CORE_PROVIDERS = [
        'gmail.com',
        'googlemail.com',
        'yahoo.com',
        'outlook.com',
        'hotmail.com',
        'icloud.com',
        'proton.me',
    ];

    private const TRUSTED_DOMAINS = [
        'gmail.com',
        'googlemail.com',
        'yahoo.com',
        'yahoo.in',
        'yahoo.co.in',
        'ymail.com',
        'outlook.com',
        'hotmail.com',
        'live.com',
        'msn.com',
        'icloud.com',
        'me.com',
        'proton.me',
        'protonmail.com',
        'rediffmail.com',
        'zoho.com',
        'mail.com',
        'email.com',
        'aol.com',
    ];

    public static function normalize(?string $email): ?string
    {
        $clean = strtolower(trim((string) $email));
        return $clean === '' ? null : $clean;
    }

    public static function validate(?string $email, bool $required = false): ?string
    {
        $normalized = self::normalize($email);
        if ($normalized === null) {
            return $required ? 'Email address is required.' : null;
        }

        if (!preg_match(self::STRICT_REGEX, $normalized)) {
            return self::DEFAULT_FORMAT_ERROR;
        }

        $parts = explode('@', $normalized);
        if (count($parts) !== 2) {
            return self::DEFAULT_FORMAT_ERROR;
        }
        [$local, $domain] = $parts;

        // Reject consecutive, leading, or trailing dots
        if (
            str_contains($local, '..') ||
            str_contains($domain, '..') ||
            str_starts_with($local, '.') ||
            str_ends_with($local, '.') ||
            str_starts_with($domain, '.') ||
            str_ends_with($domain, '.') ||
            str_starts_with($domain, '-') ||
            str_ends_with($domain, '-')
        ) {
            return self::DEFAULT_FORMAT_ERROR;
        }

        // Smart Levenshtein typo detection against major providers
        if (!in_array($domain, self::TRUSTED_DOMAINS, true)) {
            $bestMatch = null;
            $bestDist = PHP_INT_MAX;
            foreach (self::CORE_PROVIDERS as $provider) {
                $dist = levenshtein($domain, $provider);
                if ($dist > 0 && $dist <= 2 && $dist < $bestDist) {
                    $bestDist = $dist;
                    $bestMatch = $provider;
                }
            }
            if ($bestMatch !== null) {
                return "Invalid email domain (@{$domain}). Did you mean @{$bestMatch}?";
            }
        }

        // Safe DNS/MX check when DNS is reachable (skips gracefully when offline)
        if (function_exists('checkdnsrr')) {
            try {
                if (@checkdnsrr('gmail.com', 'MX')) {
                    $dnsValidator = Validator::make(
                        ['email' => $normalized],
                        ['email' => ['email:rfc,dns']]
                    );
                    if ($dnsValidator->fails()) {
                        return "Invalid email domain (@{$domain}). Please enter a valid email address (e.g., name@gmail.com).";
                    }
                }
            } catch (\Throwable) {
                // Skip DNS rejection in offline environments
            }
        }

        return null;
    }

    public static function rule(bool $required = false): Closure
    {
        return function (string $attribute, mixed $value, Closure $fail) use ($required): void {
            $err = self::validate(is_string($value) ? $value : ($value === null ? null : (string) $value), $required);
            if ($err !== null) {
                $fail($err);
            }
        };
    }
}
