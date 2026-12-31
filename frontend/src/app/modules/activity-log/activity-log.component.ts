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
import { DdmmyyyyTimePipe, formatDateDDMMYYYY } from '../../shared/date-format';
import { DateInputComponent } from '../../shared/date-input.component';

export interface ActivityChangeItem {
  field: string;
  from?: string;
  to?: string;
}

export interface ActivityEmptyBadge {
  label: string;
  kind: 'session' | 'perm-grant' | 'perm-revoke' | 'modified' | 'none';
  icon?: string;
}

export interface ActivityRoleMeta {
  label: string;
  kind: 'admin' | 'staff' | 'system';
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
        this.logs = list.map((l) => {
          const displayAction = this.getDisplayActionType(l);
          const changes = this.extractChangeItems(l);
          return {
            ...l,
            _displayAction: displayAction,
            _severity: this.getActionSeverity(displayAction),
            _date: this.formatLogDate(l.created_at),
            _time: this.formatLogTime(l.created_at),
            _actorName: this.getActorName(l),
            _actorRole: this.getActorRole(l),
            _changes: changes,
            _emptyBadge: changes.length ? null : this.getEmptyChangeBadge(l, displayAction),
          };
        });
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

  trackByLogId(_index: number, item: any): any {
    return item?.id ?? _index;
  }

  formatLogDate(value: unknown): string {
    if (value === null || value === undefined || value === '') return '—';
    const raw = String(value).trim();
    const parsed = new Date(raw);
    if (!isNaN(parsed.getTime())) {
      const day = String(parsed.getDate()).padStart(2, '0');
      const month = String(parsed.getMonth() + 1).padStart(2, '0');
      const year = parsed.getFullYear();
      return `${day}/${month}/${year}`;
    }
    return formatDateDDMMYYYY(raw);
  }

  formatLogTime(value: unknown): string {
    if (value === null || value === undefined || value === '') return '';
    const parsed = new Date(String(value).trim());
    if (isNaN(parsed.getTime())) return '';
    let hours = parsed.getHours();
    const minutes = String(parsed.getMinutes()).padStart(2, '0');
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12 || 12;
    return `${String(hours).padStart(2, '0')}:${minutes} ${ampm}`;
  }

  getActorName(log: any): string {
    const raw = String(log?.actor || '').trim();
    if (!raw) return 'Admin';
    const base = raw.replace(/\s*\([^)]*\)\s*$/, '').trim();
    return base || raw;
  }

  getActorRole(log: any): ActivityRoleMeta {
    const raw = String(log?.actor || '').trim();
    const rawLower = raw.toLowerCase();
    const metaRole = String(log?.meta?.user_role || '').trim().toLowerCase();

    if (metaRole === 'super_admin' || rawLower.includes('(super admin)')) {
      return { label: 'Super Admin', kind: 'admin' };
    }
    if (metaRole === 'admin' || rawLower.includes('(admin)') || rawLower === 'admin') {
      return { label: 'Admin', kind: 'admin' };
    }
    if (metaRole === 'staff' || rawLower.includes('(staff)')) {
      return { label: 'Staff', kind: 'staff' };
    }
    if (rawLower === 'system' || rawLower.includes('(system)')) {
      return { label: 'System', kind: 'system' };
    }
    return raw ? { label: 'Staff', kind: 'staff' } : { label: 'Admin', kind: 'admin' };
  }

  getEmptyChangeBadge(log: any, displayAction?: string): ActivityEmptyBadge {
    const action = (displayAction ?? this.getDisplayActionType(log)).toLowerCase();
    const mod = String(log?.module || '').toLowerCase();

    if (mod === 'auth' || action.includes('login') || action.includes('logout')) {
      return {
        label: 'Session Event',
        kind: 'session',
        icon: action.includes('login') ? 'pi pi-user' : 'pi pi-lock',
      };
    }

    if (
      action.includes('access granted') ||
      (action.includes('permission') && action.includes('grant'))
    ) {
      return {
        label: 'Permission Updated',
        kind: 'perm-grant',
        icon: 'pi pi-shield',
      };
    }

    if (
      action.includes('access revoked') ||
      (action.includes('permission') && action.includes('revok'))
    ) {
      return {
        label: 'Permission Updated',
        kind: 'perm-revoke',
        icon: 'pi pi-shield',
      };
    }

    if (
      action === 'client updated' ||
      action === 'lead updated' ||
      ((mod === 'clients' || mod === 'leads') && (action.includes('update') || action.includes('edit')))
    ) {
      return {
        label: 'Details Modified',
        kind: 'modified',
      };
    }

    return {
      label: '— No changes',
      kind: 'none',
    };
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
