import { Component, OnInit, OnDestroy, inject, ChangeDetectorRef, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { InputTextModule } from 'primeng/inputtext';
import { ButtonModule } from 'primeng/button';
import { SelectModule } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { ApiService } from '../../services/api.service';
import { SearchService } from '../../services/search.service';
import { DdmmyyyyTimePipe } from '../../shared/date-format';
import { DateInputComponent } from '../../shared/date-input.component';

@Component({
  selector: 'app-activity-log',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    InputTextModule,
    ButtonModule,
    SelectModule,
    TableModule,
    TagModule,
    DdmmyyyyTimePipe,
    DateInputComponent,
  ],
  templateUrl: './activity-log.component.html',
  styleUrl: './activity-log.component.scss',
})
export class ActivityLogComponent implements OnInit, OnDestroy {
  private api = inject(ApiService);
  private searchService = inject(SearchService);
  private cdr = inject(ChangeDetectorRef);
  private searchSub?: Subscription;

  @Input() searchQuery = '';
  localSearch = '';
  moduleFilter = 'all';
  dateFilter = '';

  logs: any[] = [];
  filteredLogs: any[] = [];
  isLoading = false;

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
      this.updateFilteredLogs();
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
        this.updateFilteredLogs();
        this.isLoading = false;
        this.cdr.markForCheck();
      },
      error: () => {
        this.isLoading = false;
        this.cdr.markForCheck();
      },
    });
  }

  updateFilteredLogs(): void {
    const q = (this.localSearch || this.searchQuery).trim().toLowerCase();
    this.filteredLogs = this.logs.filter((l) => {
      if (this.moduleFilter !== 'all' && (l.module || '').toLowerCase() !== this.moduleFilter) {
        return false;
      }
      if (this.dateFilter && !(l.created_at || '').startsWith(this.dateFilter)) {
        return false;
      }
      if (!q) return true;
      return [l.module, this.getDisplayActionType(l), l.action_type, l.actor, l.description].some((v) =>
        (v || '').toString().toLowerCase().includes(q)
      );
    });
  }

  clearFilters(): void {
    this.localSearch = '';
    this.moduleFilter = 'all';
    this.dateFilter = '';
    this.loadLogs();
  }

  getDisplayActionType(log: any): string {
    const action = String(log?.action_type || '');
    const isAuthModule = String(log?.module || '').toLowerCase() === 'auth';
    if (isAuthModule && (action === 'Admin Login' || action === 'Admin Logout')) {
      const role = String(log?.meta?.user_role || '').toLowerCase();
      const actor = String(log?.actor || '');
      if (role === 'staff' || (role && role !== 'admin' && role !== 'super_admin') || actor.includes('(Staff)')) {
        return action === 'Admin Login' ? 'Staff Login' : 'Staff Logout';
      }
    }
    return action;
  }

  getActionSeverity(actionType: string): 'success' | 'warn' | 'danger' | 'info' {
    const a = (actionType || '').toLowerCase();
    if (a.includes('delete') || a.includes('cancel') || a.includes('logout')) return 'danger';
    if (a.includes('update') || a.includes('edit')) return 'warn';
    if (a.includes('payment') || a.includes('paid') || a.includes('create') || a.includes('add') || a.includes('login')) return 'success';
    return 'info';
  }
}
