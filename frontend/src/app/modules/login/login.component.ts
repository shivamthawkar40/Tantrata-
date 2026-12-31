import { Component, OnInit, OnDestroy, inject, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { finalize } from 'rxjs';
import { MessageService } from 'primeng/api';
import { ToastModule } from 'primeng/toast';
import { AuthService } from '../../services/auth.service';
import { ThemeService } from '../../services/theme.service';
import { normalizeEmail, validateStrictEmail } from '../../shared/validation';

export type LoginPortal = 'admin' | 'staff' | 'client';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, FormsModule, ToastModule],
  templateUrl: './login.component.html',
  styleUrl: './login.component.scss',
})
export class LoginComponent implements OnInit, OnDestroy {
  private auth = inject(AuthService);
  private themeService = inject(ThemeService);
  private messageService = inject(MessageService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private cdr = inject(ChangeDetectorRef);

  portal: LoginPortal = 'client';
  view: 'login' | 'client-register' | 'forgot-email' | 'forgot-otp' | 'forgot-reset' = 'login';

  email = '';
  password = '';
  regEmail = '';
  regPassword = '';
  regConfirmPassword = '';
  showRegPassword = false;
  showRegConfirmPassword = false;
  isRegistering = false;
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
  }

  ngOnInit(): void {
    const dataPortal = String(this.route.snapshot.data?.['portal'] || 'client').toLowerCase();
    this.portal = dataPortal === 'admin' ? 'admin' : dataPortal === 'staff' ? 'staff' : 'client';

    // Always clear stale/autofilled credentials when entering or switching portals
    this.email = '';
    this.password = '';
    this.regEmail = '';
    this.regPassword = '';
    this.regConfirmPassword = '';
    this.showPassword = false;
    this.showRegPassword = false;
    this.showRegConfirmPassword = false;
    this.view = 'login';
    this.clearAlerts();

    if (this.auth.isAuthenticated) {
      this.router.navigate([this.auth.getDefaultRoute()], { replaceUrl: true });
    }
  }

  get portalHeading(): string {
    if (this.portal === 'admin') return 'Admin Login';
    if (this.portal === 'staff') return 'Staff Portal';
    return 'Client Portal';
  }

  get portalSubtitle(): string {
    if (this.portal === 'admin') return 'Sign in with your administrator email and password.';
    if (this.portal === 'staff') return 'Sign in with your assigned staff email and password.';
    return 'Sign in with your registered email to track projects, invoices & renewals.';
  }

  get portalButtonLabel(): string {
    if (this.portal === 'admin') return 'Sign In to Admin CRM';
    if (this.portal === 'staff') return 'Sign In to Staff Portal';
    return 'Enter Client Portal';
  }

  get portalPlaceholder(): string {
    if (this.portal === 'admin') return 'admin@tantrata.com';
    if (this.portal === 'staff') return 'staff@tantrata.com';
    return 'you@company.com';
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

  openClientRegister(): void {
    this.clearAlerts();
    this.regEmail = this.email.trim();
    this.regPassword = '';
    this.regConfirmPassword = '';
    this.view = 'client-register';
  }

  onClientRegister(): void {
    this.clearAlerts();
    const trimmed = normalizeEmail(this.regEmail);
    this.regEmail = trimmed;
    const emailErr = validateStrictEmail(trimmed, true);
    if (emailErr) {
      this.errorMessage = emailErr;
      return;
    }
    if (!this.regPassword || this.regPassword.length < 6) {
      this.errorMessage = 'Password must be at least 6 characters long.';
      return;
    }
    if (this.regPassword !== this.regConfirmPassword) {
      this.errorMessage = 'Passwords do not match.';
      return;
    }

    this.isRegistering = true;
    this.auth
      .clientRegister({
        email: trimmed,
        password: this.regPassword,
        password_confirmation: this.regConfirmPassword,
      })
      .pipe(finalize(() => { this.isRegistering = false; this.cdr.markForCheck(); }))
      .subscribe({
        next: (res) => {
          const msg = res?.message || 'Account created! Please log in with your email and password.';
          this.messageService.add({
            severity: 'success',
            summary: 'Account Created',
            detail: msg,
            life: 5000,
          });
          this.email = trimmed;
          this.password = '';
          this.regPassword = '';
          this.regConfirmPassword = '';
          this.view = 'login';
          this.successMessage = msg;
          this.cdr.markForCheck();
        },
        error: (err) => {
          this.errorMessage =
            err?.error?.message || 'This email is not registered as a Tantrata client. Please contact admin/support.';
          this.cdr.markForCheck();
        },
      });
  }

  onSubmit(): void {
    this.clearAlerts();
    const trimmedEmail = normalizeEmail(this.email);
    this.email = trimmedEmail;
    const emailErr = validateStrictEmail(trimmedEmail, true);
    if (emailErr) {
      this.errorMessage = emailErr;
      return;
    }
    if (!this.password) {
      this.errorMessage = 'Please enter your password.';
      return;
    }

    this.isSubmitting = true;
    this.auth.login(trimmedEmail, this.password, this.portal).subscribe({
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
    const trimmed = normalizeEmail(this.resetEmail);
    this.resetEmail = trimmed;
    const emailErr = validateStrictEmail(trimmed, true);
    if (emailErr) {
      this.errorMessage = emailErr;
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
