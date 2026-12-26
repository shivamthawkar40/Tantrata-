import { Pipe, PipeTransform } from '@angular/core';

/**
 * Formats any ISO date string (YYYY-MM-DD or timestamp) strictly as DD/MM/YYYY.
 */
export function formatDateDDMMYYYY(value: unknown): string {
  if (value === null || value === undefined || value === '') return '-';
  const raw = String(value).trim();
  if (!raw) return '-';

  // Already DD/MM/YYYY
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(raw)) {
    return raw;
  }

  // ISO YYYY-MM-DD prefix (avoid timezone shift)
  const isoMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    return `${d}/${m}/${y}`;
  }

  const parsed = new Date(raw);
  if (isNaN(parsed.getTime())) return raw;
  const day = String(parsed.getDate()).padStart(2, '0');
  const month = String(parsed.getMonth() + 1).padStart(2, '0');
  const year = parsed.getFullYear();
  return `${day}/${month}/${year}`;
}

/**
 * Formats a timestamp strictly as DD/MM/YYYY, hh:mm AM/PM.
 */
export function formatDateTimeDDMMYYYY(value: unknown): string {
  if (value === null || value === undefined || value === '') return '-';
  const parsed = new Date(String(value));
  if (isNaN(parsed.getTime())) return formatDateDDMMYYYY(value);

  const day = String(parsed.getDate()).padStart(2, '0');
  const month = String(parsed.getMonth() + 1).padStart(2, '0');
  const year = parsed.getFullYear();
  let hours = parsed.getHours();
  const minutes = String(parsed.getMinutes()).padStart(2, '0');
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12 || 12;
  return `${day}/${month}/${year}, ${String(hours).padStart(2, '0')}:${minutes} ${ampm}`;
}

/**
 * Parses a DD/MM/YYYY string into ISO YYYY-MM-DD, or returns '' if incomplete/invalid.
 */
export function parseDDMMYYYYToISO(display: string): string {
  const m = display.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return '';
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1900 || year > 2100) return '';
  const check = new Date(year, month - 1, day);
  if (check.getFullYear() !== year || check.getMonth() !== month - 1 || check.getDate() !== day) {
    return '';
  }
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

@Pipe({ name: 'ddmmyyyy', standalone: true })
export class DdmmyyyyPipe implements PipeTransform {
  transform(value: unknown): string {
    return formatDateDDMMYYYY(value);
  }
}

@Pipe({ name: 'ddmmyyyyTime', standalone: true })
export class DdmmyyyyTimePipe implements PipeTransform {
  transform(value: unknown): string {
    return formatDateTimeDDMMYYYY(value);
  }
}
