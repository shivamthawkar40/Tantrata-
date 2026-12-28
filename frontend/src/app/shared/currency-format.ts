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

@Pipe({ name: 'inr', standalone: true })
export class InrPipe implements PipeTransform {
  transform(value: unknown, decimals = 2): string {
    return formatINR(value, decimals);
  }
}
