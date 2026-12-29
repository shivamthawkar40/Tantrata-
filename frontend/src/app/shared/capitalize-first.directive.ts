import { Directive, ElementRef, HostListener, Optional, Self } from '@angular/core';
import { NgControl } from '@angular/forms';
import { capitalizeFirst } from './validation';

/**
 * Automatically capitalizes the first non-whitespace letter of name/title inputs
 * in real time on input and trims + capitalizes on blur, preserving caret position.
 *
 * Attach ONLY to name/title text fields (never email, password, URL, phone, or notes).
 */
@Directive({
  selector: 'input[appCapitalizeFirst]',
  standalone: true,
})
export class CapitalizeFirstDirective {
  constructor(
    private readonly el: ElementRef<HTMLInputElement>,
    @Optional() @Self() private readonly ngControl?: NgControl
  ) {}

  @HostListener('input')
  onInput(): void {
    const input = this.el.nativeElement;
    const raw = input.value;
    if (!raw) return;

    const next = capitalizeFirst(raw);
    if (next === raw) return;

    const start = input.selectionStart;
    const end = input.selectionEnd;
    input.value = next;
    if (start !== null && end !== null) {
      input.setSelectionRange(start, end);
    }

    if (this.ngControl?.control) {
      this.ngControl.control.setValue(next, { emitEvent: true, emitModelToViewChange: false });
    }
  }

  @HostListener('blur')
  onBlur(): void {
    const input = this.el.nativeElement;
    const raw = input.value;
    if (!raw) return;

    const next = capitalizeFirst(raw.trim());
    if (next === raw) return;

    input.value = next;
    if (this.ngControl?.control) {
      this.ngControl.control.setValue(next, { emitEvent: true, emitModelToViewChange: false });
    }
  }
}
