export const WHATSAPP_BRAND_NAME = 'Tantrata Solution';
export const WHATSAPP_DIVIDER = '━━━━━━━━━━━━━━━━━━';
export const WHATSAPP_SMILE_EMOJI = '\u{1F60A}';

/**
 * Strips spaces, dashes, '+' signs, and any non-digit characters.
 * Automatically prepends '91' for 10-digit Indian mobile numbers so
 * https://wa.me/91XXXXXXXXXX opens reliably on both desktop and mobile.
 */
export function sanitizeWhatsAppPhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let digits = String(raw).replace(/[\s\-+()]/g, '').replace(/\D/g, '');
  if (!digits) return null;

  // Handle leading trunk zero on 11-digit Indian numbers (e.g. 09876543210 -> 9876543210)
  if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }

  if (digits.length === 10) {
    return `91${digits}`;
  }

  return digits.length >= 11 ? digits : null;
}

/**
 * Wraps message body lines with the branded Tantrata Solution header & footer.
 */
export function formatBrandedWhatsAppMessage(bodyLines: string[]): string {
  const header = [`*${WHATSAPP_BRAND_NAME}*`, WHATSAPP_DIVIDER, ''];
  const footer = ['', 'Regards,', `*${WHATSAPP_BRAND_NAME}* ${WHATSAPP_SMILE_EMOJI}`];
  return [...header, ...bodyLines, ...footer].join('\n');
}

/**
 * Builds an encoded https://wa.me/<phone>?text=<encoded> share URL using encodeURIComponent().
 */
export function buildWhatsAppUrl(
  phoneRaw: string | null | undefined,
  message: string
): string | null {
  const waNumber = sanitizeWhatsAppPhone(phoneRaw);
  if (!waNumber) return null;
  return `https://wa.me/${waNumber}?text=${encodeURIComponent(message)}`;
}
