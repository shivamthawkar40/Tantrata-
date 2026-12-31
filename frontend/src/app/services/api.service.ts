import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, Subject, of, tap } from 'rxjs';
import { AuthService } from './auth.service';
import { resolveApiBaseUrl } from '../../environments/api-url';

@Injectable({ providedIn: 'root' })
export class ApiService {
  private http = inject(HttpClient);
  private auth = inject(AuthService);
  private baseUrl = resolveApiBaseUrl();
  readonly notificationsChanged$ = new Subject<void>();

  // In-memory Stale-While-Revalidate (SWR) cache for instant (<16ms) module switching
  private cache = new Map<string, { data: any; ts: number }>();
  private inFlightRefresh = new Set<string>();
  private readonly cacheTtlMs = 20000; // 20s fresh window; older entries refresh silently in background
  private lastUserId: number | null = this.auth.currentUser?.id ?? null;

  constructor() {
    this.auth.currentUser$.subscribe((user) => {
      const nextId = user?.id ?? null;
      if (nextId !== this.lastUserId) {
        this.lastUserId = nextId;
        this.clearAllCache();
      }
    });
  }

  clearAllCache(): void {
    this.cache.clear();
    this.inFlightRefresh.clear();
  }

  private cachedGet<T>(key: string, request$: Observable<T>, force = false): Observable<T> {
    if (!force) {
      const hit = this.cache.get(key);
      if (hit) {
        const isStale = Date.now() - hit.ts >= this.cacheTtlMs;
        if (isStale && !this.inFlightRefresh.has(key)) {
          this.inFlightRefresh.add(key);
          request$.subscribe({
            next: (data) => {
              this.cache.set(key, { data, ts: Date.now() });
              this.inFlightRefresh.delete(key);
            },
            error: () => {
              this.inFlightRefresh.delete(key);
            },
          });
        }
        return of(hit.data as T);
      }
    }
    return request$.pipe(
      tap((data) => {
        this.cache.set(key, { data, ts: Date.now() });
      })
    );
  }

  invalidateCache(...prefixes: string[]): void {
    if (!prefixes.length) {
      this.cache.clear();
      return;
    }
    for (const key of Array.from(this.cache.keys())) {
      if (prefixes.some((p) => key.startsWith(p))) {
        this.cache.delete(key);
      }
    }
  }

  getDashboard(force = false): Observable<any> {
    return this.cachedGet('dashboard', this.http.get(`${this.baseUrl}/dashboard`), force);
  }

  getClients(force = false): Observable<any[]> {
    return this.cachedGet('clients', this.http.get<any[]>(`${this.baseUrl}/clients`), force);
  }

  getClient(id: number, force = false): Observable<any> {
    return this.cachedGet(`client:${id}`, this.http.get<any>(`${this.baseUrl}/clients/${id}`), force);
  }

  createClient(data: any): Observable<any> {
    return this.http.post(`${this.baseUrl}/clients`, data).pipe(
      tap(() => this.invalidateCache('clients', 'dashboard'))
    );
  }

  deleteClient(id: number): Observable<any> {
    return this.http.delete(`${this.baseUrl}/clients/${id}`).pipe(
      tap(() => this.invalidateCache('clients', `client:${id}`, 'projects', 'billings', 'dashboard'))
    );
  }

  lockClient(id: number, payload: { pin: string; pin_confirmation: string }): Observable<any> {
    return this.http.post(`${this.baseUrl}/clients/${id}/lock`, payload).pipe(
      tap(() => this.invalidateCache('clients', `client:${id}`, 'dashboard'))
    );
  }

  verifyClientPin(id: number, pin: string): Observable<any> {
    return this.http.post(`${this.baseUrl}/clients/${id}/verify-pin`, { pin });
  }

  unlockClient(id: number): Observable<any> {
    return this.http.post(`${this.baseUrl}/clients/${id}/unlock`, {}).pipe(
      tap(() => this.invalidateCache('clients', `client:${id}`, 'dashboard'))
    );
  }

  getClientPermissions(id: number): Observable<any> {
    return this.http.get(`${this.baseUrl}/clients/${id}/permissions`);
  }

  updateClientPermissions(
    id: number,
    permissions: Array<{ user_id: number; can_view: boolean }>
  ): Observable<any> {
    return this.http.post(`${this.baseUrl}/clients/${id}/permissions`, { permissions }).pipe(
      tap(() => this.invalidateCache('clients', `client:${id}`, 'dashboard'))
    );
  }

  updateClient(id: number, data: any): Observable<any> {
    return this.http.put(`${this.baseUrl}/clients/${id}`, data).pipe(
      tap(() => this.invalidateCache('clients', `client:${id}`, 'dashboard'))
    );
  }

  getServices(force = false): Observable<any[]> {
    return this.cachedGet('services', this.http.get<any[]>(`${this.baseUrl}/services`), force);
  }

  createService(data: any): Observable<any> {
    return this.http.post(`${this.baseUrl}/services`, data).pipe(
      tap(() => this.invalidateCache('services', 'dashboard'))
    );
  }

  updateService(id: number, data: any): Observable<any> {
    return this.http.patch(`${this.baseUrl}/services/${id}`, data).pipe(
      tap(() => this.invalidateCache('services', 'projects', 'dashboard'))
    );
  }

  deleteService(id: number): Observable<any> {
    return this.http.delete(`${this.baseUrl}/services/${id}`).pipe(
      tap(() => this.invalidateCache('services', 'dashboard'))
    );
  }

  getBillings(status?: string, force = false): Observable<any[]> {
    const key = status && status !== 'all' ? `billings:${status}` : 'billings:all';
    const url = status && status !== 'all'
      ? `${this.baseUrl}/billings?status=${status}`
      : `${this.baseUrl}/billings`;
    return this.cachedGet(key, this.http.get<any[]>(url), force);
  }

  createBilling(data: any): Observable<any> {
    return this.http.post(`${this.baseUrl}/billings`, data).pipe(
      tap(() => this.invalidateCache('billings', 'clients', 'client:', 'projects', 'dashboard'))
    );
  }

  updateBilling(id: number, data: any): Observable<any> {
    return this.http.patch(`${this.baseUrl}/billings/${id}`, data).pipe(
      tap(() => this.invalidateCache('billings', 'clients', 'client:', 'projects', 'dashboard'))
    );
  }

  deleteBilling(id: number): Observable<any> {
    return this.http.delete(`${this.baseUrl}/billings/${id}`).pipe(
      tap(() => this.invalidateCache('billings', 'clients', 'client:', 'projects', 'dashboard'))
    );
  }

  markBillingPaid(id: number): Observable<any> {
    return this.http.patch(`${this.baseUrl}/billings/${id}/mark-paid`, {}).pipe(
      tap(() => this.invalidateCache('billings', 'clients', 'client:', 'projects', 'dashboard'))
    );
  }

  sendProjectEmail(payload: {
    client_id: number;
    project_id: number;
    payment_id?: number | null;
    due_label?: string | null;
    due_date?: string | null;
    due_amount?: number | null;
    total_due_override?: number | null;
    total_paid_override?: number | null;
    frequency?: string | null;
    is_paid_invoice?: boolean;
    invoice_mode?: 'paid' | 'project' | 'due';
    invoice_status?: string;
    invoice_ref?: string;
    upi_id?: string | null;
    start_date?: string | null;
    project_due_date?: string | null;
    history?: Array<{
      date: string;
      amount: number;
      frequency?: string;
      status: string;
      notes: string;
      is_due?: boolean;
    }>;
  }): Observable<any> {
    return this.http.post(`${this.baseUrl}/billings/send-project-email`, payload);
  }

  sendInvoiceBoth(payload: {
    client_id: number;
    project_id: number;
    invoice_mode?: 'paid' | 'project' | 'due';
    invoice_status?: string;
    invoice_ref?: string;
    frequency?: string | null;
    start_date?: string | null;
    project_due_date?: string | null;
    due_label?: string | null;
    due_date?: string | null;
    due_amount?: number | null;
    total_due_override?: number | null;
    total_paid_override?: number | null;
    upi_id?: string | null;
    history?: Array<any>;
    whatsapp_caption?: string;
    pdf_base64?: string | null;
    pdf_filename?: string;
    send_email?: boolean;
    send_whatsapp?: boolean;
  }): Observable<any> {
    return this.http.post(`${this.baseUrl}/invoices/send-both`, payload);
  }

  getProjects(force = false): Observable<any> {
    return this.cachedGet('projects', this.http.get<any>(`${this.baseUrl}/projects`), force);
  }

  createProject(data: any): Observable<any> {
    return this.http.post(`${this.baseUrl}/projects`, data).pipe(
      tap(() => this.invalidateCache('projects', 'clients', 'client:', 'dashboard'))
    );
  }

  updateProject(id: number, data: any): Observable<any> {
    return this.http.patch(`${this.baseUrl}/projects/${id}`, data).pipe(
      tap(() => this.invalidateCache('projects', 'clients', 'client:', 'dashboard'))
    );
  }

  deleteProject(id: number): Observable<any> {
    return this.http.delete(`${this.baseUrl}/projects/${id}`).pipe(
      tap(() => this.invalidateCache('projects', 'clients', 'client:', 'billings', 'dashboard'))
    );
  }

  // Project Multiple Services, Renewals & Payments
  getProjectServices(projectId: number): Observable<any[]> {
    return this.http.get<any[]>(`${this.baseUrl}/projects/${projectId}/services`);
  }

  createProjectService(projectId: number, data: any): Observable<any> {
    return this.http.post(`${this.baseUrl}/projects/${projectId}/services`, data).pipe(
      tap(() => this.invalidateCache('projects', 'clients', 'client:', 'dashboard'))
    );
  }

  updateProjectService(projectServiceId: number, data: any): Observable<any> {
    return this.http.patch(`${this.baseUrl}/project-services/${projectServiceId}`, data).pipe(
      tap(() => this.invalidateCache('projects', 'clients', 'client:', 'dashboard'))
    );
  }

  deleteProjectService(projectServiceId: number): Observable<any> {
    return this.http.delete(`${this.baseUrl}/project-services/${projectServiceId}`).pipe(
      tap(() => this.invalidateCache('projects', 'clients', 'client:', 'dashboard'))
    );
  }

  recordProjectServicePayment(projectServiceId: number, data: any): Observable<any> {
    return this.http.post(`${this.baseUrl}/project-services/${projectServiceId}/payments`, data).pipe(
      tap(() => this.invalidateCache('projects', 'billings', 'clients', 'client:', 'dashboard'))
    );
  }

  renewProjectService(projectServiceId: number, data: any = {}): Observable<any> {
    return this.http.post(`${this.baseUrl}/project-services/${projectServiceId}/renew`, data).pipe(
      tap(() => this.invalidateCache('projects', 'dashboard'))
    );
  }

  getStaff(force = false): Observable<any[]> {
    return this.cachedGet('staff', this.http.get<any[]>(`${this.baseUrl}/staff`), force);
  }

  createStaff(data: any): Observable<any> {
    return this.http.post(`${this.baseUrl}/staff`, data).pipe(
      tap(() => this.invalidateCache('staff'))
    );
  }

  updateStaff(id: number, data: any): Observable<any> {
    return this.http.patch(`${this.baseUrl}/staff/${id}`, data).pipe(
      tap(() => this.invalidateCache('staff'))
    );
  }

  deleteStaff(id: number): Observable<any> {
    return this.http.delete(`${this.baseUrl}/staff/${id}`).pipe(
      tap(() => this.invalidateCache('staff'))
    );
  }

  // Notifications & Reminders
  getReminderDashboard(force = false): Observable<any> {
    return this.cachedGet('reminders:dashboard', this.http.get(`${this.baseUrl}/reminders/dashboard`), force);
  }

  getReminders(params: Record<string, string> = {}): Observable<any[]> {
    const query = new URLSearchParams(params).toString();
    const url = query ? `${this.baseUrl}/reminders?${query}` : `${this.baseUrl}/reminders`;
    return this.http.get<any[]>(url);
  }

  createReminder(data: any): Observable<any> {
    return this.http.post(`${this.baseUrl}/reminders`, data).pipe(
      tap(() => this.invalidateCache('reminders:'))
    );
  }

  updateReminder(id: number, data: any): Observable<any> {
    return this.http.patch(`${this.baseUrl}/reminders/${id}`, data).pipe(
      tap(() => this.invalidateCache('reminders:'))
    );
  }

  completeReminder(id: number): Observable<any> {
    return this.http.patch(`${this.baseUrl}/reminders/${id}/complete`, {}).pipe(
      tap(() => this.invalidateCache('reminders:'))
    );
  }

  acknowledgeReminder(id: number): Observable<any> {
    return this.http.patch(`${this.baseUrl}/reminders/${id}/acknowledge`, {}).pipe(
      tap(() => this.invalidateCache('reminders:'))
    );
  }

  snoozeReminder(id: number, snoozed_until: string): Observable<any> {
    return this.http.patch(`${this.baseUrl}/reminders/${id}/snooze`, { snoozed_until }).pipe(
      tap(() => this.invalidateCache('reminders:'))
    );
  }

  rescheduleReminder(id: number, reminder_date: string, due_date?: string): Observable<any> {
    return this.http.patch(`${this.baseUrl}/reminders/${id}/reschedule`, { reminder_date, due_date }).pipe(
      tap(() => this.invalidateCache('reminders:'))
    );
  }

  cancelReminder(id: number): Observable<any> {
    return this.http.patch(`${this.baseUrl}/reminders/${id}/cancel`, {}).pipe(
      tap(() => this.invalidateCache('reminders:'))
    );
  }

  syncReminders(): Observable<any> {
    return this.http.post(`${this.baseUrl}/reminders/sync`, {}).pipe(
      tap(() => this.invalidateCache('reminders:'))
    );
  }

  getNotifications(limit = 50): Observable<any> {
    return this.http.get(`${this.baseUrl}/notifications?limit=${limit}`);
  }

  markNotificationRead(id: number): Observable<any> {
    return this.http.patch(`${this.baseUrl}/notifications/${id}/read`, {}).pipe(
      tap(() => this.notificationsChanged$.next())
    );
  }

  markAllNotificationsRead(): Observable<any> {
    return this.http.patch(`${this.baseUrl}/notifications/mark-all-read`, {}).pipe(
      tap(() => this.notificationsChanged$.next())
    );
  }

  deleteNotification(id: number): Observable<any> {
    return this.http.delete(`${this.baseUrl}/notifications/${id}`).pipe(
      tap(() => this.notificationsChanged$.next())
    );
  }

  clearNotifications(): Observable<any> {
    return this.http.delete(`${this.baseUrl}/notifications`).pipe(
      tap(() => this.notificationsChanged$.next())
    );
  }

  getReminderSettings(): Observable<any[]> {
    return this.http.get<any[]>(`${this.baseUrl}/reminder-settings`);
  }

  updateReminderSettings(settings: any[]): Observable<any[]> {
    return this.http.put<any[]>(`${this.baseUrl}/reminder-settings`, { settings });
  }

  // Lead Generation
  getLeads(params: Record<string, string> = {}): Observable<any[]> {
    const query = new URLSearchParams(params).toString();
    const url = query ? `${this.baseUrl}/leads?${query}` : `${this.baseUrl}/leads`;
    return this.http.get<any[]>(url);
  }

  getLead(id: number): Observable<any> {
    return this.http.get<any>(`${this.baseUrl}/leads/${id}`);
  }

  createLead(data: any): Observable<any> {
    return this.http.post(`${this.baseUrl}/leads`, data);
  }

  updateLead(id: number, data: any): Observable<any> {
    return this.http.put(`${this.baseUrl}/leads/${id}`, data);
  }

  deleteLead(id: number): Observable<any> {
    return this.http.delete(`${this.baseUrl}/leads/${id}`);
  }

  getLeadCommunications(leadId: number): Observable<any[]> {
    return this.http.get<any[]>(`${this.baseUrl}/leads/${leadId}/communications`);
  }

  addLeadCommunication(leadId: number, data: { call_status: string; communicated_at: string; notes?: string | null }): Observable<any> {
    return this.http.post(`${this.baseUrl}/leads/${leadId}/communications`, data);
  }

  deleteLeadCommunication(leadId: number, commId: number): Observable<any> {
    return this.http.delete(`${this.baseUrl}/leads/${leadId}/communications/${commId}`);
  }

  getUpcomingLeadMeetings(limit = 12): Observable<any[]> {
    return this.http.get<any[]>(`${this.baseUrl}/leads/meetings/upcoming?limit=${limit}`);
  }

  getLeadMeetings(leadId: number): Observable<any[]> {
    return this.http.get<any[]>(`${this.baseUrl}/leads/${leadId}/meetings`);
  }

  createLeadMeeting(leadId: number, data: any): Observable<any> {
    return this.http.post(`${this.baseUrl}/leads/${leadId}/meetings`, data).pipe(
      tap(() => {
        this.invalidateCache('reminders:');
        this.notificationsChanged$.next();
      })
    );
  }

  updateLeadMeeting(leadId: number, meetingId: number, data: any): Observable<any> {
    return this.http.put(`${this.baseUrl}/leads/${leadId}/meetings/${meetingId}`, data).pipe(
      tap(() => {
        this.invalidateCache('reminders:');
        this.notificationsChanged$.next();
      })
    );
  }

  remindLeadMeeting(leadId: number, meetingId: number): Observable<any> {
    return this.http.post(`${this.baseUrl}/leads/${leadId}/meetings/${meetingId}/remind`, {}).pipe(
      tap(() => {
        this.invalidateCache('reminders:');
        this.notificationsChanged$.next();
      })
    );
  }

  deleteLeadMeeting(leadId: number, meetingId: number): Observable<any> {
    return this.http.delete(`${this.baseUrl}/leads/${leadId}/meetings/${meetingId}`);
  }

  convertLeadToClient(id: number): Observable<any> {
    return this.http.post(`${this.baseUrl}/leads/${id}/convert-to-client`, {}).pipe(
      tap(() => this.invalidateCache('clients', 'dashboard'))
    );
  }

  // Activity Log (read-only audit trail)
  getActivityLogs(params: Record<string, string> = {}): Observable<any[]> {
    const query = new URLSearchParams(params).toString();
    const url = query ? `${this.baseUrl}/activity-logs?${query}` : `${this.baseUrl}/activity-logs`;
    return this.http.get<any[]>(url);
  }

  logActivity(entry: {
    module: string;
    action_type: string;
    description: string;
    actor?: string;
    meta?: any;
  }): void {
    const user = this.auth.currentUser;
    const roleLabel =
      user?.role === 'super_admin'
        ? 'Super Admin'
        : user?.role === 'admin'
        ? 'Admin'
        : user?.role === 'staff'
        ? 'Staff'
        : '';
    const defaultActor = user?.name
      ? roleLabel
        ? `${user.name} (${roleLabel})`
        : user.name
      : 'Admin';
    this.http
      .post(`${this.baseUrl}/activity-logs`, {
        actor: defaultActor,
        ...entry,
      })
      .subscribe({ error: () => {} });
  }
}
