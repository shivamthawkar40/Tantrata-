import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-auto-set-badge',
  standalone: true,
  imports: [CommonModule],
  template: `
    <span class="auto-set-badge" [title]="tooltip">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M21 12a9 9 0 1 1-2.64-6.36"></path>
        <polyline points="21 3 21 9 15 9"></polyline>
      </svg>
      <span>{{ label }}</span>
    </span>
  `,
})
export class AutoSetBadgeComponent {
  @Input() label = 'Auto-set';
  @Input() tooltip = 'Automatically calculated from billing cycle';
}
