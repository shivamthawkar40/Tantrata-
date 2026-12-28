import { Component, forwardRef, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ControlValueAccessor, NG_VALUE_ACCESSOR, FormsModule } from '@angular/forms';
import { DatePickerModule } from 'primeng/datepicker';

/**
 * Reusable PrimeNG p-datepicker wrapper that displays DD/MM/YYYY to users
 * while storing/emitting clean ISO YYYY-MM-DD strings via ngModel.
 */
@Component({
  selector: 'app-date-input',
  standalone: true,
  imports: [CommonModule, FormsModule, DatePickerModule],
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => DateInputComponent),
      multi: true,
    },
  ],
  template: `
    <p-datepicker
      [(ngModel)]="dateValue"
      [ngModelOptions]="{ standalone: true }"
      (ngModelChange)="onDateChange($event)"
      (onBlur)="onTouched()"
      [inputId]="inputId"
      [placeholder]="placeholder"
      [disabled]="isDisabled"
      [required]="required"
      dateFormat="dd/mm/yy"
      [showIcon]="true"
      iconDisplay="input"
      [appendTo]="'body'"
      [showClear]="showClear"
      inputStyleClass="tantrata-date-input"
    ></p-datepicker>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }
    :host ::ng-deep .p-datepicker {
      width: 100%;
    }
    :host ::ng-deep .p-datepicker-input {
      width: 100%;
      font-size: 0.82rem;
      padding: 0.44rem 2.1rem 0.44rem 0.65rem;
      font-variant-numeric: tabular-nums;
      border-radius: var(--radius-md);
    }
    :host ::ng-deep .p-datepicker-input-icon-container {
      color: var(--text-muted);
    }
  `],
})
export class DateInputComponent implements ControlValueAccessor {
  @Input() placeholder = 'DD/MM/YYYY';
  @Input() required = false;
  @Input() name = '';
  @Input() inputId = '';
  @Input() showClear = false;

  dateValue: Date | null = null;
  isDisabled = false;

  private onChange: (value: string) => void = () => {};
  onTouched: () => void = () => {};

  writeValue(value: string | Date | null | undefined): void {
    if (!value) {
      this.dateValue = null;
      return;
    }
    if (value instanceof Date) {
      this.dateValue = isNaN(value.getTime()) ? null : value;
      return;
    }
    const raw = String(value).trim();
    if (!raw) {
      this.dateValue = null;
      return;
    }
    const isoMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (isoMatch) {
      const y = Number(isoMatch[1]);
      const m = Number(isoMatch[2]) - 1;
      const d = Number(isoMatch[3]);
      this.dateValue = new Date(y, m, d);
      return;
    }
    const dmyMatch = raw.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (dmyMatch) {
      const d = Number(dmyMatch[1]);
      const m = Number(dmyMatch[2]) - 1;
      const y = Number(dmyMatch[3]);
      this.dateValue = new Date(y, m, d);
      return;
    }
    const parsed = new Date(raw);
    this.dateValue = isNaN(parsed.getTime()) ? null : parsed;
  }

  registerOnChange(fn: (value: string) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.isDisabled = isDisabled;
  }

  onDateChange(value: Date | null): void {
    this.dateValue = value;
    if (!value || isNaN(value.getTime())) {
      this.onChange('');
      return;
    }
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, '0');
    const d = String(value.getDate()).padStart(2, '0');
    this.onChange(`${y}-${m}-${d}`);
  }
}
