import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { BehaviorSubject, Observable, tap, catchError, of, firstValueFrom } from 'rxjs';

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  role: string;
  permissions?: string[];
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
  { key: 'activity-log', label: 'Activity Log', route: '/activity-log' },
];

const TOKEN_KEY = 'tantrata_auth_token';
const USER_KEY = 'tantrata_auth_user';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);
  private router = inject(Router);
  private baseUrl = 'http://127.0.0.1:8000/api';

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
      case 'activity-log':
      case 'activity_log':
      case 'activity log':
      case 'activity logs':
        return 'activity-log';
      default:
        return v;
    }
  }

  canAccess(moduleKey: string): boolean {
    if (!this.currentUser) return false;
    if (this.isAdmin) return true;
    const perms = Array.isArray(this.currentUser.permissions) ? this.currentUser.permissions : [];
    const target = this.normalizeModuleKey(moduleKey);
    return perms.some((p) => typeof p === 'string' && this.normalizeModuleKey(p) === target);
  }

  getDefaultRoute(): string {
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

  login(email: string, password: string): Observable<{ token: string; user: AuthUser }> {
    return this.http
      .post<{ token: string; user: AuthUser }>(`${this.baseUrl}/auth/login`, { email, password })
      .pipe(
        tap((res) => {
          localStorage.setItem(TOKEN_KEY, res.token);
          localStorage.setItem(USER_KEY, JSON.stringify(res.user));
          this.currentUserSubject.next(res.user);
        })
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

  testNotifications(): Observable<any> {
    return this.http.post(`${this.baseUrl}/auth/test-notifications`, {});
  }

  logout(): void {
    const token = this.token;
    if (token) {
      this.http.post(`${this.baseUrl}/auth/logout`, {}).pipe(catchError(() => of(null))).subscribe();
    }
    this.clearSession();
    this.router.navigate(['/login']);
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
