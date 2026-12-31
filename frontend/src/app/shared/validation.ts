/**
 * Validates that the first non-whitespace character of a name/title is uppercase
 * (when it is a letter). Returns true if valid or empty.
 */
export function startsWithCapital(value: string | null | undefined): boolean {
  const trimmed = (value ?? '').toString().trim();
  if (!trimmed) return true;
  const firstChar = trimmed.charAt(0);
  // If first character is a letter (Unicode), ensure it is uppercase
  if (/\p{L}/u.test(firstChar)) {
    return firstChar === firstChar.toLocaleUpperCase() && firstChar !== firstChar.toLocaleLowerCase();
  }
  return true;
}

/**
 * Automatically capitalizes the first non-whitespace letter of a name/title string
 * while preserving the rest of the typed text (e.g. "vam" -> "Vam").
 */
export function capitalizeFirst(value: string | null | undefined): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  return str.replace(/^(\s*)(\p{L})/u, (_match, leading: string, letter: string) => {
    return `${leading}${letter.toLocaleUpperCase()}`;
  });
}

/**
 * Automatically capitalizes the first letter of a name and each word after whitespace
 * (e.g. "shivam" -> "Shivam", "amit verma" -> "Amit Verma"), preserving other typed casing.
 */
export function autoCapitalizeName(value: string | null | undefined): string {
  if (value === null || value === undefined) return '';
  return String(value).replace(/(^|\s)(\p{L})/gu, (_match, prefix: string, letter: string) => {
    return `${prefix}${letter.toLocaleUpperCase()}`;
  });
}

/**
 * Returns a clear validation error message if the first letter is lowercase, else empty string.
 */
export function getCapitalizationError(
  value: string | null | undefined,
  fieldLabel = 'This field'
): string {
  const trimmed = (value ?? '').toString().trim();
  if (!trimmed) return '';
  if (!startsWithCapital(trimmed)) {
    return `The first letter of ${fieldLabel} must be capital (e.g. "${trimmed.charAt(0).toUpperCase()}${trimmed.slice(1)}").`;
  }
  return '';
}

/**
 * Strips non-digits from a masked Indian phone value like "98765 43210" or "+91 98765 43210"
 * and returns the 10-digit mobile number (or '').
 */
export function extractIndianPhoneDigits(raw: string | null | undefined): string {
  let digits = String(raw ?? '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  }
  return digits.slice(0, 10);
}

/**
 * Formats a stored Indian phone number into "98765 43210" for p-inputMask="99999 99999".
 */
export function formatPhoneForMask(raw: string | null | undefined): string {
  const digits = extractIndianPhoneDigits(raw);
  if (digits.length <= 5) return digits;
  return `${digits.slice(0, 5)} ${digits.slice(5)}`;
}

/**
 * Formats a stored Indian phone number for display as "+91 XXXXX XXXXX".
 */
export function formatIndianPhoneDisplay(raw: string | null | undefined): string {
  const digits = extractIndianPhoneDigits(raw);
  if (!digits) return '-';
  if (digits.length === 10) {
    return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
  }
  return raw ? String(raw) : '-';
}

/**
 * Shared Strict Email Format & Smart Domain Typo Validator
 */
export const STRICT_EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

const CORE_EMAIL_PROVIDERS = [
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'outlook.com',
  'hotmail.com',
  'icloud.com',
  'proton.me',
];

const TRUSTED_EMAIL_DOMAINS = new Set([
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
]);

export function normalizeEmail(raw: string | null | undefined): string {
  return String(raw ?? '').trim().toLowerCase();
}

function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

export function findSuggestedEmailDomain(domain: string): string | null {
  const d = normalizeEmail(domain);
  if (!d || TRUSTED_EMAIL_DOMAINS.has(d)) return null;
  let bestMatch: string | null = null;
  let bestDist = Infinity;
  for (const provider of CORE_EMAIL_PROVIDERS) {
    const dist = levenshteinDistance(d, provider);
    if (dist > 0 && dist <= 2 && dist < bestDist) {
      bestDist = dist;
      bestMatch = provider;
    }
  }
  return bestMatch;
}

/**
 * Validates strict email format + dot rules + provider typo detection.
 * Returns empty string when valid (or when empty & optional).
 */
export function validateStrictEmail(raw: string | null | undefined, required = false): string {
  const email = normalizeEmail(raw);
  if (!email) {
    return required ? 'Email address is required.' : '';
  }
  if (!STRICT_EMAIL_REGEX.test(email)) {
    return 'Please enter a valid email address (e.g., name@gmail.com).';
  }
  const parts = email.split('@');
  if (parts.length !== 2) {
    return 'Please enter a valid email address (e.g., name@gmail.com).';
  }
  const [local, domain] = parts;
  if (
    local.includes('..') ||
    domain.includes('..') ||
    local.startsWith('.') ||
    local.endsWith('.') ||
    domain.startsWith('.') ||
    domain.endsWith('.') ||
    domain.startsWith('-') ||
    domain.endsWith('-')
  ) {
    return 'Please enter a valid email address (e.g., name@gmail.com).';
  }
  const suggestion = findSuggestedEmailDomain(domain);
  if (suggestion) {
    return `Invalid email domain (@${domain}). Did you mean @${suggestion}?`;
  }
  return '';
}
