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
