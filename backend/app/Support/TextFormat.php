<?php

namespace App\Support;

class TextFormat
{
    /**
     * Trims and capitalizes the first letter of a string (UTF-8 safe),
     * preserving the casing of remaining characters (e.g. "vam" -> "Vam").
     */
    public static function capitalizeFirst(?string $value): ?string
    {
        if ($value === null) {
            return null;
        }

        $trimmed = trim($value);
        if ($trimmed === '') {
            return '';
        }

        $first = mb_substr($trimmed, 0, 1, 'UTF-8');
        $rest = mb_substr($trimmed, 1, null, 'UTF-8');

        return mb_strtoupper($first, 'UTF-8') . $rest;
    }
}
