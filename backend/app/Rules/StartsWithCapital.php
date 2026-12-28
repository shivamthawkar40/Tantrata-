<?php

namespace App\Rules;

use Closure;
use Illuminate\Contracts\Validation\ValidationRule;

class StartsWithCapital implements ValidationRule
{
    public function __construct(
        private readonly string $fieldLabel = 'This field',
    ) {
    }

    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        if ($value === null || $value === '') {
            return;
        }

        $trimmed = trim((string) $value);
        if ($trimmed === '') {
            return;
        }

        $firstChar = mb_substr($trimmed, 0, 1, 'UTF-8');

        // Enforce uppercase only when the first character is a letter
        if (preg_match('/^\p{L}$/u', $firstChar)) {
            $upper = mb_strtoupper($firstChar, 'UTF-8');
            $lower = mb_strtolower($firstChar, 'UTF-8');
            if ($firstChar !== $upper && $upper !== $lower) {
                $suggestion = $upper . mb_substr($trimmed, 1, null, 'UTF-8');
                $fail("The first letter of {$this->fieldLabel} must be capital (e.g. \"{$suggestion}\").");
            }
        }
    }
}
