import { Component, OnInit, OnDestroy, inject, ChangeDetectorRef, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { InputTextModule } from 'primeng/inputtext';
import { ButtonModule } from 'primeng/button';
import { MessageService } from 'primeng/api';
import { ApiService } from '../../services/api.service';
import { SearchService } from '../../services/search.service';
import { DdmmyyyyTimePipe } from '../../shared/date-format';
import { DateInputComponent } from '../../shared/date-input.component';

@Component({
  selector: 'app-activity-log',
  standalone: true,
  imports: [CommonModule, FormsModule, InputTextModule, ButtonModule, DdmmyyyyTimePipe, DateInputComponent],
  templateUrl: './activity-log.component.html',
  styleUrl: './activity-log.component.scss',
})
export class ActivityLogComponent implements OnInit, OnDestroy {
  private api = inject(ApiService);
  private searchService = inject(SearchService);
  private messageService = inject(MessageService);
  private cdr = inject(ChangeDetectorRef);
  private searchSub?: Subscription;

  @Input() searchQuery = '';
  localSearch = '';
  moduleFilter = 'all';
  dateFilter = '';

  logs: any[] = [];
  isLoading = false;
  isClearing = false;

  modules = [
    { label: 'All Modules', value: 'all' },
    { label: 'Clients', value: 'clients' },
    { label: 'Projects', value: 'projects' },
    { label: 'Billing & Payments', value: 'billing' },
    { label: 'Notifications', value: 'notifications' },
    { label: 'Services', value: 'services' },
    { label: 'Staff', value: 'staff' },
    { label: 'Auth', value: 'auth' },
  ];

  ngOnInit(): void {
    this.searchSub = this.searchService.query$.subscribe((q) => {
      this.searchQuery = q;
      this.cdr.markForCheck();
    });
    this.loadLogs();
  }

  ngOnDestroy(): void {
    this.searchSub?.unsubscribe();
  }

  loadLogs(): void {
    this.isLoading = true;
    const params: Record<string, string> = {};
    if (this.moduleFilter !== 'all') params['module'] = this.moduleFilter;
    if (this.dateFilter) params['date'] = this.dateFilter;
    const q = (this.localSearch || this.searchQuery).trim();
    if (q) params['search'] = q;

    this.api.getActivityLogs(params).subscribe({
      next: (res) => {
        this.logs = Array.isArray(res) ? res : [];
        this.isLoading = false;
        this.cdr.markForCheck();
      },
      error: () => {
        this.isLoading = false;
        this.cdr.markForCheck();
      },
    });
  }

  get filteredLogs(): any[] {
    const q = (this.localSearch || this.searchQuery).trim().toLowerCase();
    return this.logs.filter((l) => {
      if (this.moduleFilter !== 'all' && (l.module || '').toLowerCase() !== this.moduleFilter) {
        return false;
      }
      if (this.dateFilter && !(l.created_at || '').startsWith(this.dateFilter)) {
        return false;
      }
      if (!q) return true;
      return [l.module, l.action_type, l.actor, l.description].some((v) =>
        (v || '').toString().toLowerCase().includes(q)
      );
    });
  }

  deleteLog(log: any): void {
    if (!confirm(`Delete this activity log entry?\n"${log.description}"`)) {
      return;
    }
    this.api.deleteActivityLog(log.id).subscribe({
      next: () => {
        this.logs = this.logs.filter((l) => l.id !== log.id);
        this.messageService.add({ severity: 'info', summary: 'Deleted', detail: 'Activity log entry removed.' });
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.messageService.add({ severity: 'error', summary: 'Error', detail: err?.error?.message || 'Could not delete entry.' });
      },
    });
  }

  clearAllLogs(): void {
    if (!this.logs.length || this.isClearing) return;
    if (!confirm(`Clear ALL ${this.logs.length} activity log entries? This cannot be undone.`)) {
      return;
    }
    this.isClearing = true;
    this.api.clearActivityLogs().subscribe({
      next: () => {
        this.logs = [];
        this.isClearing = false;
        this.messageService.add({ severity: 'info', summary: 'Cleared', detail: 'All activity log entries cleared.' });
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.isClearing = false;
        this.messageService.add({ severity: 'error', summary: 'Error', detail: err?.error?.message || 'Could not clear logs.' });
      },
    });
  }

  clearFilters(): void {
    this.localSearch = '';
    this.moduleFilter = 'all';
    this.dateFilter = '';
    this.loadLogs();
  }

  getActionBadgeClass(actionType: string): string {
    const a = (actionType || '').toLowerCase();
    if (a.includes('delete') || a.includes('cancel') || a.includes('logout')) return 'badge-danger';
    if (a.includes('update') || a.includes('edit')) return 'badge-warning';
    if (a.includes('payment') || a.includes('paid') || a.includes('create') || a.includes('add') || a.includes('login')) return 'badge-success';
    return 'badge-info';
  }
}
