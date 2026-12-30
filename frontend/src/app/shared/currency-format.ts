import { Pipe, PipeTransform } from '@angular/core';

/**
 * Formats any numeric value using Indian numbering system (en-IN),
 * e.g., 800008 -> "₹8,00,008.00" (or without decimals when fractionDigits === 0).
 */
export function formatINR(value: unknown, decimals = 2): string {
  const num = Number(value ?? 0);
  const safe = Number.isFinite(num) ? num : 0;
  return (
    '₹' +
    safe.toLocaleString('en-IN', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    })
  );
}

/**
 * Formats numeric portion only in Indian grouping (en-IN), e.g., "8,00,008.00".
 */
export function formatIndianNumber(value: unknown, decimals = 2): string {
  const num = Number(value ?? 0);
  const safe = Number.isFinite(num) ? num : 0;
  return safe.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

/**
 * Parses a numeric or formatted INR currency string (e.g. "₹10,000.00", "10,000", 10000)
 * into a clean floating-point number. Returns NaN when empty or non-numeric.
 */
export function parseInrAmount(value: unknown): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : NaN;
  }
  if (value === null || value === undefined) {
    return NaN;
  }
  const cleaned = String(value)
    .replace(/₹/g, '')
    .replace(/INR/gi, '')
    .replace(/,/g, '')
    .replace(/\s+/g, '')
    .trim();
  if (!cleaned) {
    return NaN;
  }
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : NaN;
}

@Pipe({ name: 'inr', standalone: true })
export class InrPipe implements PipeTransform {
  transform(value: unknown, decimals = 2): string {
    return formatINR(value, decimals);
  }
}
