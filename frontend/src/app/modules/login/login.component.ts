import { Component, OnDestroy, inject, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import { ThemeService } from '../../services/theme.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './login.component.html',
  styleUrl: './login.component.scss',
})
export class LoginComponent implements OnDestroy {
  private auth = inject(AuthService);
  private themeService = inject(ThemeService);
  private router = inject(Router);
  private cdr = inject(ChangeDetectorRef);

  view: 'login' | 'forgot-email' | 'forgot-otp' | 'forgot-reset' = 'login';

  email = '';
  password = '';
  showPassword = false;
  isSubmitting = false;
  errorMessage = '';
  successMessage = '';

  // Forgot Password OTP Flow
  resetEmail = '';
  otpCode = '';
  resetToken = '';
  newPassword = '';
  confirmPassword = '';
  showNewPassword = false;
  showConfirmPassword = false;
  isSendingOtp = false;
  isVerifyingOtp = false;
  isResettingPassword = false;
  resendCooldown = 0;
  private cooldownTimer?: ReturnType<typeof setInterval>;

  constructor() {
    // Ensure theme class is applied on /login even on direct entry
    void this.themeService.currentTheme;
    if (this.auth.isAuthenticated) {
      this.router.navigate([this.auth.getDefaultRoute()], { replaceUrl: true });
    }
  }

  ngOnDestroy(): void {
    this.stopCooldown();
  }

  private clearAlerts(): void {
    this.errorMessage = '';
    this.successMessage = '';
  }

  private startCooldown(seconds = 30): void {
    this.stopCooldown();
    this.resendCooldown = seconds;
    this.cooldownTimer = setInterval(() => {
      this.resendCooldown = Math.max(0, this.resendCooldown - 1);
      if (this.resendCooldown === 0) {
        this.stopCooldown();
      }
      this.cdr.markForCheck();
    }, 1000);
  }

  private stopCooldown(): void {
    if (this.cooldownTimer) {
      clearInterval(this.cooldownTimer);
      this.cooldownTimer = undefined;
    }
  }

  openForgotPassword(): void {
    this.clearAlerts();
    this.resetEmail = this.email.trim();
    this.otpCode = '';
    this.resetToken = '';
    this.newPassword = '';
    this.confirmPassword = '';
    this.view = 'forgot-email';
  }

  backToLogin(): void {
    this.clearAlerts();
    this.stopCooldown();
    this.view = 'login';
  }

  onSubmit(): void {
    this.clearAlerts();
    const trimmedEmail = this.email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      this.errorMessage = 'Please enter a valid registered email address.';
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

  sendOtp(isResend = false): void {
    this.clearAlerts();
    const trimmed = this.resetEmail.trim().toLowerCase();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      this.errorMessage = 'Please enter a valid registered email address.';
      return;
    }
    if (this.isSendingOtp || (isResend && this.resendCooldown > 0)) return;

    this.isSendingOtp = true;
    this.auth
      .sendForgotPasswordOtp(trimmed)
      .pipe(finalize(() => { this.isSendingOtp = false; this.cdr.markForCheck(); }))
      .subscribe({
        next: (res) => {
          this.resetEmail = trimmed;
          this.view = 'forgot-otp';
          this.otpCode = '';
          this.successMessage = res?.message || `OTP sent to ${trimmed}.`;
          this.startCooldown(30);
          this.cdr.markForCheck();
        },
        error: (err) => {
          this.errorMessage =
            err?.error?.message || 'Could not send OTP. Please check the registered email and try again.';
          this.cdr.markForCheck();
        },
      });
  }

  onOtpInput(): void {
    this.otpCode = String(this.otpCode || '').replace(/\D+/g, '').slice(0, 6);
  }

  verifyOtp(): void {
    this.clearAlerts();
    const otp = this.otpCode.trim();
    if (!/^\d{6}$/.test(otp)) {
      this.errorMessage = 'Please enter the 6-digit OTP sent to your email.';
      return;
    }
    if (this.isVerifyingOtp) return;

    this.isVerifyingOtp = true;
    this.auth
      .verifyForgotPasswordOtp(this.resetEmail.trim().toLowerCase(), otp)
      .pipe(finalize(() => { this.isVerifyingOtp = false; this.cdr.markForCheck(); }))
      .subscribe({
        next: (res) => {
          if (res?.verified && res?.reset_token) {
            this.resetToken = res.reset_token;
            this.view = 'forgot-reset';
            this.successMessage = res.message || 'OTP verified! Please set your new password.';
            this.stopCooldown();
          } else {
            this.errorMessage = res?.message || 'OTP verification failed.';
          }
          this.cdr.markForCheck();
        },
        error: (err) => {
          this.errorMessage = err?.error?.message || 'Invalid or expired OTP code.';
          this.cdr.markForCheck();
        },
      });
  }

  resetPassword(): void {
    this.clearAlerts();
    if (!this.newPassword || this.newPassword.length < 6) {
      this.errorMessage = 'New password must be at least 6 characters.';
      return;
    }
    if (this.newPassword !== this.confirmPassword) {
      this.errorMessage = 'Passwords do not match.';
      return;
    }
    if (this.isResettingPassword) return;

    this.isResettingPassword = true;
    this.auth
      .resetForgotPassword({
        email: this.resetEmail.trim().toLowerCase(),
        reset_token: this.resetToken,
        password: this.newPassword,
        password_confirmation: this.confirmPassword,
      })
      .pipe(finalize(() => { this.isResettingPassword = false; this.cdr.markForCheck(); }))
      .subscribe({
        next: (res) => {
          this.email = this.resetEmail;
          this.password = '';
          this.newPassword = '';
          this.confirmPassword = '';
          this.resetToken = '';
          this.otpCode = '';
          this.view = 'login';
          this.successMessage =
            res?.message || 'Password reset successfully! Please sign in with your new password.';
          this.cdr.markForCheck();
        },
        error: (err) => {
          this.errorMessage = err?.error?.message || 'Could not reset password. Please try again.';
          this.cdr.markForCheck();
        },
      });
  }
}
