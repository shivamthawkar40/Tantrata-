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

export interface ActivityChangeItem {
  field: string;
  from?: string;
  to?: string;
}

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
  private staffList: any[] = [];

  @Input() searchQuery = '';
  localSearch = '';
  moduleFilter = 'all';
  dateFilter = '';
  actorFilter = 'all';

  logs: any[] = [];
  filteredLogs: any[] = [];
  isLoading = false;

  staffFilterOptions: Array<{ label: string; value: string }> = [
    { label: 'All Staff', value: 'all' },
    { label: 'Admin', value: 'admin' },
  ];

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
    this.loadStaffOptions();
    this.loadLogs();
  }

  ngOnDestroy(): void {
    this.searchSub?.unsubscribe();
  }

  private loadStaffOptions(): void {
    this.api.getStaff().subscribe({
      next: (res: any) => {
        this.staffList = Array.isArray(res) ? res : (res?.data || []);
        this.rebuildStaffOptions();
        this.cdr.markForCheck();
      },
      error: () => {},
    });
  }

  private rebuildStaffOptions(): void {
    const map = new Map<string, string>();
    map.set('all', 'All Staff');
    map.set('admin', 'Admin');

    for (const s of this.staffList) {
      const name = String(s?.name || '').trim();
      if (name && name.toLowerCase() !== 'admin') {
        map.set(name, name);
      }
    }

    for (const l of this.logs) {
      const rawActor = String(l?.actor || '').trim();
      if (!rawActor) continue;
      const baseName = rawActor.replace(/\s*\([^)]*\)\s*$/, '').trim();
      if (baseName && baseName.toLowerCase() !== 'admin' && !rawActor.includes('(Super Admin)')) {
        if (!map.has(baseName)) {
          map.set(baseName, baseName);
        }
      }
    }

    this.staffFilterOptions = Array.from(map.entries()).map(([value, label]) => ({ label, value }));
  }

  loadLogs(): void {
    this.isLoading = true;
    const params: Record<string, string> = {};
    if (this.moduleFilter !== 'all') params['module'] = this.moduleFilter;
    if (this.dateFilter) params['date'] = this.dateFilter;
    if (this.actorFilter && this.actorFilter !== 'all') params['actor'] = this.actorFilter;
    const q = (this.localSearch || this.searchQuery).trim();
    if (q) params['search'] = q;

    this.api.getActivityLogs(params).subscribe({
      next: (res) => {
        const list = Array.isArray(res) ? res : [];
        this.logs = list.map((l) => ({
          ...l,
          _changes: this.extractChangeItems(l),
        }));
        this.rebuildStaffOptions();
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
    const actor = (this.actorFilter || 'all').trim().toLowerCase();
    this.filteredLogs = this.logs.filter((l) => {
      if (this.moduleFilter !== 'all' && (l.module || '').toLowerCase() !== this.moduleFilter) {
        return false;
      }
      if (this.dateFilter && !(l.created_at || '').startsWith(this.dateFilter)) {
        return false;
      }
      if (actor !== 'all') {
        const rowActor = String(l.actor || '').toLowerCase();
        if (actor === 'admin') {
          if (!rowActor.includes('(admin)') && !rowActor.includes('(super admin)') && rowActor !== 'admin') {
            return false;
          }
        } else if (rowActor !== actor && !rowActor.startsWith(actor + ' (') && !rowActor.startsWith(actor)) {
          return false;
        }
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
    this.actorFilter = 'all';
    this.loadLogs();
  }

  private extractChangeItems(log: any): ActivityChangeItem[] {
    const structured = Array.isArray(log?.changes) && log.changes.length
      ? log.changes
      : Array.isArray(log?.meta?.changes)
      ? log.meta.changes
      : [];
    if (structured.length) {
      return structured
        .filter((c: any) => c && (c.field || c.from || c.to))
        .map((c: any) => ({
          field: String(c.field || 'Updated'),
          from: c.from !== undefined && c.from !== null && c.from !== '' ? String(c.from) : undefined,
          to: c.to !== undefined && c.to !== null && c.to !== '' ? String(c.to) : undefined,
        }));
    }

    // Legacy fallback parser so older billing entries still show clean structured details
    const desc = String(log?.description || '');
    const items: ActivityChangeItem[] = [];
    const quotedMatch = desc.match(/Total Quoted:\s*(₹[\d,]+(?:\.\d{1,2})?)/i);
    if (quotedMatch) {
      items.push({ field: 'Total Quoted', to: quotedMatch[1] });
    }
    const recordedMatch = desc.match(/Recorded payment of\s*(₹[\d,]+(?:\.\d{1,2})?)/i);
    if (recordedMatch) {
      items.push({ field: 'Payment Added', to: recordedMatch[1] });
    }
    const updatedPayMatch = desc.match(/Updated payment\s*(₹[\d,]+(?:\.\d{1,2})?)/i);
    if (updatedPayMatch) {
      items.push({ field: 'Amount', to: updatedPayMatch[1] });
    }
    const deletedMatch = desc.match(/Deleted payment of\s*(₹[\d,]+(?:\.\d{1,2})?)/i);
    if (deletedMatch) {
      items.push({ field: 'Payment Deleted', from: deletedMatch[1] });
    }
    return items;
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
