import { Component, inject, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './login.component.html',
  styleUrl: './login.component.scss',
})
export class LoginComponent {
  private auth = inject(AuthService);
  private router = inject(Router);
  private cdr = inject(ChangeDetectorRef);

  email = '';
  password = '';
  showPassword = false;
  isSubmitting = false;
  errorMessage = '';

  constructor() {
    if (this.auth.isAuthenticated) {
      this.router.navigate([this.auth.getDefaultRoute()], { replaceUrl: true });
    }
  }

  onSubmit(): void {
    this.errorMessage = '';
    const trimmedEmail = this.email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      this.errorMessage = 'Please enter a valid admin email address.';
      return;
    }
    if (!this.password) {
      this.errorMessage = 'Please enter your password.';
      return;
    }

    this.isSubmitting = true;
    this.auth.login(trimmedEmail, this.password).subscribe({
      next: () => {
        this.isSubmitting = false;
        this.router.navigate([this.auth.getDefaultRoute()]);
      },
      error: (err) => {
        this.isSubmitting = false;
        this.errorMessage =
          err?.error?.message || 'Unable to sign in. Please check your credentials and try again.';
        this.cdr.markForCheck();
      },
    });
  }
}
