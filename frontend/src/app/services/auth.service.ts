import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { BehaviorSubject, Observable, tap, catchError, of, firstValueFrom } from 'rxjs';
import { resolveApiBaseUrl } from '../../environments/api-url';

export type PermissionAction = 'read' | 'add' | 'edit' | 'delete';

export const ALL_PERMISSION_ACTIONS: Array<{ label: string; value: PermissionAction }> = [
  { label: 'Read', value: 'read' },
  { label: 'Add', value: 'add' },
  { label: 'Edit', value: 'edit' },
  { label: 'Delete', value: 'delete' },
];

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  role: string;
  client_id?: number | null;
  client_name?: string | null;
  permissions?: string[];
  module_permissions?: Record<string, PermissionAction[]>;
  company_upi_id?: string;
  is_active: boolean;
  email_notifications_enabled: boolean;
}

export const ALL_MODULES: Array<{ key: string; label: string; route: string }> = [
  { key: 'dashboard', label: 'Dashboard', route: '/dashboard' },
  { key: 'clients', label: 'Clients', route: '/clients' },
  { key: 'services', label: 'Services', route: '/services' },
  { key: 'projects', label: 'Projects', route: '/projects' },
  { key: 'staff', label: 'Staff', route: '/staff' },
  { key: 'billings', label: 'Billing & Renewals', route: '/billings' },
  { key: 'notifications', label: 'Notifications & Reminders', route: '/notifications' },
  { key: 'leads', label: 'Lead Generation', route: '/leads' },
  { key: 'activity-log', label: 'Activity Log', route: '/activity-log' },
];

const TOKEN_KEY = 'tantrata_auth_token';
const USER_KEY = 'tantrata_auth_user';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);
  private router = inject(Router);
  private baseUrl = resolveApiBaseUrl();

  private currentUserSubject = new BehaviorSubject<AuthUser | null>(this.readStoredUser());
  readonly currentUser$ = this.currentUserSubject.asObservable();

  get token(): string | null {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  }

  get currentUser(): AuthUser | null {
    return this.currentUserSubject.value;
  }

  get isAuthenticated(): boolean {
    return !!this.token;
  }

  get isAdmin(): boolean {
    const role = (this.currentUser?.role || '').toLowerCase().trim();
    return role === 'admin' || role === 'super_admin';
  }

  get isClient(): boolean {
    return (this.currentUser?.role || '').toLowerCase().trim() === 'client';
  }

  private normalizeModuleKey(val: string): string {
    const v = (val || '').toLowerCase().trim();
    switch (v) {
      case 'dashboard':
        return 'dashboard';
      case 'client':
      case 'clients':
        return 'clients';
      case 'service':
      case 'services':
        return 'services';
      case 'project':
      case 'projects':
        return 'projects';
      case 'staff':
        return 'staff';
      case 'billing':
      case 'billings':
      case 'billing & renewals':
      case 'billing and renewals':
        return 'billings';
      case 'notification':
      case 'notifications':
      case 'reminders':
      case 'notifications & reminders':
      case 'notifications and reminders':
        return 'notifications';
      case 'lead':
      case 'leads':
      case 'lead-generation':
      case 'lead_generation':
      case 'lead generation':
        return 'leads';
      case 'activity-log':
      case 'activity_log':
      case 'activity log':
      case 'activity logs':
        return 'activity-log';
      default:
        return v;
    }
  }

  private getNormalizedPermissionMap(): Record<string, PermissionAction[]> {
    const map: Record<string, PermissionAction[]> = {};
    const user = this.currentUser;
    if (!user) return map;
    if (this.isAdmin) {
      for (const m of ALL_MODULES) {
        map[m.key] = ['read', 'add', 'edit', 'delete'];
      }
      return map;
    }

    const mp = user.module_permissions;
    if (mp && typeof mp === 'object' && !Array.isArray(mp)) {
      for (const [k, actions] of Object.entries(mp)) {
        if (!Array.isArray(actions)) continue;
        const normKey = this.normalizeModuleKey(k);
        const clean = actions
          .map((a) => String(a).toLowerCase().trim() as PermissionAction)
          .filter((a) => ['read', 'add', 'edit', 'delete'].includes(a));
        if (clean.length) {
          if (!clean.includes('read')) clean.unshift('read');
          map[normKey] = Array.from(new Set(clean));
        }
      }
      return map;
    }

    const legacy = Array.isArray(user.permissions) ? user.permissions : [];
    for (const p of legacy) {
      if (typeof p === 'string' && p.trim()) {
        map[this.normalizeModuleKey(p)] = ['read', 'add', 'edit', 'delete'];
      }
    }
    return map;
  }

  canPerform(moduleKey: string, action: PermissionAction): boolean {
    if (!this.currentUser) return false;
    if (this.isAdmin) return true;
    const map = this.getNormalizedPermissionMap();
    const target = this.normalizeModuleKey(moduleKey);
    const list = map[target];
    if (!list || !list.length) return false;
    return list.includes(action);
  }

  canRead(moduleKey: string): boolean {
    return this.canPerform(moduleKey, 'read');
  }

  canAdd(moduleKey: string): boolean {
    return this.canPerform(moduleKey, 'add');
  }

  canEdit(moduleKey: string): boolean {
    return this.canPerform(moduleKey, 'edit');
  }

  canDelete(moduleKey: string): boolean {
    return this.canPerform(moduleKey, 'delete');
  }

  canAccess(moduleKey: string): boolean {
    return this.canRead(moduleKey);
  }

  getDefaultRoute(): string {
    if (this.isClient) {
      return '/client-dashboard';
    }
    for (const m of ALL_MODULES) {
      if (this.canAccess(m.key)) {
        return m.route;
      }
    }
    return '/login';
  }

  /**
   * Restores persistent session from localStorage on app boot.
   * Keeps the user logged in across refreshes, tab closes, and browser restarts
   * until explicit logout or a backend 401 response.
   */
  async initializeSession(): Promise<void> {
    if (!this.token) {
      return;
    }
    try {
      const res = await firstValueFrom(
        this.http.get<{ user: AuthUser }>(`${this.baseUrl}/auth/me`).pipe(
          catchError((err) => {
            if (err?.status === 401) {
              this.clearSession();
            }
            return of(null);
          })
        )
      );
      if (res?.user) {
        localStorage.setItem(USER_KEY, JSON.stringify(res.user));
        this.currentUserSubject.next(res.user);
      }
    } catch {
      // Preserve existing token on transient network error
    }
  }

  login(email: string, password: string, portal?: 'crm' | 'admin' | 'staff' | 'client'): Observable<{ token: string; user: AuthUser }> {
    const body: any = { email, password };
    if (portal) body.portal = portal;
    return this.http
      .post<{ token: string; user: AuthUser }>(`${this.baseUrl}/auth/login`, body)
      .pipe(
        tap((res) => {
          localStorage.setItem(TOKEN_KEY, res.token);
          localStorage.setItem(USER_KEY, JSON.stringify(res.user));
          this.currentUserSubject.next(res.user);
        })
      );
  }

  clientRegister(payload: {
    email: string;
    password: string;
    password_confirmation: string;
  }): Observable<{ token: string; user: AuthUser; message: string }> {
    return this.http.post<{ token: string; user: AuthUser; message: string }>(
      `${this.baseUrl}/client/register`,
      payload
    );
  }

  refreshMe(): Observable<{ user: AuthUser } | null> {
    if (!this.token) {
      return of(null);
    }
    return this.http.get<{ user: AuthUser }>(`${this.baseUrl}/auth/me`).pipe(
      tap((res) => {
        if (res?.user) {
          localStorage.setItem(USER_KEY, JSON.stringify(res.user));
          this.currentUserSubject.next(res.user);
        }
      }),
      catchError(() => of(null))
    );
  }

  updateProfile(payload: {
    name: string;
    email: string;
    phone?: string | null;
    email_notifications_enabled?: boolean;
  }): Observable<{ message: string; user: AuthUser }> {
    return this.http.put<{ message: string; user: AuthUser }>(`${this.baseUrl}/auth/profile`, payload).pipe(
      tap((res) => {
        if (res?.user) {
          localStorage.setItem(USER_KEY, JSON.stringify(res.user));
          this.currentUserSubject.next(res.user);
        }
      })
    );
  }

  changePassword(payload: {
    current_password: string;
    new_password: string;
    new_password_confirmation: string;
  }): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${this.baseUrl}/auth/change-password`, payload);
  }

  sendForgotPasswordOtp(email: string): Observable<{ message: string; expires_in_seconds?: number }> {
    return this.http.post<{ message: string; expires_in_seconds?: number }>(
      `${this.baseUrl}/forgot-password/send-otp`,
      { email }
    );
  }

  verifyForgotPasswordOtp(email: string, otp: string): Observable<{ verified: boolean; reset_token: string; message: string }> {
    return this.http.post<{ verified: boolean; reset_token: string; message: string }>(
      `${this.baseUrl}/forgot-password/verify-otp`,
      { email, otp }
    );
  }

  resetForgotPassword(payload: {
    email: string;
    reset_token: string;
    password: string;
    password_confirmation: string;
  }): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(
      `${this.baseUrl}/forgot-password/reset-password`,
      payload
    );
  }

  testNotifications(): Observable<any> {
    return this.http.post(`${this.baseUrl}/auth/test-notifications`, {});
  }

  getLoginRouteForRole(role?: string | null): string {
    const r = (role || '').toLowerCase().trim();
    if (r === 'admin' || r === 'super_admin') {
      return '/admin/login';
    }
    if (r === 'staff') {
      return '/staff/login';
    }
    if (r === 'client') {
      return '/client/login';
    }
    return '/client/login';
  }

  logout(): void {
    const role = this.currentUser?.role;
    const redirectUrl = this.getLoginRouteForRole(role);
    const token = this.token;
    if (token) {
      this.http.post(`${this.baseUrl}/auth/logout`, {}).pipe(catchError(() => of(null))).subscribe();
    }
    this.clearSession();
    this.router.navigate([redirectUrl]);
  }

  clearSession(): void {
    try {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
    } catch {
      // ignore storage errors
    }
    this.currentUserSubject.next(null);
  }

  private readStoredUser(): AuthUser | null {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? (JSON.parse(raw) as AuthUser) : null;
    } catch {
      return null;
    }
  }
}
