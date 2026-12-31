import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, Subject, tap } from 'rxjs';
import { resolveApiBaseUrl } from '../../environments/api-url';

@Injectable({ providedIn: 'root' })
export class ClientPortalService {
  private http = inject(HttpClient);
  private baseUrl = `${resolveApiBaseUrl()}/client`;

  readonly notificationsChanged$ = new Subject<void>();
  readonly searchQuery$ = new Subject<string>();

  getDashboard(): Observable<any> {
    return this.http.get(`${this.baseUrl}/dashboard`);
  }

  getProjects(): Observable<any[]> {
    return this.http.get<any[]>(`${this.baseUrl}/projects`);
  }

  getProjectDetail(id: number): Observable<any> {
    return this.http.get<any>(`${this.baseUrl}/projects/${id}`);
  }

  getInvoices(status = 'all'): Observable<any> {
    return this.http.get(`${this.baseUrl}/invoices?status=${encodeURIComponent(status)}`);
  }

  getInvoicePdfBlob(projectId: number, download = false): Observable<Blob> {
    const q = download ? '?download=1' : '';
    return this.http.get(`${this.baseUrl}/invoices/${projectId}/pdf${q}`, {
      responseType: 'blob',
    });
  }

  getRenewals(): Observable<any> {
    return this.http.get(`${this.baseUrl}/renewals`);
  }

  getNotifications(): Observable<any> {
    return this.http.get(`${this.baseUrl}/notifications`);
  }

  markNotificationRead(id: number): Observable<any> {
    return this.http.post(`${this.baseUrl}/notifications/${id}/read`, {}).pipe(
      tap(() => this.notificationsChanged$.next())
    );
  }

  markAllNotificationsRead(): Observable<any> {
    return this.http.post(`${this.baseUrl}/notifications/mark-all-read`, {}).pipe(
      tap(() => this.notificationsChanged$.next())
    );
  }

  getSupportInfo(): Observable<any> {
    return this.http.get(`${this.baseUrl}/support`);
  }

  submitInquiry(payload: { subject: string; message: string }): Observable<any> {
    return this.http.post(`${this.baseUrl}/support-inquiry`, payload);
  }

  sendChatMessage(message: string): Observable<{ reply: string; suggestions: string[]; timestamp: string }> {
    return this.http.post<{ reply: string; suggestions: string[]; timestamp: string }>(
      `${this.baseUrl}/support-chat`,
      { message }
    );
  }
}
