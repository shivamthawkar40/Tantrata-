import { Component, OnInit, inject, ChangeDetectorRef, HostListener, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { DialogModule } from 'primeng/dialog';
import { ButtonModule } from 'primeng/button';
import { SelectModule } from 'primeng/select';
import { InputTextModule } from 'primeng/inputtext';
import { InputNumberModule } from 'primeng/inputnumber';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ApiService } from '../../services/api.service';
import { AuthService } from '../../services/auth.service';
import { DdmmyyyyPipe, DdmmyyyyTimePipe, parseDDMMYYYYToISO } from '../../shared/date-format';
import { formatINR } from '../../shared/currency-format';
import { capitalizeFirst } from '../../shared/validation';
import { CapitalizeFirstDirective } from '../../shared/capitalize-first.directive';
import { DateInputComponent } from '../../shared/date-input.component';

@Component({
  selector: 'app-notifications',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    DialogModule,
    ButtonModule,
    SelectModule,
    InputTextModule,
    InputNumberModule,
    TableModule,
    TagModule,
    DdmmyyyyPipe,
    DdmmyyyyTimePipe,
    CapitalizeFirstDirective,
    DateInputComponent,
  ],
  templateUrl: './notifications.component.html',
  styleUrl: './notifications.component.scss',
})
export class NotificationsComponent implements OnInit {
  private api = inject(ApiService);
  private auth = inject(AuthService);
  private router = inject(Router);
  private messageService = inject(MessageService);
  private confirmationService = inject(ConfirmationService);
  private cdr = inject(ChangeDetectorRef);
  private elRef = inject(ElementRef);

  mobileTabMenuOpen = false;
  subTab: 'dashboard' | 'all' | 'upcoming' | 'overdue' | 'history' | 'settings' = 'dashboard';
  subTabOptions: Array<{ label: string; value: 'dashboard' | 'all' | 'upcoming' | 'overdue' | 'history' | 'settings' }> = [
    { label: 'Dashboard', value: 'dashboard' },
    { label: 'All Reminders', value: 'all' },
    { label: 'Upcoming', value: 'upcoming' },
    { label: 'Due', value: 'overdue' },
    { label: 'History', value: 'history' },
    { label: 'Settings', value: 'settings' },
  ];
  feedFilter: 'all' | 'due_today' | 'overdue' | 'completed' | 'upcoming' = 'all';
  dashboardData: any = null;
  reminders: any[] = [];
  notificationLogs: any[] = [];
  settings: any[] = [];

  clients: any[] = [];
  services: any[] = [];
  projects: any[] = [];
  billings: any[] = [];
  relatedRecordOptions: any[] = [];

  searchQuery = '';
  statusFilter = '';
  priorityFilter = '';
  isSubmitting = false;
  isClearingLogs = false;

  showReminderModal = false;
  reminderModalStep = 1;
  reminderFormError = '';
  reminderTitleError = '';
  editingReminderId: number | null = null;
  newReminder: any = this.emptyReminder();

  showSnoozeModal = false;
  snoozeTarget: any = null;
  snoozeCustomDate = '';

  moduleOptions = [
    { label: 'Custom (No link)', value: 'custom' },
    { label: 'Billing & Renewals', value: 'billings' },
    { label: 'Services', value: 'services' },
    { label: 'Projects', value: 'projects' },
  ];

  categoryOptions = [
    'Hosting Renewal',
    'Domain Renewal',
    'Monthly Payment',
    'Yearly Payment',
    'Service Renewal',
    'Project Payment',
    'Pending Payment',
    'Custom Reminder',
  ].map((c) => ({ label: c, value: c }));

  priorityOptions = [
    { label: 'Low', value: 'low' },
    { label: 'Medium', value: 'medium' },
    { label: 'High', value: 'high' },
  ];

  notificationTypeOptions = [
    { label: 'Web App + Email', value: 'both' },
    { label: 'Web App Only', value: 'in_app' },
    { label: 'Email Only', value: 'email' },
  ];

  repeatOptions = [
    { label: 'One-time', value: 'one_time' },
    { label: 'Monthly', value: 'monthly' },
    { label: 'Yearly', value: 'yearly' },
    { label: 'Custom', value: 'custom' },
  ];

  statusOptions = [
    { label: 'Active', value: 'active' },
    { label: 'Completed', value: 'completed' },
    { label: 'Cancelled', value: 'cancelled' },
  ];

  setFeedFilter(filter: 'all' | 'due_today' | 'overdue' | 'completed' | 'upcoming'): void {
    this.feedFilter = filter;
    if (filter !== 'due_today' && !this.reminders.length) {
      this.loadReminders();
    }
  }

  getUrgencyBarPct(kind: 'due_today' | 'upcoming' | 'overdue'): number {
    const s = this.dashboardData?.summary || {};
    const dt = Number(s.due_today || 0);
    const up = Number(s.upcoming || 0);
    const ov = Number(s.overdue || 0);
    const total = dt + up + ov;
    if (!total) return kind === 'upcoming' ? 100 : 0;
    const val = kind === 'due_today' ? dt : kind === 'upcoming' ? up : ov;
    return val > 0 ? Math.max(8, Math.round((val / total) * 100)) : 0;
  }

  getClientInitials(name: string | null | undefined): string {
    const clean = (name || 'C').trim();
    const parts = clean.split(/\s+/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return clean.slice(0, 2).toUpperCase();
  }

  getFeedItems(): any[] {
    const todayIso = new Date().toISOString().slice(0, 10);
    const todayItems: any[] = this.dashboardData?.today_notifications || [];
    const pool = this.reminders.length ? this.reminders : todayItems;

    if (this.feedFilter === 'due_today') {
      return todayItems;
    }
    if (this.feedFilter === 'overdue') {
      return pool.filter((r) => {
        if (r.status !== 'active') return false;
        const due = String(r.due_date || '').slice(0, 10);
        return !!due && due < todayIso;
      });
    }
    if (this.feedFilter === 'completed') {
      return pool.filter((r) => r.status === 'completed');
    }
    if (this.feedFilter === 'upcoming') {
      return pool.filter((r) => {
        if (r.status !== 'active') return false;
        const due = String(r.due_date || '').slice(0, 10);
        return !!due && due > todayIso;
      });
    }
    // 'all': show today_notifications first, plus any other active reminders without duplicates
    const seen = new Set<number>();
    const combined: any[] = [];
    for (const r of [...todayItems, ...this.reminders]) {
      const id = Number(r?.id);
      if (id && seen.has(id)) continue;
      if (id) seen.add(id);
      combined.push(r);
    }
    return combined.slice(0, 12);
  }

  isDueToday(r: any): boolean {
    const todayIso = new Date().toISOString().slice(0, 10);
    return String(r?.due_date || '').slice(0, 10) === todayIso;
  }

  isOverdueReminder(r: any): boolean {
    const todayIso = new Date().toISOString().slice(0, 10);
    const due = String(r?.due_date || '').slice(0, 10);
    return r?.status === 'active' && !!due && due < todayIso;
  }

  getNodeDotClass(r: any): string {
    if (r?.status === 'completed') return 'dot-emerald';
    if (this.isOverdueReminder(r)) return 'dot-coral';
    if (this.isDueToday(r)) return 'dot-amber';
    return 'dot-teal';
  }

  trackById(_index: number, item: any): any {
    return item?.id ?? _index;
  }

  get activeSubTabLabel(): string {
    return this.subTabOptions.find((o) => o.value === this.subTab)?.label || 'Dashboard';
  }

  selectMobileSubTab(val: 'dashboard' | 'all' | 'upcoming' | 'overdue' | 'history' | 'settings'): void {
    this.mobileTabMenuOpen = false;
    this.setSubTab(val);
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.mobileTabMenuOpen) return;
    const wrap = this.elRef.nativeElement.querySelector('.notif-mobile-select-wrap');
    if (wrap && !wrap.contains(event.target as Node)) {
      this.mobileTabMenuOpen = false;
      this.cdr.markForCheck();
    }
  }

  ngOnInit(): void {
    if (!this.auth.canAccess('notifications')) {
      this.router.navigate([this.auth.getDefaultRoute()], { replaceUrl: true });
      return;
    }
    this.loadAll();
  }

  emptyReminder() {
    const today = new Date().toISOString().slice(0, 10);
    return {
      client_id: 0,
      related_type: 'custom',
      related_id: null as number | null,
      title: '',
      description: '',
      category: 'Custom Reminder',
      due_date: today,
      reminder_date: today,
      days_before_due: 5,
      emails_per_day: 1,
      stop_on_acknowledge: true,
      priority: 'medium',
      notification_type: 'both',
      status: 'active',
    };
  }

  loadAll(): void {
    if (!this.auth.canAccess('notifications')) {
      return;
    }
    this.api.getReminderDashboard().subscribe({
      next: (res) => {
        this.dashboardData = res;
        this.cdr.markForCheck();
      },
      error: () => {},
    });
    this.loadReminders();
    this.api.getNotifications().subscribe({
      next: (res) => {
        this.notificationLogs = res?.notifications || [];
        this.cdr.markForCheck();
      },
      error: () => {},
    });
    this.api.getReminderSettings().subscribe({
      next: (res) => {
        this.settings = (Array.isArray(res) ? res : [])
          .filter((s: any) => (s.billing_type || '').toLowerCase() !== 'biennial')
          .map((s: any) => ({
            ...s,
            emails_per_day: s.emails_per_day ?? 1,
            stop_on_acknowledge: s.stop_on_acknowledge ?? true,
          }));
        this.cdr.markForCheck();
      },
      error: () => {},
    });
    if (this.auth.canAccess('clients') || this.auth.canAccess('notifications')) {
      this.api.getClients().subscribe({ next: (res: any) => { this.clients = Array.isArray(res) ? res : (res?.data ?? []); this.cdr.markForCheck(); }, error: () => {} });
    }
    this.api.getServices().subscribe({ next: (res: any) => { this.services = Array.isArray(res) ? res : (res?.data ?? []); this.rebuildRelatedRecordOptions(); this.cdr.markForCheck(); }, error: () => {} });
    this.api.getProjects().subscribe({ next: (res: any) => { this.projects = Array.isArray(res) ? res : (res?.data ?? []); this.rebuildRelatedRecordOptions(); this.cdr.markForCheck(); }, error: () => {} });
    this.api.getBillings().subscribe({ next: (res: any) => { this.billings = Array.isArray(res) ? res : (res?.data ?? []); this.rebuildRelatedRecordOptions(); this.cdr.markForCheck(); }, error: () => {} });
  }

  loadReminders(): void {
    if (!this.auth.canAccess('notifications')) {
      return;
    }
    const params: Record<string, string> = {};
    if (this.subTab === 'upcoming') params['scope'] = 'upcoming';
    if (this.subTab === 'overdue') params['scope'] = 'overdue';
    if (this.statusFilter) params['status'] = this.statusFilter;
    if (this.priorityFilter) params['priority'] = this.priorityFilter;
    if (this.searchQuery.trim()) params['search'] = this.searchQuery.trim();

    this.api.getReminders(params).subscribe({
      next: (res) => {
        this.reminders = res;
        this.cdr.markForCheck();
      },
      error: () => {},
    });
  }

  setSubTab(tab: typeof this.subTab): void {
    this.subTab = tab;
    this.loadReminders();
  }

  onRelatedClientChange(): void {
    this.newReminder.related_id = null;
    this.rebuildRelatedRecordOptions();
  }

  onRelatedModuleChange(): void {
    this.newReminder.related_id = null;
    this.rebuildRelatedRecordOptions();
  }

  rebuildRelatedRecordOptions(): void {
    const cid = Number(this.newReminder.client_id || 0);

    if (this.newReminder.related_type === 'billings') {
      const filteredBillings = cid
        ? this.billings.filter((b) => Number(b.client_id || b.client?.id) === cid)
        : this.billings;
      this.relatedRecordOptions = filteredBillings.map((b) => ({
        label: b.domain_or_project
          ? `${b.domain_or_project} — ${formatINR(b.amount || 0, 0)}`
          : `#${b.id} - ${b.service?.name || 'Bill'} (${formatINR(b.amount || 0, 0)})`,
        value: b.id,
      }));
      return;
    }

    if (this.newReminder.related_type === 'services') {
      let filteredServices = this.services;
      if (cid) {
        const clientServiceIds = new Set<number>();
        for (const p of this.projects) {
          if (Number(p.client_id || p.client?.id) !== cid) continue;
          if (p.service_id != null) clientServiceIds.add(Number(p.service_id));
          if (p.service?.id != null) clientServiceIds.add(Number(p.service.id));
          if (Array.isArray(p.project_services)) {
            for (const ps of p.project_services) {
              if (ps.service_id != null) clientServiceIds.add(Number(ps.service_id));
            }
          }
        }
        for (const b of this.billings) {
          if (Number(b.client_id || b.client?.id) !== cid) continue;
          if (b.service_id != null) clientServiceIds.add(Number(b.service_id));
          if (b.service?.id != null) clientServiceIds.add(Number(b.service.id));
        }
        filteredServices = this.services.filter((s) => clientServiceIds.has(Number(s.id)));
      }
      this.relatedRecordOptions = filteredServices.map((s) => ({
        label: s.name || s.service_name || `Service #${s.id}`,
        value: s.id,
      }));
      return;
    }

    if (this.newReminder.related_type === 'projects') {
      const filteredProjects = cid
        ? this.projects.filter((p) => Number(p.client_id || p.client?.id) === cid)
        : this.projects;
      this.relatedRecordOptions = filteredProjects.map((p) => {
        const projName = (p.project_name || '').trim() || `Project #${p.id}`;
        const clientName = p.client?.name ? ` (${p.client.name})` : '';
        return {
          label: `${projName}${clientName}`,
          value: p.id,
        };
      });
      return;
    }

    this.relatedRecordOptions = [];
  }

  openCreateModal(): void {
    this.editingReminderId = null;
    this.reminderModalStep = 1;
    this.reminderFormError = '';
    this.reminderTitleError = '';
    this.newReminder = this.emptyReminder();
    if (this.clients.length) {
      this.newReminder.client_id = this.clients[0].id;
    }
    this.rebuildRelatedRecordOptions();
    this.showReminderModal = true;
  }

  openEditModal(r: any): void {
    this.editingReminderId = r.id;
    this.reminderModalStep = 1;
    this.reminderFormError = '';
    this.reminderTitleError = '';
    const relType = r.related_type?.includes('Billing')
      ? 'billings'
      : r.related_type?.includes('Service')
      ? 'services'
      : r.related_type?.includes('Project')
      ? 'projects'
      : 'custom';
    this.newReminder = {
      client_id: r.client_id,
      related_type: relType,
      related_id: r.related_id,
      title: r.title,
      description: r.description || '',
      category: r.category,
      due_date: r.due_date ? String(r.due_date).slice(0, 10) : '',
      reminder_date: r.reminder_date ? String(r.reminder_date).slice(0, 10) : '',
      days_before_due: r.days_before_due ?? 5,
      emails_per_day: r.emails_per_day ?? 1,
      stop_on_acknowledge: r.stop_on_acknowledge ?? true,
      priority: r.priority,
      notification_type: r.notification_type || 'both',
      status: r.status || 'active',
    };
    this.rebuildRelatedRecordOptions();
    this.showReminderModal = true;
  }

  private normalizeIsoDate(raw: any): string {
    const s = (raw ?? '').toString().trim();
    if (!s) return '';
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    return parseDDMMYYYYToISO(s);
  }

  saveReminder(): void {
    if (this.isSubmitting) return;
    this.reminderFormError = '';
    this.reminderTitleError = '';

    const clientId = Number(this.newReminder.client_id || 0);
    const title = (this.newReminder.title || '').trim();
    const dueDate = this.normalizeIsoDate(this.newReminder.due_date);

    if (!clientId) {
      this.reminderModalStep = 1;
      this.reminderFormError = 'Please select a client.';
      this.messageService.add({ severity: 'warn', summary: 'Required', detail: 'Please select a client in Step 1.' });
      return;
    }
    if (!title) {
      this.reminderModalStep = 1;
      this.reminderTitleError = 'Reminder title is required.';
      this.reminderFormError = 'Reminder title is required.';
      this.messageService.add({ severity: 'warn', summary: 'Required', detail: 'Please enter a reminder title in Step 1.' });
      return;
    }
    const normalizedTitle = capitalizeFirst(title);
    this.newReminder.title = normalizedTitle;
    const daysBefore = Math.max(0, Number(this.newReminder.days_before_due ?? 5));
    const emailsPerDay = Math.max(1, Number(this.newReminder.emails_per_day ?? 1));
    let reminderDate = this.normalizeIsoDate(this.newReminder.reminder_date);
    if (!reminderDate && dueDate) {
      const d = new Date(dueDate + 'T00:00:00');
      d.setDate(d.getDate() - daysBefore);
      reminderDate = d.toISOString().slice(0, 10);
    }

    if (!dueDate) {
      this.reminderFormError = 'Please enter a valid Due Date (DD/MM/YYYY).';
      this.messageService.add({ severity: 'warn', summary: 'Invalid Date', detail: 'Please enter a valid Due Date (DD/MM/YYYY).' });
      return;
    }
    if (!reminderDate) {
      this.reminderFormError = 'Please enter a valid Reminder Date (DD/MM/YYYY).';
      this.messageService.add({ severity: 'warn', summary: 'Invalid Date', detail: 'Please enter a valid Reminder Date (DD/MM/YYYY).' });
      return;
    }

    const payload = {
      client_id: clientId,
      related_type: this.newReminder.related_type || 'custom',
      related_id: this.newReminder.related_type === 'custom' ? null : (this.newReminder.related_id ? Number(this.newReminder.related_id) : null),
      title: normalizedTitle,
      description: (this.newReminder.description || '').trim() || null,
      category: this.newReminder.category || 'Custom Reminder',
      due_date: dueDate,
      reminder_date: reminderDate,
      days_before_due: daysBefore,
      emails_per_day: emailsPerDay,
      stop_on_acknowledge: this.newReminder.stop_on_acknowledge ?? true,
      priority: this.newReminder.priority || 'medium',
      notification_type: this.newReminder.notification_type || 'both',
      status: this.newReminder.status || 'active',
    };

    this.isSubmitting = true;
    const req$ = this.editingReminderId
      ? this.api.updateReminder(this.editingReminderId, payload)
      : this.api.createReminder(payload);

    req$.subscribe({
      next: () => {
        this.isSubmitting = false;
        this.showReminderModal = false;
        this.reminderFormError = '';
        this.messageService.add({
          severity: 'success',
          summary: this.editingReminderId ? 'Reminder Updated' : 'Reminder Saved',
          detail: `"${title}" scheduled for ${dueDate.split('-').reverse().join('/')}.`,
        });
        this.loadAll();
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.isSubmitting = false;
        const errors = err?.error?.errors;
        let msg = err?.error?.message || 'Could not save reminder. Please check the fields.';
        if (errors && typeof errors === 'object') {
          const firstKey = Object.keys(errors)[0];
          if (firstKey && Array.isArray(errors[firstKey]) && errors[firstKey].length) {
            msg = errors[firstKey][0];
          }
        }
        this.reminderFormError = msg;
        this.messageService.add({ severity: 'error', summary: 'Save Failed', detail: msg });
        this.cdr.markForCheck();
      },
    });
  }

  completeReminder(id: number): void {
    this.api.acknowledgeReminder(id).subscribe({
      next: () => {
        this.messageService.add({
          severity: 'success',
          summary: 'Acknowledged',
          detail: 'Reminder marked done — further daily emails stopped.',
        });
        this.loadAll();
      },
    });
  }

  cancelReminder(id: number): void {
    this.api.cancelReminder(id).subscribe({ next: () => this.loadAll() });
  }

  openSnoozeModal(r: any): void {
    this.snoozeTarget = r;
    this.snoozeCustomDate = r.reminder_date;
    this.showSnoozeModal = true;
  }

  snoozeDays(days: number): void {
    if (!this.snoozeTarget) return;
    const d = new Date();
    d.setDate(d.getDate() + days);
    this.api.snoozeReminder(this.snoozeTarget.id, d.toISOString().slice(0, 10)).subscribe({
      next: () => {
        this.showSnoozeModal = false;
        this.loadAll();
      },
    });
  }

  snoozeCustom(): void {
    if (!this.snoozeTarget || !this.snoozeCustomDate) return;
    this.api.snoozeReminder(this.snoozeTarget.id, this.snoozeCustomDate).subscribe({
      next: () => {
        this.showSnoozeModal = false;
        this.loadAll();
      },
    });
  }

  saveSettings(): void {
    const clean = this.settings
      .filter((s: any) => (s.billing_type || '').toLowerCase() !== 'biennial')
      .map((s: any) => ({
        billing_type: s.billing_type,
        reminder_days: Math.max(0, Number(s.reminder_days ?? 5)),
        emails_per_day: Math.max(1, Number(s.emails_per_day ?? 1)),
        notification_enabled: !!s.notification_enabled,
        in_app_enabled: !!s.in_app_enabled,
        email_enabled: !!s.email_enabled,
        stop_on_acknowledge: s.stop_on_acknowledge !== false,
      }));
    this.api.updateReminderSettings(clean).subscribe({
      next: (res) => {
        this.settings = (Array.isArray(res) ? res : []).filter(
          (s: any) => (s.billing_type || '').toLowerCase() !== 'biennial'
        );
        this.messageService.add({ severity: 'success', summary: 'Saved', detail: 'Reminder settings updated.' });
        this.cdr.markForCheck();
      },
    });
  }

  markLogRead(id: number): void {
    this.api.markNotificationRead(id).subscribe({ next: () => this.loadAll() });
  }

  markAllLogsRead(): void {
    this.api.markAllNotificationsRead().subscribe({ next: () => this.loadAll() });
  }

  deleteLog(log: any): void {
    this.confirmationService.confirm({
      header: 'Delete Notification',
      message: 'Delete this notification history item?',
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Delete',
      rejectLabel: 'Cancel',
      accept: () => {
        this.api.deleteNotification(log.id).subscribe({
          next: () => {
            this.notificationLogs = this.notificationLogs.filter((n) => n.id !== log.id);
            this.messageService.add({ severity: 'success', summary: 'Deleted', detail: 'Notification history item deleted.' });
            this.cdr.markForCheck();
          },
          error: (err) => {
            this.messageService.add({ severity: 'error', summary: 'Failed', detail: err?.error?.message || 'Could not delete history item.' });
          },
        });
      },
    });
  }

  clearAllHistory(): void {
    if (!this.notificationLogs.length || this.isClearingLogs) return;
    this.confirmationService.confirm({
      header: 'Clear All History',
      message: 'Are you sure you want to clear all notification history?',
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Clear All',
      rejectLabel: 'Cancel',
      accept: () => {
        this.isClearingLogs = true;
        this.api.clearNotifications().subscribe({
          next: () => {
            this.isClearingLogs = false;
            this.notificationLogs = [];
            this.messageService.add({ severity: 'success', summary: 'Cleared', detail: 'All notification history cleared.' });
            this.cdr.markForCheck();
          },
          error: (err) => {
            this.isClearingLogs = false;
            this.messageService.add({ severity: 'error', summary: 'Failed', detail: err?.error?.message || 'Could not clear notification history.' });
            this.cdr.markForCheck();
          },
        });
      },
    });
  }

  remainingDays(dueDate: string): number {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const due = new Date(dueDate);
    due.setHours(0, 0, 0, 0);
    return Math.ceil((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  }

  statusSeverity(r: any): 'success' | 'warn' | 'danger' | 'secondary' | 'info' {
    if (r.status === 'completed') return 'success';
    if (r.status === 'cancelled') return 'secondary';
    const days = this.remainingDays(r.due_date);
    if (days < 0) return 'danger';
    if (days <= 3) return 'warn';
    return 'info';
  }
}
