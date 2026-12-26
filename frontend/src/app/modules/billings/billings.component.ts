import { Component, OnInit, OnDestroy, inject, ChangeDetectorRef, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { SelectModule } from 'primeng/select';
import { ApiService } from '../../services/api.service';
import { SearchService } from '../../services/search.service';
import { DdmmyyyyPipe } from '../../shared/date-format';

@Component({
  selector: 'app-billings',
  standalone: true,
  imports: [CommonModule, FormsModule, ButtonModule, InputTextModule, TableModule, TagModule, SelectModule, DdmmyyyyPipe],
  templateUrl: './billings.component.html',
  styleUrl: './billings.component.scss',
})
export class BillingsComponent implements OnInit, OnDestroy {
  private api = inject(ApiService);
  private searchService = inject(SearchService);
  private cdr = inject(ChangeDetectorRef);
  private searchSub?: Subscription;

  @Input() searchQuery = '';
  localSearch = '';
  frequencyFilter: 'all' | 'monthly' | 'yearly' | 'one_time' | 'custom' = 'all';

  billings: any[] = [];
  allBillingsUnfiltered: any[] = [];
  clients: any[] = [];
  projects: any[] = [];
  expandedClientId: number | null = null;

  billingFilter = 'all';
  filterOptions = [
    { label: 'All', value: 'all' },
    { label: 'Unpaid / Pending', value: 'pending' },
    { label: 'Partial Paid', value: 'partial' },
    { label: 'Full Paid', value: 'paid' },
    { label: 'Overdue', value: 'overdue' },
  ];

  ngOnInit(): void {
    this.searchSub = this.searchService.query$.subscribe((q) => {
      this.searchQuery = q;
      this.cdr.markForCheck();
    });
    this.loadAll();
  }

  ngOnDestroy(): void {
    this.searchSub?.unsubscribe();
  }

  loadAll(): void {
    this.loadBillings();
    this.api.getBillings().subscribe({
      next: (res: any) => {
        this.allBillingsUnfiltered = Array.isArray(res) ? res : (res?.data || []);
        this.cdr.markForCheck();
      },
    });
    this.api.getClients().subscribe({
      next: (res: any) => {
        this.clients = Array.isArray(res) ? res : (res?.data || []);
        this.cdr.markForCheck();
      },
    });
    this.api.getProjects().subscribe({
      next: (res: any) => {
        this.projects = Array.isArray(res) ? res : (res?.data || []);
        this.cdr.markForCheck();
      },
    });
  }

  loadBillings(): void {
    const apiStatus = this.billingFilter === 'partial' ? 'all' : this.billingFilter;
    this.api.getBillings(apiStatus).subscribe({
      next: (res: any) => {
        this.billings = Array.isArray(res) ? res : (res?.data || []);
        this.cdr.markForCheck();
      },
    });
  }

  markPaid(id: number): void {
    const bill = this.billings.find((b: any) => b.id === id);
    this.api.markBillingPaid(id).subscribe({
      next: () => {
        this.api.logActivity({
          module: 'billing',
          action_type: 'Payment Recorded',
          description: `Marked bill #${id} (${bill?.domain_or_project || 'Service'}) as Paid (₹${Number(bill?.amount || 0).toFixed(2)})`,
        });
        this.loadAll();
      },
    });
  }

  toggleClient(clientId: number): void {
    this.expandedClientId = this.expandedClientId === clientId ? null : clientId;
  }

  private isPaidBillingStatus(status: string): boolean {
    const s = (status || '').toString().trim().toLowerCase();
    return ['paid', 'full paid', 'partial paid', 'advance'].includes(s);
  }

  getProjectPaid(p: any): number {
    const sourceBillings = this.allBillingsUnfiltered.length ? this.allBillingsUnfiltered : this.billings;
    const computedFromBills = sourceBillings
      .filter((b: any) => {
        if (!this.isPaidBillingStatus(b.status)) return false;
        if (Number(b.client_id || b.client?.id) !== Number(p.client_id || p.client?.id)) return false;
        if (b.project_id != null && p.id != null) {
          return Number(b.project_id) === Number(p.id);
        }
        if (p.project_name && b.domain_or_project) {
          return String(b.domain_or_project).trim().toLowerCase() === String(p.project_name).trim().toLowerCase();
        }
        return Number(b.service_id) === Number(p.service_id);
      })
      .reduce((sum: number, b: any) => sum + (Number(b.amount) || 0), 0);

    const apiPaid = Number(p.paid_amount ?? 0) || 0;
    return Math.max(computedFromBills, apiPaid);
  }

  getProjectStatus(p: any): 'Full Paid' | 'Partial Paid' | 'Unpaid' {
    const explicit = (p.status || '').toString().trim();
    if (explicit === 'Full Paid' || explicit === 'Paid') return 'Full Paid';
    if (explicit === 'Partial Paid') return 'Partial Paid';

    const quoted = Number(p.total_price_quoted ?? p.price ?? 0) || 0;
    const paid = this.getProjectPaid(p);
    if (quoted > 0 && paid >= quoted) return 'Full Paid';
    if (paid > 0 && paid < quoted) return 'Partial Paid';
    return explicit === 'Unpaid' ? 'Unpaid' : 'Unpaid';
  }

  getStatusSeverity(status: string): 'success' | 'warn' | 'danger' {
    const s = (status || '').toLowerCase();
    if (s.includes('full') || s === 'paid') return 'success';
    if (s.includes('partial')) return 'warn';
    return 'danger';
  }

  get clientGroups(): any[] {
    const map = new Map<number, any>();

    for (const c of this.clients) {
      map.set(c.id, {
        client: c,
        projects: [],
        billings: [],
        totalQuoted: 0,
        totalPaid: 0,
        totalPending: 0,
        overallStatus: 'Unpaid',
      });
    }

    for (const p of this.projects) {
      const cid = p.client_id || p.client?.id;
      if (!cid) continue;
      if (!map.has(cid)) {
        map.set(cid, {
          client: p.client || { id: cid, name: 'Client #' + cid },
          projects: [],
          billings: [],
          totalQuoted: 0,
          totalPaid: 0,
          totalPending: 0,
          overallStatus: 'Unpaid',
        });
      }
      const g = map.get(cid);
      const quoted = Number(p.total_price_quoted ?? p.price ?? 0) || 0;
      const paid = this.getProjectPaid(p);
      const pending = Math.max(0, quoted - paid);
      const status = this.getProjectStatus(p);

      g.projects.push({
        ...p,
        _quoted: quoted,
        _paid: paid,
        _pending: pending,
        _status: status,
      });
      g.totalQuoted += quoted;
      g.totalPaid += paid;
      g.totalPending += pending;
    }

    const billingList = this.allBillingsUnfiltered.length ? this.allBillingsUnfiltered : this.billings;
    for (const b of billingList) {
      const cid = b.client_id || b.client?.id;
      if (!cid) continue;
      if (!map.has(cid)) {
        map.set(cid, {
          client: b.client || { id: cid, name: 'Client #' + cid },
          projects: [],
          billings: [],
          totalQuoted: 0,
          totalPaid: 0,
          totalPending: 0,
          overallStatus: 'Unpaid',
        });
      }
      map.get(cid).billings.push(b);
    }

    let groups = Array.from(map.values()).map((g) => {
      if (g.totalQuoted > 0 && g.totalPaid >= g.totalQuoted) {
        g.overallStatus = 'Full Paid';
      } else if (g.totalPaid > 0 && g.totalPending > 0) {
        g.overallStatus = 'Partial Paid';
      } else if (g.projects.length === 1) {
        g.overallStatus = g.projects[0]._status;
      } else {
        g.overallStatus = 'Unpaid';
      }
      return g;
    });

    groups = groups.filter((g) => g.projects.length > 0 || g.billings.length > 0 || this.billingFilter === 'all');

    const q = (this.localSearch || this.searchQuery).trim().toLowerCase();
    if (q) {
      groups = groups.filter(
        (g) =>
          (g.client?.name || '').toLowerCase().includes(q) ||
          (g.client?.company_name || '').toLowerCase().includes(q) ||
          (g.client?.phone || '').toLowerCase().includes(q) ||
          (g.client?.email || '').toLowerCase().includes(q) ||
          g.projects.some((p: any) => (p.project_name || '').toLowerCase().includes(q)) ||
          g.billings.some((b: any) => (b.domain_or_project || b.service?.name || '').toLowerCase().includes(q))
      );
    }

    if (this.frequencyFilter !== 'all') {
      groups = groups.filter((g) =>
        g.projects.some((p: any) => {
          const plan = (p.payment_plan || 'one_time').toLowerCase();
          return plan === this.frequencyFilter;
        })
      );
    }

    if (this.billingFilter === 'pending') {
      return groups.filter((g) => g.totalPending > 0 || g.overallStatus === 'Unpaid');
    }
    if (this.billingFilter === 'partial') {
      return groups.filter((g) => g.overallStatus === 'Partial Paid');
    }
    if (this.billingFilter === 'paid') {
      return groups.filter((g) => g.overallStatus === 'Full Paid');
    }
    if (this.billingFilter === 'overdue') {
      return groups.filter((g) => g.billings.some((b: any) => (b.status || '').toLowerCase() === 'overdue'));
    }
    return groups;
  }
}
