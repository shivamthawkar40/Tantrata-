import { Component, OnInit, OnDestroy, inject, ChangeDetectorRef, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription, forkJoin } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { InputNumberModule } from 'primeng/inputnumber';
import { DialogModule } from 'primeng/dialog';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { SelectModule } from 'primeng/select';
import { MessageService } from 'primeng/api';
import { ApiService } from '../../services/api.service';
import { SearchService } from '../../services/search.service';
import { DdmmyyyyPipe } from '../../shared/date-format';
import { InrPipe, formatINR, parseInrAmount } from '../../shared/currency-format';
import { DateInputComponent } from '../../shared/date-input.component';

@Component({
  selector: 'app-billings',
  standalone: true,
  imports: [CommonModule, FormsModule, ButtonModule, InputTextModule, InputNumberModule, DialogModule, TableModule, TagModule, SelectModule, DdmmyyyyPipe, InrPipe, DateInputComponent],
  templateUrl: './billings.component.html',
  styleUrl: './billings.component.scss',
})
export class BillingsComponent implements OnInit, OnDestroy {
  private api = inject(ApiService);
  private searchService = inject(SearchService);
  private messageService = inject(MessageService);
  private cdr = inject(ChangeDetectorRef);
  private searchSub?: Subscription;
  private loadSub?: Subscription;

  @Input() searchQuery = '';
  localSearch = '';
  frequencyFilter: 'all' | 'monthly' | 'yearly' | 'one_time' | 'custom' = 'all';

  billings: any[] = [];
  allBillingsUnfiltered: any[] = [];
  clients: any[] = [];
  projects: any[] = [];
  services: any[] = [];
  clientGroups: any[] = [];
  expandedClientId: number | null = null;
  mobileGroupTab: Record<number, 'projects' | 'history'> = {};
  showMobileFilters = false;

  // Add Bill / Record Modal (Mobile sticky CTA)
  showAddBillModal = false;
  isSavingBill = false;
  billFormError = '';
  billForm: any = {
    client_id: null as number | null,
    service_id: null as number | null,
    project_id: null as number | null,
    domain_or_project: '',
    amount: null as number | null,
    payment_date: new Date().toISOString().slice(0, 10),
    billing_date: new Date().toISOString().slice(0, 10),
    renewal_date: new Date().toISOString().slice(0, 10),
    status: 'pending',
  };
  billStatusOptions = [
    { label: 'Unpaid / Pending', value: 'pending' },
    { label: 'Paid', value: 'paid' },
  ];

  billingFilter = 'all';
  frequencyOptions = [
    { label: 'All Frequencies', value: 'all' },
    { label: 'Monthly', value: 'monthly' },
    { label: 'Yearly', value: 'yearly' },
    { label: 'One Time', value: 'one_time' },
    { label: 'Custom', value: 'custom' },
  ];

  filterOptions = [
    { label: 'All Statuses', value: 'all' },
    { label: 'Unpaid / Pending', value: 'pending' },
    { label: 'Partial Paid', value: 'partial' },
    { label: 'Full Paid', value: 'paid' },
    { label: 'Overdue', value: 'overdue' },
  ];

  ngOnInit(): void {
    this.searchSub = this.searchService.query$.subscribe((q) => {
      this.searchQuery = q;
      this.rebuildClientGroups();
      this.cdr.markForCheck();
    });
    this.loadAll();
  }

  ngOnDestroy(): void {
    this.searchSub?.unsubscribe();
    this.loadSub?.unsubscribe();
  }

  trackByGroup(_index: number, g: any): any {
    return g?.client?.id ?? _index;
  }

  loadAll(force = false): void {
    this.loadSub?.unsubscribe();
    this.loadSub = forkJoin({
      billings: this.api.getBillings(undefined, force),
      clients: this.api.getClients(force),
      projects: this.api.getProjects(force),
      services: this.api.getServices(force),
    }).subscribe({
      next: ({ billings, clients, projects, services }: any) => {
        const list = Array.isArray(billings) ? billings : (billings?.data || []);
        this.allBillingsUnfiltered = list;
        this.billings = list;
        this.clients = Array.isArray(clients) ? clients : (clients?.data || []);
        this.projects = Array.isArray(projects) ? projects : (projects?.data || []);
        this.services = Array.isArray(services) ? services : (services?.data || []);
        this.rebuildClientGroups();
        this.cdr.markForCheck();
      },
      error: () => {
        this.cdr.markForCheck();
      },
    });
  }

  getGroupTab(clientId: number): 'projects' | 'history' {
    return this.mobileGroupTab[clientId] || 'projects';
  }

  setGroupTab(clientId: number, tab: 'projects' | 'history', event?: Event): void {
    event?.stopPropagation();
    this.mobileGroupTab[clientId] = tab;
  }

  resetMobileFilters(): void {
    this.localSearch = '';
    this.frequencyFilter = 'all';
    this.billingFilter = 'all';
    this.rebuildClientGroups();
  }

  openAddBillModal(): void {
    this.billFormError = '';
    const today = new Date().toISOString().slice(0, 10);
    this.billForm = {
      client_id: this.expandedClientId || this.clients[0]?.id || null,
      service_id: this.services[0]?.id || null,
      project_id: null,
      domain_or_project: '',
      amount: null,
      payment_date: today,
      billing_date: today,
      renewal_date: today,
      status: 'pending',
    };
    this.showAddBillModal = true;
  }

  saveBillRecord(): void {
    this.billFormError = '';
    if (!this.billForm.client_id) {
      this.billFormError = 'Please select a client.';
      return;
    }
    if (!this.billForm.service_id) {
      this.billFormError = 'Please select a service.';
      return;
    }
    const parsedAmt = parseInrAmount(this.billForm.amount);
    if (isNaN(parsedAmt) || parsedAmt <= 0) {
      this.billFormError = 'Please enter a valid amount greater than ₹0.00.';
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    this.isSavingBill = true;
    this.api.createBilling({
      client_id: this.billForm.client_id,
      service_id: this.billForm.service_id,
      project_id: this.billForm.project_id || null,
      domain_or_project: (this.billForm.domain_or_project || '').trim() || null,
      amount: parsedAmt,
      payment_date: this.billForm.payment_date || today,
      billing_date: this.billForm.billing_date || today,
      renewal_date: this.billForm.renewal_date || this.billForm.billing_date || today,
      status: this.billForm.status || 'pending',
    }).subscribe({
      next: (res: any) => {
        const created = res?.data || res;
        this.isSavingBill = false;
        this.showAddBillModal = false;
        if (created?.id) {
          this.allBillingsUnfiltered = [created, ...this.allBillingsUnfiltered];
          this.billings = [created, ...this.billings];
          this.rebuildClientGroups();
        } else {
          this.loadAll();
        }
        this.messageService.add({ severity: 'success', summary: 'Saved', detail: 'Billing record added.' });
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.isSavingBill = false;
        const errors = err?.error?.errors;
        const firstErr = errors && typeof errors === 'object' ? errors[Object.keys(errors)[0]]?.[0] : null;
        this.billFormError = firstErr || err?.error?.message || 'Could not save billing record.';
        this.cdr.markForCheck();
      },
    });
  }

  loadBillings(): void {
    this.rebuildClientGroups();
    this.cdr.markForCheck();
  }

  onFilterChange(): void {
    this.rebuildClientGroups();
  }

  markPaid(id: number): void {
    const bill = this.billings.find((b: any) => b.id === id);
    this.api.markBillingPaid(id).subscribe({
      next: () => {
        this.api.logActivity({
          module: 'billing',
          action_type: 'Payment Recorded',
          description: `Marked bill #${id} (${bill?.domain_or_project || 'Service'}) as Paid (${formatINR(bill?.amount || 0)})`,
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

  rebuildClientGroups(): void {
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
        overallSeverity: 'danger',
      });
    }

    const billingList = this.allBillingsUnfiltered.length ? this.allBillingsUnfiltered : this.billings;
    const paidByProjectId = new Map<number, number>();
    const paidByClientAndName = new Map<string, number>();
    const paidByClientAndService = new Map<string, number>();

    for (const b of billingList) {
      const cid = Number(b.client_id || b.client?.id);
      if (this.isPaidBillingStatus(b.status)) {
        const amt = Number(b.amount) || 0;
        if (b.project_id != null) {
          const pid = Number(b.project_id);
          paidByProjectId.set(pid, (paidByProjectId.get(pid) || 0) + amt);
        } else {
          if (b.domain_or_project) {
            const key = `${cid}::${String(b.domain_or_project).trim().toLowerCase()}`;
            paidByClientAndName.set(key, (paidByClientAndName.get(key) || 0) + amt);
          }
          if (b.service_id != null) {
            const skey = `${cid}::${Number(b.service_id)}`;
            paidByClientAndService.set(skey, (paidByClientAndService.get(skey) || 0) + amt);
          }
        }
      }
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
          overallSeverity: 'danger',
        });
      }
      map.get(cid).billings.push(b);
    }

    for (const p of this.projects) {
      const cid = Number(p.client_id || p.client?.id);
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
          overallSeverity: 'danger',
        });
      }
      const g = map.get(cid);
      const quoted = Number(p.total_price_quoted ?? p.price ?? 0) || 0;
      let computedFromBills = 0;
      if (p.id != null && paidByProjectId.has(Number(p.id))) {
        computedFromBills = paidByProjectId.get(Number(p.id)) || 0;
      } else if (p.project_name) {
        const key = `${cid}::${String(p.project_name).trim().toLowerCase()}`;
        computedFromBills = paidByClientAndName.get(key) || 0;
      } else if (p.service_id != null) {
        const skey = `${cid}::${Number(p.service_id)}`;
        computedFromBills = paidByClientAndService.get(skey) || 0;
      }
      const paid = Math.max(computedFromBills, Number(p.paid_amount ?? 0) || 0);
      const pending = Math.max(0, quoted - paid);
      const explicit = (p.status || '').toString().trim();
      let status: 'Full Paid' | 'Partial Paid' | 'Unpaid' = 'Unpaid';
      if (explicit === 'Full Paid' || explicit === 'Paid' || (quoted > 0 && paid >= quoted)) {
        status = 'Full Paid';
      } else if (explicit === 'Partial Paid' || (paid > 0 && paid < quoted)) {
        status = 'Partial Paid';
      }

      g.projects.push({
        ...p,
        _quoted: quoted,
        _paid: paid,
        _pending: pending,
        _status: status,
        _severity: this.getStatusSeverity(status),
      });
      g.totalQuoted += quoted;
      g.totalPaid += paid;
      g.totalPending += pending;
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
      g.overallSeverity = this.getStatusSeverity(g.overallStatus);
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
        g.projects.some((p: any) => (p.payment_plan || 'one_time').toLowerCase() === this.frequencyFilter)
      );
    }

    if (this.billingFilter === 'pending') {
      groups = groups.filter((g) => g.totalPending > 0 || g.overallStatus === 'Unpaid');
    } else if (this.billingFilter === 'partial') {
      groups = groups.filter((g) => g.overallStatus === 'Partial Paid');
    } else if (this.billingFilter === 'paid') {
      groups = groups.filter((g) => g.overallStatus === 'Full Paid');
    } else if (this.billingFilter === 'overdue') {
      groups = groups.filter((g) => g.billings.some((b: any) => (b.status || '').toLowerCase() === 'overdue'));
    }

    this.clientGroups = groups;
  }
}
