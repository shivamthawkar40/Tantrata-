import { Component, forwardRef, Input, ViewChild, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ControlValueAccessor, NG_VALUE_ACCESSOR, FormsModule } from '@angular/forms';
import { formatDateDDMMYYYY, parseDDMMYYYYToISO } from './date-format';

@Component({
  selector: 'app-date-input',
  standalone: true,
  imports: [CommonModule, FormsModule],
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => DateInputComponent),
      multi: true,
    },
  ],
  template: `
    <div class="dmy-input-wrap" [class.disabled]="isDisabled">
      <input
        type="text"
        class="dmy-text-input"
        [placeholder]="placeholder"
        [disabled]="isDisabled"
        [required]="required"
        [name]="name"
        [id]="inputId"
        maxlength="10"
        inputmode="numeric"
        [value]="displayValue"
        (input)="onTextInput($event)"
        (blur)="onBlur()"
        autocomplete="off"
      />
      <input
        #nativePicker
        type="date"
        class="dmy-hidden-picker"
        tabindex="-1"
        [value]="isoValue"
        [disabled]="isDisabled"
        (change)="onPickerChange($event)"
        aria-hidden="true"
      />
      <button
        type="button"
        class="dmy-cal-btn"
        [disabled]="isDisabled"
        (click)="openPicker()"
        title="Pick date (DD/MM/YYYY)"
        aria-label="Open calendar"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
          <line x1="16" y1="2" x2="16" y2="6"></line>
          <line x1="8" y1="2" x2="8" y2="6"></line>
          <line x1="3" y1="10" x2="21" y2="10"></line>
        </svg>
      </button>
    </div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }
    .dmy-input-wrap {
      position: relative;
      display: flex;
      align-items: center;
      width: 100%;
    }
    .dmy-text-input {
      width: 100%;
      padding: 0.56rem 2.35rem 0.56rem 0.75rem;
      border: 1px solid var(--border-strong);
      border-radius: var(--radius-md);
      background: var(--bg-surface);
      color: var(--text-primary);
      font-family: inherit;
      font-size: 0.87rem;
      line-height: 1.3;
      font-variant-numeric: tabular-nums;
      transition: border-color 0.15s ease, box-shadow 0.15s ease;
    }
    .dmy-text-input::placeholder {
      color: var(--text-subtle);
      letter-spacing: 0.02em;
    }
    .dmy-text-input:hover:not(:disabled) {
      border-color: var(--violet);
    }
    .dmy-text-input:focus {
      outline: none;
      border-color: var(--violet);
      box-shadow: 0 0 0 3px rgba(109, 98, 229, 0.16);
    }
    .dmy-input-wrap.disabled .dmy-text-input {
      background: var(--bg-canvas);
      color: var(--text-muted);
      cursor: not-allowed;
    }
    .dmy-hidden-picker {
      position: absolute;
      right: 0;
      top: 0;
      width: 34px;
      height: 100%;
      opacity: 0;
      pointer-events: none;
    }
    .dmy-cal-btn {
      position: absolute;
      right: 6px;
      top: 50%;
      transform: translateY(-50%);
      width: 28px;
      height: 28px;
      border: none;
      background: transparent;
      color: var(--text-muted);
      border-radius: 6px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: background-color 0.15s ease, color 0.15s ease;
    }
    .dmy-cal-btn:hover:not(:disabled) {
      background: var(--violet-soft);
      color: var(--violet);
    }
    .dmy-cal-btn svg {
      width: 15px;
      height: 15px;
    }
  `],
})
export class DateInputComponent implements ControlValueAccessor {
  @Input() placeholder = 'DD/MM/YYYY';
  @Input() required = false;
  @Input() name = '';
  @Input() inputId = '';
  @ViewChild('nativePicker') nativePicker?: ElementRef<HTMLInputElement>;

  displayValue = '';
  isoValue = '';
  isDisabled = false;

  private onChange: (value: string) => void = () => {};
  private onTouched: () => void = () => {};

  writeValue(value: string | null | undefined): void {
    const raw = (value ?? '').toString().trim();
    if (!raw) {
      this.isoValue = '';
      this.displayValue = '';
      return;
    }
    const isoMatch = raw.match(/^(\d{4}-\d{2}-\d{2})/);
    if (isoMatch) {
      this.isoValue = isoMatch[1];
      this.displayValue = formatDateDDMMYYYY(this.isoValue);
    } else {
      const parsed = parseDDMMYYYYToISO(raw);
      if (parsed) {
        this.isoValue = parsed;
        this.displayValue = formatDateDDMMYYYY(parsed);
      } else {
        this.displayValue = raw;
        this.isoValue = '';
      }
    }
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

  onTextInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const digits = input.value.replace(/\D/g, '').slice(0, 8);
    let formatted = digits;
    if (digits.length > 4) {
      formatted = `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
    } else if (digits.length > 2) {
      formatted = `${digits.slice(0, 2)}/${digits.slice(2)}`;
    }
    this.displayValue = formatted;
    input.value = formatted;

    if (digits.length === 0) {
      this.isoValue = '';
      this.onChange('');
      return;
    }

    if (formatted.length === 10) {
      const iso = parseDDMMYYYYToISO(formatted);
      if (iso) {
        this.isoValue = iso;
        this.onChange(iso);
      }
    }
  }

  onPickerChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    const iso = (input.value || '').slice(0, 10);
    if (!iso) {
      this.isoValue = '';
      this.displayValue = '';
      this.onChange('');
      this.onTouched();
      return;
    }
    this.isoValue = iso;
    this.displayValue = formatDateDDMMYYYY(iso);
    this.onChange(iso);
    this.onTouched();
  }

  onBlur(): void {
    this.onTouched();
    if (this.displayValue && this.displayValue.length < 10) {
      // Revert invalid partial input to last valid ISO value
      this.displayValue = this.isoValue ? formatDateDDMMYYYY(this.isoValue) : '';
    }
  }

  openPicker(): void {
    const el = this.nativePicker?.nativeElement;
    if (!el || this.isDisabled) return;
    if (typeof (el as any).showPicker === 'function') {
      try {
        (el as any).showPicker();
        return;
      } catch {
        // Fallback to click
      }
    }
    el.focus();
    el.click();
  }
}
