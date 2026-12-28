import { Component, OnInit, OnDestroy, inject, ChangeDetectorRef, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { forkJoin, Subscription } from 'rxjs';
import { DialogModule } from 'primeng/dialog';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { InputMaskModule } from 'primeng/inputmask';
import { InputNumberModule } from 'primeng/inputnumber';
import { SelectModule } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ApiService } from '../../services/api.service';
import { SearchService } from '../../services/search.service';
import { formatDateDDMMYYYY } from '../../shared/date-format';
import { InrPipe, formatINR } from '../../shared/currency-format';
import {
  extractIndianPhoneDigits,
  formatIndianPhoneDisplay,
  formatPhoneForMask,
  getCapitalizationError,
} from '../../shared/validation';
import { DateInputComponent } from '../../shared/date-input.component';
import { AutoSetBadgeComponent } from '../../shared/auto-set-badge.component';

@Component({
  selector: 'app-clients',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    DialogModule,
    ButtonModule,
    InputTextModule,
    InputMaskModule,
    InputNumberModule,
    SelectModule,
    TableModule,
    TagModule,
    InrPipe,
    DateInputComponent,
    AutoSetBadgeComponent,
  ],
  templateUrl: './clients.component.html',
  styleUrl: './clients.component.scss',
})
export class ClientsComponent implements OnInit, OnDestroy {
  private api = inject(ApiService);
  private searchService = inject(SearchService);
  private route = inject(ActivatedRoute);
  private cdr = inject(ChangeDetectorRef);
  private messageService = inject(MessageService);
  private confirmationService = inject(ConfirmationService);
  private searchSub?: Subscription;
  private querySub?: Subscription;
  private pendingSelectClientId: number | null = null;
  private pendingSelectProjectId: number | null = null;

  @Input() searchQuery = '';
  localSearch = '';

  // PrimeNG Toolbar Controls
  dueFilter: 'all' | 'due' | 'clear' = 'all';
  sortOption: 'pinned' | 'name_asc' | 'name_desc' | 'due_desc' | 'due_asc' = 'pinned';

  dueFilterOptions = [
    { label: 'All Clients', value: 'all' },
    { label: 'With Due Balance', value: 'due' },
    { label: 'No Due (₹0.00)', value: 'clear' },
  ];

  sortSelectOptions = [
    { label: 'Default Order', value: 'pinned' },
    { label: 'Name (A–Z)', value: 'name_asc' },
    { label: 'Name (Z–A)', value: 'name_desc' },
    { label: 'Due: High to Low', value: 'due_desc' },
    { label: 'Due: Low to High', value: 'due_asc' },
  ];

  frequencyOptions = [
    { label: 'All Frequencies', value: 'all' },
    { label: 'Monthly', value: 'monthly' },
    { label: 'Yearly', value: 'yearly' },
    { label: 'One Time', value: 'one_time' },
    { label: 'Custom', value: 'custom' },
  ];

  billingFrequencyOptions = [
    { label: 'One Time', value: 'one_time' },
    { label: 'Monthly', value: 'monthly' },
    { label: 'Yearly', value: 'yearly' },
    { label: 'Custom', value: 'custom' },
  ];

  projectFrequencyOptions = [
    { label: 'One Time', value: 'one_time' },
    { label: 'Monthly', value: 'monthly' },
    { label: 'Yearly', value: 'yearly' },
  ];

  billingStatusOptions = [
    { label: 'Unpaid', value: 'Unpaid' },
    { label: 'Partial Paid', value: 'Partial Paid' },
    { label: 'Full Paid', value: 'Full Paid' },
  ];

  clients: any[] = [];
  allProjects: any[] = [];
  allBillings: any[] = [];
  displayedClients: any[] = [];
  isLoadingClients = false;

  // Cached selected-client derived state (prevents lag on mousemove/hover)
  clientTotalQuoted = 0;
  clientTotalPaid = 0;
  clientTotalDue = 0;
  sortedClientProjects: any[] = [];
  filteredBillingProjects: any[] = [];
  staffSelectOptions: any[] = [{ id: null, name: 'Unassigned' }];
  private projectHistoryMap = new Map<number, any[]>();
  private projectMissedLabelsMap = new Map<number, string[]>();
  private projectMetaMap = new Map<number, any>();

  // Add / Edit Client Modal
  showClientModal = false;
  editingClientId: number | null = null;
  formError = '';
  clientNameError = '';
  isSubmitting = false;
  private nameRegex = /^[\p{L}\s.'-]+$/u;
  private emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  newClient = {
    name: '',
    contact_person: '',
    company_name: '',
    phone: '',
    email: '',
    gst: '',
    notes: '',
  };

  // Salesforce-Style Client Record Detail
  selectedClientId: number | null = null;
  selectedClientHistory: any = null;
  isLoadingDetail = false;
  activeDetailTab: 'details' | 'projects' | 'billing' = 'details';

  // Client Details Inline Edit
  isEditingClientDetails = false;
  isSavingClientDetails = false;
  clientDetailsError = '';
  clientDetailsNameError = '';
  clientDetailsForm: any = {
    name: '',
    contact_person: '',
    company_name: '',
    phone: '',
    email: '',
    gst_number: '',
    notes: '',
  };

  // Projects Tab
  servicesList: any[] = [];
  staffList: any[] = [];
  expandedProjectAccordionId: number | null = null;
  inlineEditingProjectId: number | null = null;
  inlineProjectNameError = '';
  inlineProjectForm: any = {};
  showAddProjectModal = false;
  editingProjectId: number | null = null;
  projectFormError = '';
  projectNameError = '';
  isSavingProject = false;
  projectForm: any = this.getEmptyProjectForm();

  // Billing Tab
  billingSearch = '';
  billingFrequencyFilter: 'all' | 'monthly' | 'yearly' | 'one_time' | 'custom' = 'all';
  expandedBillingProjectId: number | null = null;
  editingBillingProject: any = null;
  billingEditForm: any = {
    total_price_quoted: '',
    frequency: 'monthly',
    status: 'Unpaid',
    billing_date: '',
    renewal_date: '',
    notes: '',
  };

  editingPaymentEntry: any = null;
  paymentEntryForm: any = {
    total_price_quoted: '',
    amount: '',
    frequency: 'monthly',
    billing_date: '',
    renewal_date: '',
    notes: '',
  };
  isSavingPayment = false;
  paymentAmountError = '';
  billingEditAutoStart = false;
  billingEditAutoDue = false;
  paymentAutoStart = false;
  paymentAutoDue = false;

  private readonly monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  ngOnInit(): void {
    this.searchSub = this.searchService.query$.subscribe((q) => {
      this.searchQuery = q;
      this.rebuildDisplayedClients();
      this.cdr.markForCheck();
    });
    this.querySub = this.route.queryParams.subscribe((params) => {
      // Do NOT filter out other clients when coming from global search; pin matches to top instead
      const targetTab = params['tab'];
      if (targetTab === 'details' || targetTab === 'projects' || targetTab === 'billing') {
        this.activeDetailTab = targetTab;
      }
      if (params['clientId']) {
        const cid = Number(params['clientId']);
        const pid = params['projectId'] ? Number(params['projectId']) : null;
        if (!isNaN(cid)) {
          this.pendingSelectClientId = cid;
          this.pendingSelectProjectId = pid && !isNaN(pid) ? pid : null;
          if (this.clients.length) {
            const match = this.clients.find((c) => Number(c.id) === cid);
            if (match) {
              if (this.selectedClientId !== cid) {
                this.selectedClientId = cid;
                this.loadClientDetail(cid);
              }
              if (this.pendingSelectProjectId) {
                this.expandedProjectAccordionId = this.pendingSelectProjectId;
                this.expandedBillingProjectId = this.pendingSelectProjectId;
              }
              this.pendingSelectClientId = null;
              this.pendingSelectProjectId = null;
            }
          }
        }
      }
      this.cdr.markForCheck();
    });
    this.loadClients();
    this.ensureProjectDropdownsLoaded();
  }

  ngOnDestroy(): void {
    this.searchSub?.unsubscribe();
    this.querySub?.unsubscribe();
  }

  trackById(_index: number, item: any): any {
    return item?.id ?? _index;
  }

  trackByHistoryRow(index: number, row: any): any {
    if (row?.isMissedPlaceholder) return `missed-${row.expectedDueDate || index}`;
    return row?.id ?? index;
  }

  loadClients(): void {
    this.isLoadingClients = true;
    forkJoin({
      clients: this.api.getClients(),
      projects: this.api.getProjects(),
      billings: this.api.getBillings(),
    }).subscribe({
      next: ({ clients, projects, billings }: any) => {
        this.clients = Array.isArray(clients) ? clients : (clients?.data || []);
        this.allProjects = Array.isArray(projects) ? projects : (projects?.data || []);
        this.allBillings = Array.isArray(billings) ? billings : (billings?.data || []);
        this.rebuildDisplayedClients();
        this.isLoadingClients = false;
        if (this.pendingSelectClientId) {
          const cid = this.pendingSelectClientId;
          const pid = this.pendingSelectProjectId;
          this.pendingSelectClientId = null;
          this.pendingSelectProjectId = null;
          this.selectedClientId = cid;
          if (pid) {
            this.expandedProjectAccordionId = pid;
            this.expandedBillingProjectId = pid;
          }
          this.loadClientDetail(cid);
        }
        this.cdr.markForCheck();
      },
      error: () => {
        this.api.getClients().subscribe({
          next: (res) => {
            this.clients = Array.isArray(res) ? res : [];
            this.rebuildDisplayedClients();
            this.isLoadingClients = false;
            this.cdr.markForCheck();
          },
          error: () => {
            this.isLoadingClients = false;
            this.cdr.markForCheck();
          },
        });
      },
    });
  }

  private matchesQuery(c: any, q: string): boolean {
    if (!q) return false;
    return [c.name, c.company_name, c.phone, c.email, c.gst_number, c.gst, c.notes].some((v) =>
      (v || '').toString().toLowerCase().includes(q)
    );
  }

  /**
   * Cached computation of displayedClients so PrimeNG p-table receives a STABLE
   * array reference across change-detection cycles (eliminates lag & missed clicks).
   */
  rebuildDisplayedClients(): void {
    const globalQ = (this.searchQuery || '').trim().toLowerCase();
    const localQ = (this.localSearch || '').trim().toLowerCase();

    // O(N) lookup maps instead of O(N*M) nested filtering per client
    const quotedByClient = new Map<number, number>();
    for (const p of this.allProjects) {
      const cid = Number(p.client_id || p.client?.id);
      if (!cid) continue;
      const amt = Number(p.total_price_quoted ?? p.total_cost ?? p.price ?? 0) || 0;
      quotedByClient.set(cid, (quotedByClient.get(cid) || 0) + amt);
    }

    const paidByClient = new Map<number, number>();
    const unpaidByClient = new Map<number, number>();
    for (const b of this.allBillings) {
      const cid = Number(b.client_id || b.client?.id);
      if (!cid) continue;
      if (this.isPaidBillingStatus(b.status)) {
        paidByClient.set(cid, (paidByClient.get(cid) || 0) + (Number(b.amount) || 0));
      } else {
        unpaidByClient.set(cid, (unpaidByClient.get(cid) || 0) + (Number(b.balance_due ?? b.amount ?? 0) || 0));
      }
    }

    let list = this.clients.map((c) => {
      const cid = Number(c.id);
      let due: number;
      if (this.selectedClientHistory && Number(this.selectedClientHistory.id) === cid) {
        due = this.clientTotalDue;
      } else {
        const totalQuoted = quotedByClient.get(cid) || 0;
        const totalPaid = paidByClient.get(cid) || 0;
        due = totalQuoted > 0 ? Math.max(0, totalQuoted - totalPaid) : Math.max(0, unpaidByClient.get(cid) || 0);
      }
      return {
        ...c,
        _dueAmount: due,
        _isPinnedMatch: !!globalQ && this.matchesQuery(c, globalQ),
        _initials: this.getClientInitials(c.name),
        _formattedPhone: this.formatPhone(c.phone),
      };
    });

    if (localQ) {
      list = list.filter((c) => this.matchesQuery(c, localQ));
    }

    if (this.dueFilter === 'due') {
      list = list.filter((c) => c._dueAmount > 0);
    } else if (this.dueFilter === 'clear') {
      list = list.filter((c) => c._dueAmount === 0);
    }

    list.sort((a, b) => {
      if (globalQ && a._isPinnedMatch !== b._isPinnedMatch) {
        return a._isPinnedMatch ? -1 : 1;
      }
      if (this.sortOption === 'name_asc') {
        return String(a.name || '').localeCompare(String(b.name || ''));
      }
      if (this.sortOption === 'name_desc') {
        return String(b.name || '').localeCompare(String(a.name || ''));
      }
      if (this.sortOption === 'due_desc') {
        return b._dueAmount - a._dueAmount;
      }
      if (this.sortOption === 'due_asc') {
        return a._dueAmount - b._dueAmount;
      }
      return 0;
    });

    this.displayedClients = list;
  }

  getCachedProjectMeta(p: any): any {
    return this.projectMetaMap.get(Number(p?.id)) || {};
  }

  getCachedMissedLabels(p: any): string[] {
    return this.projectMissedLabelsMap.get(Number(p?.id)) || [];
  }

  getCachedHistory(p: any): any[] {
    return this.projectHistoryMap.get(Number(p?.id)) || [];
  }

  rebuildSelectedClientView(): void {
    const rawProjects = this.selectedClientHistory?.projects || [];
    const sorted = [...rawProjects].sort((a: any, b: any) => (b.id || 0) - (a.id || 0));

    let totalQuoted = 0;
    let totalPaid = 0;
    this.projectHistoryMap.clear();
    this.projectMissedLabelsMap.clear();
    this.projectMetaMap.clear();

    for (const p of sorted) {
      const pid = Number(p.id);
      const quoted = this.getProjectQuoted(p);
      const paid = this.getProjectPaid(p);
      const remaining = Math.max(0, quoted - paid);
      const freq = this.normalizeFrequency(this.getProjectFrequency(p));
      const freqLabel = this.getFrequencyLabel(freq);
      const status = this.getProjectBillingStatus(p);
      const historyRows = this.getPaymentHistoryWithMissed(p).map((row: any) => {
        if (row.isMissedPlaceholder) {
          return {
            ...row,
            _formattedDueDate: this.formatDateDDMMMYYYY(row.expectedDueDate),
          };
        }
        return {
          ...row,
          _displayDate: this.formatDateDDMMMYYYY(row.paid_at || row.billing_date),
          _autoDate: this.isPaymentAutoDate(row, p),
          _freqLabel: this.getFrequencyLabel(row.frequency || freq),
          _monthInfo: this.getPaymentMonthInfo(row, p),
        };
      });
      const missedLabels = this.getMissedMonthlyLabels(p);
      const realPaymentCount = historyRows.filter((r: any) => !r.isMissedPlaceholder).length;
      const canAddPayment = freq !== 'one_time' || (paid <= 0 && realPaymentCount === 0);

      this.projectHistoryMap.set(pid, historyRows);
      this.projectMissedLabelsMap.set(pid, missedLabels);
      this.projectMetaMap.set(pid, {
        serviceType: this.getProjectServiceType(p),
        staffName: this.getProjectStaffName(p),
        startDateLabel: this.formatDateDDMMMYYYY(p.start_date),
        dueDateLabel: this.formatDateDDMMMYYYY(p.end_date || p.due_date || p.renewal_date),
        quoted,
        paid,
        remaining,
        frequency: freq,
        frequencyLabel: freqLabel,
        billingStatus: status,
        statusClass: this.getStatusBadgeClass(status),
        autoStartDate: this.isProjectAutoStartDate(p),
        autoDueDate: this.isProjectAutoDueDate(p),
        canAddPayment,
      });

      totalQuoted += quoted;
      totalPaid += paid;
    }

    this.clientTotalQuoted = totalQuoted;
    this.clientTotalPaid = totalPaid;
    this.clientTotalDue = Math.max(0, totalQuoted - totalPaid);
    this.sortedClientProjects = sorted;
    this.rebuildFilteredBillingProjects();
    this.rebuildDisplayedClients();
  }

  rebuildFilteredBillingProjects(): void {
    const q = (this.billingSearch || '').trim().toLowerCase();
    this.filteredBillingProjects = this.sortedClientProjects.filter((p: any) => {
      const meta = this.projectMetaMap.get(Number(p.id)) || {};
      if (this.billingFrequencyFilter !== 'all' && meta.frequency !== this.billingFrequencyFilter) {
        return false;
      }
      if (!q) return true;
      return (
        (p.project_name || '').toLowerCase().includes(q) ||
        (meta.serviceType || '').toLowerCase().includes(q) ||
        (meta.frequencyLabel || '').toLowerCase().includes(q) ||
        (meta.billingStatus || '').toLowerCase().includes(q)
      );
    });
  }

  formatPhone(raw: string | null | undefined): string {
    return formatIndianPhoneDisplay(raw);
  }

  getClientInitials(name: string): string {
    const clean = (name || 'C').trim();
    if (!clean) return 'C';
    const parts = clean.split(/\s+/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return clean.slice(0, 2).toUpperCase();
  }

  getClientDueAmount(c: any): number {
    if (this.selectedClientHistory && this.selectedClientHistory.id === c.id) {
      return this.clientTotalDue;
    }
    const clientProjects = this.allProjects.filter((p: any) => Number(p.client_id || p.client?.id) === Number(c.id));
    const clientBillings = this.allBillings.filter((b: any) => Number(b.client_id || b.client?.id) === Number(c.id));
    const totalQuoted = clientProjects.reduce(
      (sum: number, p: any) => sum + (Number(p.total_price_quoted ?? p.total_cost ?? p.price ?? 0) || 0),
      0
    );
    const totalPaid = clientBillings
      .filter((b: any) => this.isPaidBillingStatus(b.status))
      .reduce((sum: number, b: any) => sum + (Number(b.amount) || 0), 0);
    if (totalQuoted > 0) {
      return Math.max(0, totalQuoted - totalPaid);
    }
    const unpaidBills = clientBillings
      .filter((b: any) => !this.isPaidBillingStatus(b.status))
      .reduce((sum: number, b: any) => sum + (Number(b.balance_due ?? b.amount ?? 0) || 0), 0);
    return Math.max(0, unpaidBills);
  }

  selectClientRow(client: any, event?: Event): void {
    event?.stopPropagation();
    if (this.selectedClientId === client.id) {
      this.closeClientDetail();
      return;
    }
    this.selectedClientId = client.id;
    this.activeDetailTab = 'details';
    this.isEditingClientDetails = false;
    this.inlineEditingProjectId = null;
    this.expandedProjectAccordionId = null;
    this.expandedBillingProjectId = null;
    this.loadClientDetail(client.id);
  }

  closeClientDetail(): void {
    this.selectedClientId = null;
    this.selectedClientHistory = null;
    this.sortedClientProjects = [];
    this.filteredBillingProjects = [];
    this.projectHistoryMap.clear();
    this.projectMissedLabelsMap.clear();
    this.projectMetaMap.clear();
    this.clientTotalQuoted = 0;
    this.clientTotalPaid = 0;
    this.clientTotalDue = 0;
    this.isEditingClientDetails = false;
    this.inlineEditingProjectId = null;
  }

  loadClientDetail(id: number): void {
    this.isLoadingDetail = true;
    this.ensureProjectDropdownsLoaded();
    this.api.getClient(id).subscribe({
      next: (res) => {
        this.selectedClientHistory = res;
        this.isLoadingDetail = false;
        this.syncClientDetailsForm();
        this.rebuildSelectedClientView();
        this.cdr.markForCheck();
      },
      error: () => {
        this.isLoadingDetail = false;
        this.messageService.add({ severity: 'error', summary: 'Error', detail: 'Could not load client details.' });
        this.cdr.markForCheck();
      },
    });
  }

  syncClientDetailsForm(): void {
    const c = this.selectedClientHistory || {};
    this.clientDetailsForm = {
      name: c.name || '',
      contact_person: c.contact_person || c.name || '',
      company_name: c.company_name || '',
      phone: formatPhoneForMask(c.phone),
      email: c.email || '',
      gst_number: c.gst_number || c.gst || '',
      notes: c.notes || '',
    };
  }

  startEditClientDetails(): void {
    this.clientDetailsError = '';
    this.clientDetailsNameError = '';
    this.syncClientDetailsForm();
    this.isEditingClientDetails = true;
  }

  cancelEditClientDetails(): void {
    this.clientDetailsError = '';
    this.clientDetailsNameError = '';
    this.isEditingClientDetails = false;
    this.syncClientDetailsForm();
  }

  saveClientDetails(): void {
    if (!this.selectedClientHistory?.id || this.isSavingClientDetails) return;
    this.clientDetailsError = '';
    this.clientDetailsNameError = '';

    const name = (this.clientDetailsForm.name || '').trim();
    const email = (this.clientDetailsForm.email || '').trim();
    const phoneDigits = extractIndianPhoneDigits(this.clientDetailsForm.phone);

    if (!name || !this.nameRegex.test(name)) {
      this.clientDetailsNameError = 'Client name can only contain letters and spaces.';
      this.clientDetailsError = this.clientDetailsNameError;
      return;
    }
    const capErr = getCapitalizationError(name, 'Client name');
    if (capErr) {
      this.clientDetailsNameError = capErr;
      this.clientDetailsError = capErr;
      return;
    }
    if (phoneDigits && !/^[6-9]\d{9}$/.test(phoneDigits)) {
      this.clientDetailsError = 'Enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.';
      return;
    }
    if (email && !this.emailRegex.test(email)) {
      this.clientDetailsError = 'Please enter a valid email address (e.g. name@gmail.com).';
      return;
    }

    const payload = {
      name,
      company_name: this.clientDetailsForm.company_name?.trim() || null,
      phone: phoneDigits ? `+91${phoneDigits}` : null,
      email: email || null,
      gst_number: (this.clientDetailsForm.gst_number || '').trim().toUpperCase() || null,
      notes: this.clientDetailsForm.notes?.trim() || null,
    };

    this.isSavingClientDetails = true;
    this.api.updateClient(this.selectedClientHistory.id, payload).subscribe({
      next: (res) => {
        this.isSavingClientDetails = false;
        this.isEditingClientDetails = false;
        this.selectedClientHistory = {
          ...res,
          contact_person: this.clientDetailsForm.contact_person?.trim() || res.name,
        };
        this.syncClientDetailsForm();
        this.clients = this.clients.map((c) => (c.id === res.id ? { ...c, ...res } : c));
        this.rebuildDisplayedClients();
        this.api.logActivity({
          module: 'clients',
          action_type: 'Client Updated',
          description: `Updated details for client "${res.name}"`,
        });
        this.messageService.add({ severity: 'success', summary: 'Updated', detail: 'Client details saved successfully.' });
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.isSavingClientDetails = false;
        this.clientDetailsError = this.extractApiError(err);
        this.messageService.add({ severity: 'error', summary: 'Error', detail: this.clientDetailsError });
        this.cdr.markForCheck();
      },
    });
  }

  // =========================================================
  // Add / Edit Client Modal
  // =========================================================
  openClientModal(): void {
    this.editingClientId = null;
    this.formError = '';
    this.clientNameError = '';
    this.newClient = { name: '', contact_person: '', company_name: '', phone: '', email: '', gst: '', notes: '' };
    this.showClientModal = true;
  }

  openEditClient(client: any): void {
    this.editingClientId = client.id;
    this.formError = '';
    this.clientNameError = '';
    this.newClient = {
      name: client.name || '',
      contact_person: client.contact_person || client.name || '',
      company_name: client.company_name || '',
      phone: formatPhoneForMask(client.phone),
      email: client.email || '',
      gst: client.gst_number || client.gst || '',
      notes: client.notes || '',
    };
    this.showClientModal = true;
  }

  saveClient(): void {
    this.formError = '';
    this.clientNameError = '';
    const name = (this.newClient.name || '').trim();
    const emailVal = (this.newClient.email || '').trim();
    const phoneDigits = extractIndianPhoneDigits(this.newClient.phone);

    if (!name || !this.nameRegex.test(name)) {
      this.clientNameError = 'Client name can only contain letters and spaces.';
      this.formError = this.clientNameError;
      return;
    }
    const capErr = getCapitalizationError(name, 'Client name');
    if (capErr) {
      this.clientNameError = capErr;
      this.formError = capErr;
      return;
    }
    if (phoneDigits && !/^[6-9]\d{9}$/.test(phoneDigits)) {
      this.formError = 'Enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.';
      return;
    }
    if (emailVal) {
      if (!this.emailRegex.test(emailVal)) {
        this.formError = 'Please enter a valid email address (e.g. name@gmail.com).';
        return;
      }
      if (/@\d+gmail\.com$/i.test(emailVal) || /@gmai\.com$/i.test(emailVal) || /@gmial\.com$/i.test(emailVal)) {
        this.formError = 'Invalid Gmail domain detected. Did you mean @gmail.com?';
        return;
      }
      this.newClient.email = emailVal;
    }

    const payload = {
      name,
      company_name: this.newClient.company_name?.trim() || null,
      phone: phoneDigits ? `+91${phoneDigits}` : null,
      email: emailVal || null,
      gst_number: (this.newClient.gst || '').trim().toUpperCase() || null,
      notes: this.newClient.notes?.trim() || null,
    };

    this.isSubmitting = true;
    const req$ = this.editingClientId
      ? this.api.updateClient(this.editingClientId, payload)
      : this.api.createClient(payload);

    req$.subscribe({
      next: () => {
        this.isSubmitting = false;
        this.showClientModal = false;
        const editedId = this.editingClientId;
        this.editingClientId = null;
        this.api.logActivity({
          module: 'clients',
          action_type: editedId ? 'Client Updated' : 'Client Added',
          description: `${editedId ? 'Updated' : 'Added'} client "${payload.name}"`,
        });
        this.messageService.add({ severity: 'success', summary: 'Saved', detail: 'Client saved successfully.' });
        this.loadClients();
        if (editedId && this.selectedClientId === editedId) {
          this.loadClientDetail(editedId);
        }
      },
      error: (err: any) => {
        this.isSubmitting = false;
        this.formError = this.extractApiError(err);
        this.messageService.add({ severity: 'error', summary: 'Error', detail: this.formError });
      },
    });
  }

  deleteClient(id: number, event?: Event): void {
    event?.stopPropagation();
    const target = this.clients?.find((c: any) => c.id === id);
    const label = target?.name ? `"${target.name}"` : 'this client';
    this.confirmationService.confirm({
      header: 'Delete Client',
      message: `Are you sure you want to delete ${label}? This action cannot be undone.`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Delete',
      rejectLabel: 'Cancel',
      accept: () => {
        this.api.deleteClient(id).subscribe({
          next: () => {
            this.api.logActivity({
              module: 'clients',
              action_type: 'Client Deleted',
              description: `Deleted client ${label}`,
            });
            this.messageService.add({ severity: 'info', summary: 'Deleted', detail: 'Client deleted' });
            if (this.selectedClientId === id) {
              this.closeClientDetail();
            }
            this.loadClients();
          },
        });
      },
    });
  }

  private extractApiError(err: any): string {
    const errors = err?.error?.errors;
    if (errors && typeof errors === 'object') {
      const firstKey = Object.keys(errors)[0];
      if (firstKey && Array.isArray(errors[firstKey]) && errors[firstKey].length) {
        return errors[firstKey][0];
      }
    }
    return err?.error?.message || 'Could not save client. Please check the fields.';
  }

  // =========================================================
  // Client 360 Totals & Formatting (cached via rebuildSelectedClientView)
  // =========================================================
  formatDateDDMMMYYYY(dateStr: any): string {
    return formatDateDDMMYYYY(dateStr);
  }

  // =========================================================
  // Projects Tab (Collapsible Accordion + Add/Edit)
  // =========================================================
  ensureProjectDropdownsLoaded(): void {
    if (!this.servicesList.length) {
      this.api.getServices().subscribe({
        next: (res: any) => {
          this.servicesList = Array.isArray(res) ? res : (res?.data || []);
          if (this.selectedClientHistory) this.rebuildSelectedClientView();
          this.cdr.markForCheck();
        },
      });
    }
    if (!this.staffList.length) {
      this.api.getStaff().subscribe({
        next: (res: any) => {
          this.staffList = Array.isArray(res) ? res : (res?.data || []);
          this.staffSelectOptions = [{ id: null, name: 'Unassigned' }, ...this.staffList];
          if (this.selectedClientHistory) this.rebuildSelectedClientView();
          this.cdr.markForCheck();
        },
      });
    }
  }

  toggleProjectAccordion(p: any): void {
    if (this.expandedProjectAccordionId === p.id) {
      this.expandedProjectAccordionId = null;
      if (this.inlineEditingProjectId === p.id) {
        this.inlineEditingProjectId = null;
      }
    } else {
      this.expandedProjectAccordionId = p.id;
    }
  }

  startInlineEditProject(p: any, event?: Event): void {
    event?.stopPropagation();
    this.ensureProjectDropdownsLoaded();
    this.inlineProjectNameError = '';
    this.expandedProjectAccordionId = p.id;
    this.inlineEditingProjectId = p.id;
    this.inlineProjectForm = {
      project_name: p.project_name || '',
      service_id: p.service_id || p.service?.id || null,
      staff_id: p.staff_id || p.staff?.id || null,
      start_date: p.start_date ? String(p.start_date).slice(0, 10) : '',
      end_date: (p.end_date || p.due_date) ? String(p.end_date || p.due_date).slice(0, 10) : '',
      project_notes: p.project_notes || '',
    };
  }

  cancelInlineEditProject(): void {
    this.inlineProjectNameError = '';
    this.inlineEditingProjectId = null;
  }

  saveInlineProject(p: any): void {
    if (!this.selectedClientHistory?.id || this.isSavingProject) return;
    this.inlineProjectNameError = '';
    const pname = (this.inlineProjectForm.project_name || '').trim();
    if (!pname) {
      this.inlineProjectNameError = 'Project name is required.';
      this.messageService.add({ severity: 'warn', summary: 'Required', detail: 'Project name is required.' });
      return;
    }
    const capErr = getCapitalizationError(pname, 'Project name');
    if (capErr) {
      this.inlineProjectNameError = capErr;
      this.messageService.add({ severity: 'error', summary: 'Validation Error', detail: capErr });
      return;
    }
    if (!this.inlineProjectForm.service_id) {
      this.messageService.add({ severity: 'warn', summary: 'Required', detail: 'Please select a service.' });
      return;
    }
    if (
      this.inlineProjectForm.start_date &&
      this.inlineProjectForm.end_date &&
      this.inlineProjectForm.end_date < this.inlineProjectForm.start_date
    ) {
      this.messageService.add({ severity: 'warn', summary: 'Invalid Dates', detail: 'Due date must be on or after start date.' });
      return;
    }

    const payload = {
      client_id: this.selectedClientHistory.id,
      project_name: pname,
      service_id: Number(this.inlineProjectForm.service_id),
      staff_id: this.inlineProjectForm.staff_id ? Number(this.inlineProjectForm.staff_id) : null,
      start_date: this.inlineProjectForm.start_date || null,
      end_date: this.inlineProjectForm.end_date || null,
      project_notes: this.inlineProjectForm.project_notes || null,
    };

    this.isSavingProject = true;
    this.api.updateProject(p.id, payload).subscribe({
      next: (res: any) => {
        const saved = res?.data || res;
        const serviceObj = this.servicesList.find((s) => Number(s.id) === Number(payload.service_id)) || p.service;
        const staffObj = this.staffList.find((st) => Number(st.id) === Number(payload.staff_id)) || null;
        const merged = { ...p, ...payload, ...saved, service: saved?.service || serviceObj, staff: saved?.staff || staffObj };
        this.selectedClientHistory.projects = this.selectedClientHistory.projects.map((x: any) =>
          x.id === p.id ? merged : x
        );
        this.allProjects = this.allProjects.map((x: any) => (x.id === p.id ? { ...x, ...merged } : x));
        this.rebuildSelectedClientView();
        this.isSavingProject = false;
        this.inlineEditingProjectId = null;
        this.api.logActivity({
          module: 'projects',
          action_type: 'Project Updated',
          description: `Updated project "${merged.project_name}" for ${this.selectedClientHistory?.name || 'client'}`,
        });
        this.messageService.add({ severity: 'success', summary: 'Updated', detail: 'Project updated.' });
        this.cdr.markForCheck();
      },
      error: (err: any) => {
        this.isSavingProject = false;
        this.messageService.add({ severity: 'error', summary: 'Error', detail: this.extractApiError(err) });
        this.cdr.markForCheck();
      },
    });
  }

  getEmptyProjectForm() {
    return {
      project_name: '',
      service_id: null,
      staff_id: null,
      frequency: 'one_time',
      total_price_quoted: null as number | null,
      start_date: '',
      end_date: '',
      project_notes: '',
    };
  }

  openAddProjectModal(): void {
    this.ensureProjectDropdownsLoaded();
    this.editingProjectId = null;
    this.projectForm = this.getEmptyProjectForm();
    this.projectFormError = '';
    this.projectNameError = '';
    this.showAddProjectModal = true;
  }

  saveNewProject(): void {
    this.projectFormError = '';
    this.projectNameError = '';
    if (!this.selectedClientHistory?.id || this.isSavingProject) return;
    const pname = (this.projectForm.project_name || '').trim();
    if (!pname) {
      this.projectNameError = 'Project name is required.';
      this.projectFormError = this.projectNameError;
      return;
    }
    const capErr = getCapitalizationError(pname, 'Project name');
    if (capErr) {
      this.projectNameError = capErr;
      this.projectFormError = capErr;
      return;
    }
    if (!this.projectForm.service_id) {
      this.projectFormError = 'Please select a service.';
      return;
    }
    if (this.projectForm.start_date && this.projectForm.end_date && this.projectForm.end_date < this.projectForm.start_date) {
      this.projectFormError = 'Due date must be on or after start date.';
      return;
    }

    const freq = this.projectForm.frequency || 'one_time';
    const quoted = Number(this.projectForm.total_price_quoted ?? 0) || 0;
    const payload = {
      client_id: this.selectedClientHistory.id,
      project_name: pname,
      service_id: Number(this.projectForm.service_id),
      staff_id: this.projectForm.staff_id ? Number(this.projectForm.staff_id) : null,
      payment_plan: freq,
      frequency: freq,
      price: 0,
      total_price_quoted: quoted,
      start_date: this.projectForm.start_date || null,
      end_date: this.projectForm.end_date || null,
      project_notes: this.projectForm.project_notes || null,
    };

    this.isSavingProject = true;
    this.api.createProject(payload).subscribe({
      next: (res: any) => {
        const saved = res?.data || res;
        const serviceObj = this.servicesList.find((s) => Number(s.id) === Number(payload.service_id)) || null;
        const staffObj = this.staffList.find((st) => Number(st.id) === Number(payload.staff_id)) || null;
        const merged = { ...payload, ...saved, service: saved?.service || serviceObj, staff: saved?.staff || staffObj };
        if (!this.selectedClientHistory.projects) this.selectedClientHistory.projects = [];
        this.selectedClientHistory.projects = [merged, ...this.selectedClientHistory.projects];
        this.allProjects = [merged, ...this.allProjects];
        this.rebuildSelectedClientView();
        this.isSavingProject = false;
        this.showAddProjectModal = false;
        this.expandedProjectAccordionId = merged.id;
        this.api.logActivity({
          module: 'projects',
          action_type: 'Project Added',
          description: `Added project "${merged.project_name}" for ${this.selectedClientHistory?.name || 'client'}`,
        });
        this.messageService.add({ severity: 'success', summary: 'Saved', detail: 'Project added and synced to Billing.' });
        this.cdr.markForCheck();
      },
      error: (err: any) => {
        this.isSavingProject = false;
        this.projectFormError = this.extractApiError(err);
        this.cdr.markForCheck();
      },
    });
  }

  deleteClientProject(p: any, event?: Event): void {
    event?.stopPropagation();
    const name = p.project_name || 'Project #' + p.id;
    this.confirmationService.confirm({
      header: 'Delete Project',
      message: `Are you sure you want to delete "${name}"?`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Delete',
      rejectLabel: 'Cancel',
      accept: () => {
        this.api.deleteProject(p.id).subscribe({
          next: () => {
            if (this.selectedClientHistory?.projects) {
              this.selectedClientHistory.projects = this.selectedClientHistory.projects.filter((x: any) => x.id !== p.id);
            }
            this.allProjects = this.allProjects.filter((x: any) => x.id !== p.id);
            this.rebuildSelectedClientView();
            this.api.logActivity({
              module: 'projects',
              action_type: 'Project Deleted',
              description: `Deleted project "${name}" for ${this.selectedClientHistory?.name || 'client'}`,
            });
            this.messageService.add({ severity: 'success', summary: 'Deleted', detail: `"${name}" deleted.` });
            this.cdr.markForCheck();
          },
          error: (err: any) => {
            this.messageService.add({ severity: 'error', summary: 'Error', detail: err?.error?.message || 'Failed to delete project.' });
          },
        });
      },
    });
  }

  getProjectServiceType(p: any): string {
    const direct = p?.service?.service_name || p?.service?.name || p?.service_name || p?.service_type;
    if (direct) return direct;
    const serviceId = p?.service_id ?? p?.service?.id;
    if (serviceId != null && Array.isArray(this.servicesList)) {
      const match = this.servicesList.find((s: any) => Number(s.id) === Number(serviceId));
      if (match) return match.service_name || match.name || match.title || '-';
    }
    return 'Service';
  }

  getProjectStaffName(p: any): string {
    const direct = p?.staff?.name || p?.assigned_staff?.name || p?.staff_name;
    if (direct) return direct;
    const staffId = p?.staff_id ?? p?.staff?.id;
    if (staffId != null && Array.isArray(this.staffList)) {
      const match = this.staffList.find((st: any) => Number(st.id) === Number(staffId));
      if (match) return match.name || '-';
    }
    return 'Unassigned';
  }

  // =========================================================
  // Billing Tab (derived values cached in rebuildSelectedClientView)
  // =========================================================

  normalizeFrequency(raw: string): string {
    const f = (raw || '').toLowerCase().trim();
    if (f.includes('month')) return 'monthly';
    if (f.includes('year')) return 'yearly';
    if (f.includes('one')) return 'one_time';
    if (f.includes('custom')) return 'custom';
    return f || 'one_time';
  }

  getProjectFrequency(p: any): string {
    const bills = this.getBillingsForProject(p);
    const latestBill = bills?.[0];
    return latestBill?.frequency || p?.frequency || p?.billing_cycle || p?.payment_plan || 'one_time';
  }

  getProjectFrequencyLabel(p: any): string {
    const norm = this.normalizeFrequency(this.getProjectFrequency(p));
    if (norm === 'monthly') return 'Monthly';
    if (norm === 'yearly') return 'Yearly';
    if (norm === 'custom') return 'Custom';
    return 'One Time';
  }

  getFrequencyLabel(val: string): string {
    const norm = this.normalizeFrequency(val);
    if (norm === 'monthly') return 'Monthly';
    if (norm === 'yearly') return 'Yearly';
    if (norm === 'custom') return 'Custom';
    return 'One Time';
  }

  getBillingsForProject(p: any): any[] {
    const billings = this.selectedClientHistory?.billings || [];
    return billings
      .filter(
        (b: any) =>
          (b.project_id != null && p.id != null && Number(b.project_id) === Number(p.id)) ||
          (b.project_id == null &&
            p.service_id != null &&
            b.service_id != null &&
            Number(b.service_id) === Number(p.service_id) &&
            (!b.domain_or_project || !p.project_name || b.domain_or_project === p.project_name))
      )
      .sort((a: any, b: any) => {
        const da = new Date(a.paid_at || a.billing_date || a.renewal_date || 0).getTime();
        const db = new Date(b.paid_at || b.billing_date || b.renewal_date || 0).getTime();
        if (db !== da) return db - da;
        return (Number(b.id) || 0) - (Number(a.id) || 0);
      });
  }

  isPaidBillingStatus(status: string): boolean {
    const s = (status || '').toString().trim().toLowerCase();
    return ['paid', 'full paid', 'partial paid', 'advance'].includes(s);
  }

  getProjectQuoted(p: any): number {
    return Number(p?.total_price_quoted ?? p?.total_cost ?? p?.price ?? 0) || 0;
  }

  getProjectPaid(p: any): number {
    const bills = this.getBillingsForProject(p);
    return bills
      .filter((b: any) => this.isPaidBillingStatus(b.status))
      .reduce((sum: number, b: any) => sum + (Number(b.amount) || 0), 0);
  }

  getProjectRemaining(p: any): number {
    return Math.max(0, this.getProjectQuoted(p) - this.getProjectPaid(p));
  }

  getProjectBillingStatus(p: any): string {
    const explicit = (p?.status || '').toString().trim();
    if (explicit === 'Full Paid' || explicit === 'Paid') return 'Full Paid';
    if (explicit === 'Partial Paid') return 'Partial Paid';

    const bills = this.getBillingsForProject(p);
    const total = this.getProjectQuoted(p);
    const paid = this.getProjectPaid(p);
    if (total > 0 && paid >= total) return 'Full Paid';
    if (paid > 0 && paid < total) return 'Partial Paid';
    if (explicit === 'Unpaid') return 'Unpaid';
    if (bills.some((b: any) => (b.status || '').toLowerCase() === 'overdue')) return 'Unpaid';
    return 'Unpaid';
  }

  getStatusBadgeClass(status: string): string {
    const s = (status || '').toLowerCase();
    if (s === 'paid' || s === 'full paid') return 'badge-success';
    if (s === 'partial paid' || s === 'advance') return 'badge-warning';
    return 'badge-danger';
  }

  toggleBillingHistory(p: any): void {
    this.expandedBillingProjectId = this.expandedBillingProjectId === p.id ? null : p.id;
  }

  calcNextDueDate(startDate: string, freq?: string): string {
    if (!startDate) return '';
    const parts = startDate.slice(0, 10).split('-').map(Number);
    if (parts.length !== 3 || parts.some(isNaN)) return '';
    const [year, month, day] = parts;
    const f = this.normalizeFrequency(freq || '');

    if (f === 'monthly') {
      const targetMonthIndex = month - 1 + 1;
      const targetYear = year + Math.floor(targetMonthIndex / 12);
      const targetMonth = ((targetMonthIndex % 12) + 12) % 12;
      const maxDay = new Date(targetYear, targetMonth + 1, 0).getDate();
      const d = new Date(targetYear, targetMonth, Math.min(day, maxDay));
      d.setDate(d.getDate() - 1);
      return this.formatISODate(d);
    }

    if (f === 'yearly') {
      const maxDay = new Date(year + 1, month, 0).getDate();
      const d = new Date(year + 1, month - 1, Math.min(day, maxDay));
      d.setDate(d.getDate() - 1);
      return this.formatISODate(d);
    }

    if (f === 'one_time') {
      return startDate.slice(0, 10);
    }

    return '';
  }

  getPaymentMonthInfo(b: any, p: any): { label: string; isLate: boolean } | null {
    const freq = this.normalizeFrequency(b?.frequency || this.getProjectFrequency(p));
    if (freq !== 'monthly' || !b?.billing_date) return null;
    const billStr = String(b.billing_date).slice(0, 10);
    const parts = billStr.split('-').map(Number);
    if (parts.length < 2 || parts.some(isNaN)) return null;
    const [by, bm] = parts;
    const monthLabel = `${this.monthNames[bm - 1]} ${by}`;
    const billYM = by * 12 + (bm - 1);

    const paidStr = b.paid_at ? String(b.paid_at).slice(0, 10) : '';
    let isLate = false;
    if (paidStr) {
      const pParts = paidStr.split('-').map(Number);
      if (pParts.length >= 2 && !pParts.some(isNaN)) {
        const paidYM = pParts[0] * 12 + (pParts[1] - 1);
        if (paidYM > billYM) isLate = true;
      }
      if (!isLate && paidStr > billStr) {
        isLate = true;
      }
    }
    if (!isLate && b.renewal_date && paidStr && paidStr > String(b.renewal_date).slice(0, 10)) {
      isLate = true;
    }

    return {
      label: isLate ? `For: ${monthLabel} (Late)` : `For: ${monthLabel}`,
      isLate,
    };
  }

  getMissedMonths(p: any): Array<{ key: string; label: string; expectedDueDate: string }> {
    if (this.normalizeFrequency(this.getProjectFrequency(p)) !== 'monthly') return [];
    const bills = this.getBillingsForProject(p);
    const paidMonths = new Set<string>();
    let earliestYM: number | null = null;
    let latestPaymentYM: number | null = null;

    for (const b of bills) {
      const d = String(b.billing_date || '').slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(d)) {
        paidMonths.add(d);
        const [y, m] = d.split('-').map(Number);
        const ym = y * 12 + (m - 1);
        if (earliestYM === null || ym < earliestYM) earliestYM = ym;
        if (latestPaymentYM === null || ym > latestPaymentYM) latestPaymentYM = ym;
      }
    }

    let startDay = 1;
    if (p.start_date && /^\d{4}-\d{2}/.test(String(p.start_date))) {
      const [sy, sm, sd] = String(p.start_date).slice(0, 10).split('-').map(Number);
      const startYM = sy * 12 + (sm - 1);
      if (sd && !isNaN(sd)) startDay = sd;
      if (earliestYM === null || startYM < earliestYM) earliestYM = startYM;
    }

    if (earliestYM === null) return [];
    const now = new Date();
    const currentYM = now.getFullYear() * 12 + now.getMonth();
    const endYM = Math.max(currentYM, latestPaymentYM ?? currentYM);
    if (earliestYM > endYM) return [];

    const missed: Array<{ key: string; label: string; expectedDueDate: string }> = [];
    for (let ym = earliestYM; ym <= endYM; ym++) {
      const y = Math.floor(ym / 12);
      const m = ym % 12;
      const key = `${y}-${String(m + 1).padStart(2, '0')}`;
      if (!paidMonths.has(key)) {
        const maxDay = new Date(y, m + 1, 0).getDate();
        const dd = String(Math.min(startDay, maxDay)).padStart(2, '0');
        missed.push({
          key,
          label: `${this.monthNames[m]} ${y}`,
          expectedDueDate: `${y}-${String(m + 1).padStart(2, '0')}-${dd}`,
        });
      }
    }
    return missed;
  }

  getMissedMonthlyLabels(p: any): string[] {
    return this.getMissedMonths(p).map((m) => m.label);
  }

  getPaymentHistoryWithMissed(p: any): any[] {
    const bills = this.getBillingsForProject(p).map((b: any) => ({
      ...b,
      isMissedPlaceholder: false,
      _sortTime: new Date(b.paid_at || b.billing_date || b.renewal_date || 0).getTime(),
      _rawRef: b,
    }));

    const missedRows = this.getMissedMonths(p).map((m) => ({
      isMissedPlaceholder: true,
      monthLabel: m.label,
      expectedDueDate: m.expectedDueDate,
      amount: 0,
      frequency: 'monthly',
      _sortTime: new Date(m.expectedDueDate + 'T00:00:00').getTime(),
    }));

    return [...bills, ...missedRows].sort((a: any, b: any) => {
      if (b._sortTime !== a._sortTime) return b._sortTime - a._sortTime;
      if (a.isMissedPlaceholder !== b.isMissedPlaceholder) return a.isMissedPlaceholder ? -1 : 1;
      return (Number(b.id) || 0) - (Number(a.id) || 0);
    });
  }

  private formatISODate(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  isProjectAutoStartDate(p: any): boolean {
    return p?.auto_start_date === true;
  }

  isProjectAutoDueDate(p: any): boolean {
    if (p?.auto_due_date === false) return false;
    const freq = this.normalizeFrequency(this.getProjectFrequency(p));
    if (freq !== 'monthly' && freq !== 'yearly') return false;
    if (p?.auto_due_date === true) return true;
    const start = p?.start_date ? String(p.start_date).slice(0, 10) : '';
    const due = (p?.end_date || p?.renewal_date) ? String(p.end_date || p.renewal_date).slice(0, 10) : '';
    if (!start || !due) return false;
    return due === this.calcNextDueDate(start, freq);
  }

  isPaymentAutoDate(b: any, p: any): boolean {
    if (b?.auto_payment_date === false) return false;
    if (b?.auto_payment_date === true) return true;
    const freq = this.normalizeFrequency(b?.frequency || this.getProjectFrequency(p));
    if (freq !== 'monthly' && freq !== 'yearly') return false;
    const bDate = b?.billing_date ? String(b.billing_date).slice(0, 10) : '';
    const rDate = b?.renewal_date ? String(b.renewal_date).slice(0, 10) : '';
    return !!bDate && !!rDate && rDate === this.calcNextDueDate(bDate, freq) && !b?.paid_at;
  }

  openEditBillingModal(p: any, event?: Event): void {
    event?.stopPropagation();
    const bills = this.getBillingsForProject(p);
    const latest = bills?.[0];
    const startDate = (p.start_date || latest?.billing_date || new Date().toISOString().slice(0, 10)).slice(0, 10);
    const freq = this.normalizeFrequency(this.getProjectFrequency(p));
    const computedDue = this.calcNextDueDate(startDate, freq);
    const currentDue = (p.end_date || latest?.renewal_date || computedDue).slice(0, 10);
    this.editingBillingProject = p;
    this.billingEditAutoStart = p.auto_start_date === true;
    this.billingEditAutoDue =
      (freq === 'monthly' || freq === 'yearly') &&
      (p.auto_due_date === true || (!p.end_date && !latest?.renewal_date) || currentDue === computedDue);
    this.billingEditForm = {
      total_price_quoted: this.getProjectQuoted(p),
      frequency: freq,
      status: this.getProjectBillingStatus(p),
      billing_date: startDate,
      renewal_date: currentDue,
      notes: p.project_notes || '',
    };
  }

  onBillingEditDateOrFreqChange(isManualStartChange: boolean = false): void {
    if (isManualStartChange) {
      this.billingEditAutoStart = false;
    }
    const start = this.billingEditForm?.billing_date;
    const freq = this.billingEditForm?.frequency;
    if (!start || freq === 'custom' || freq === 'one_time') {
      this.billingEditAutoDue = false;
      return;
    }
    const nextDue = this.calcNextDueDate(start, freq);
    if (nextDue) {
      this.billingEditForm.renewal_date = nextDue;
      this.billingEditAutoDue = true;
    }
  }

  saveBillingEdit(): void {
    if (!this.editingBillingProject) return;
    const p = this.editingBillingProject;
    const f = this.billingEditForm;
    const newTotalCost = f.total_price_quoted !== '' && f.total_price_quoted !== null ? Number(f.total_price_quoted) : this.getProjectQuoted(p);

    p.total_price_quoted = newTotalCost;
    p.payment_plan = f.frequency || p.payment_plan;
    p.frequency = f.frequency || p.frequency;
    p.status = f.status || 'Unpaid';
    p.auto_start_date = this.billingEditAutoStart;
    p.auto_due_date = this.billingEditAutoDue;
    if (f.billing_date) p.start_date = f.billing_date;
    if (f.frequency === 'one_time') {
      p.end_date = f.billing_date || p.start_date || p.end_date;
    } else if (f.renewal_date) {
      p.end_date = f.renewal_date;
    }
    if (f.notes !== undefined) p.project_notes = f.notes;

    const projectPayload = {
      client_id: this.selectedClientHistory.id,
      service_id: p.service_id || p.service?.id,
      payment_plan: f.frequency === 'custom' ? 'one_time' : f.frequency,
      frequency: f.frequency,
      total_price_quoted: newTotalCost,
      status: p.status,
      start_date: p.start_date || null,
      end_date: p.end_date && p.start_date && p.end_date < p.start_date ? p.start_date : (p.end_date || null),
      project_notes: p.project_notes || null,
    };

    this.api.updateProject(p.id, projectPayload).subscribe({
      next: () => {
        this.allProjects = this.allProjects.map((x: any) =>
          x.id === p.id
            ? { ...x, total_price_quoted: newTotalCost, status: p.status, start_date: p.start_date, end_date: p.end_date, payment_plan: projectPayload.payment_plan }
            : x
        );
        this.cdr.markForCheck();
      },
      error: (err: any) => {
        this.messageService.add({ severity: 'error', summary: 'Sync Error', detail: err?.error?.message || 'Could not persist billing update.' });
      },
    });
    this.allProjects = this.allProjects.map((x: any) => (x.id === p.id ? { ...x, total_price_quoted: newTotalCost, status: p.status } : x));
    this.rebuildSelectedClientView();
    this.api.logActivity({
      module: 'billing',
      action_type: 'Billing Updated',
      description: `Updated billing for "${p.project_name}" (Total Quoted: ${formatINR(newTotalCost)}, ${this.getFrequencyLabel(f.frequency)})`,
    });
    this.messageService.add({ severity: 'success', summary: 'Updated', detail: 'Billing details updated.' });

    this.editingBillingProject = null;
    this.cdr.markForCheck();
  }

  openAddPaymentModal(p: any, event?: Event): void {
    event?.stopPropagation();
    const bills = this.getBillingsForProject(p);
    const lastBill = bills?.[0];
    const freq = this.normalizeFrequency(this.getProjectFrequency(p));
    const chainedStart = !!lastBill?.renewal_date;
    const startDate = (lastBill?.renewal_date || p.start_date || new Date().toISOString().slice(0, 10)).slice(0, 10);
    const nextDue = this.calcNextDueDate(startDate, freq);

    this.paymentAmountError = '';
    this.editingPaymentEntry = { isNew: true, project: p };
    this.paymentAutoStart = chainedStart && (freq === 'monthly' || freq === 'yearly');
    this.paymentAutoDue = !!nextDue && (freq === 'monthly' || freq === 'yearly');
    this.paymentEntryForm = {
      total_price_quoted: null,
      amount: null,
      frequency: freq,
      billing_date: startDate,
      renewal_date: nextDue || '',
      notes: '',
    };
  }

  openEditPaymentEntry(b: any, p: any, event?: Event): void {
    event?.stopPropagation();
    const currentQuoted = this.getProjectQuoted(p);
    this.paymentAmountError = '';
    this.editingPaymentEntry = { isNew: false, entry: b, project: p };
    this.paymentAutoStart = b?.auto_payment_date === true;
    this.paymentAutoDue = b?.auto_due_date === true;
    this.paymentEntryForm = {
      total_price_quoted: currentQuoted > 0 ? currentQuoted : null,
      amount: b.amount ?? null,
      frequency: this.normalizeFrequency(b.frequency || this.getProjectFrequency(p)),
      billing_date: b.billing_date ? String(b.billing_date).slice(0, 10) : '',
      renewal_date: b.renewal_date ? String(b.renewal_date).slice(0, 10) : '',
      notes: b.notes || '',
    };
  }

  onPaymentStartDateChange(isManualStartChange: boolean = false): void {
    if (isManualStartChange) {
      this.paymentAutoStart = false;
    }
    const start = this.paymentEntryForm?.billing_date;
    const freq = this.paymentEntryForm?.frequency;
    if (!start || freq === 'custom' || freq === 'one_time') {
      this.paymentAutoDue = false;
      return;
    }
    const nextDue = this.calcNextDueDate(start, freq);
    if (nextDue) {
      this.paymentEntryForm.renewal_date = nextDue;
      this.paymentAutoDue = true;
    }
  }

  savePaymentEntry(): void {
    if (!this.editingPaymentEntry || this.isSavingPayment) return;
    const f = this.paymentEntryForm;
    const p = this.editingPaymentEntry.project;

    const rawQuoted = f.total_price_quoted;
    const hasQuoted = rawQuoted !== '' && rawQuoted !== null && rawQuoted !== undefined;
    const quotedNum = hasQuoted ? Number(rawQuoted) : NaN;
    const rawAmount = f.amount;
    const hasAmount = rawAmount !== '' && rawAmount !== null && rawAmount !== undefined;
    const amountNum = hasAmount ? Number(rawAmount) : 0;

    this.paymentAmountError = '';

    if (this.editingPaymentEntry.isNew) {
      const enteredRaw = f.total_price_quoted;
      const hasEntered = enteredRaw !== '' && enteredRaw !== null && enteredRaw !== undefined;
      const enteredNum = hasEntered ? Number(enteredRaw) : NaN;
      if (!hasEntered || isNaN(enteredNum) || enteredNum <= 0) {
        this.paymentAmountError = 'Please enter a valid payment amount.';
        this.messageService.add({ severity: 'error', summary: 'Validation Error', detail: 'Please enter a valid payment amount.' });
        return;
      }

      const safeStart = f.billing_date || p.start_date || null;
      const safeEnd = f.renewal_date || p.end_date || null;
      const safePlan = f.frequency === 'custom' ? 'one_time' : (f.frequency || p.payment_plan || 'one_time');
      const existingQuoted = this.getProjectQuoted(p);
      const updatedQuoted = existingQuoted > 0 ? existingQuoted : enteredNum;
      p.total_price_quoted = updatedQuoted;
      p.payment_plan = safePlan;
      p.frequency = f.frequency || p.frequency;
      p.auto_start_date = this.paymentAutoStart;
      p.auto_due_date = this.paymentAutoDue;
      if (safeStart && (!p.start_date || this.getBillingsForProject(p).length === 0)) {
        p.start_date = safeStart;
      }
      if (safeEnd) {
        p.end_date = safeEnd;
      }

      this.allProjects = this.allProjects.map((x: any) =>
        x.id === p.id ? { ...x, total_price_quoted: updatedQuoted, payment_plan: safePlan, start_date: p.start_date, end_date: p.end_date } : x
      );
      if (this.selectedClientHistory?.projects) {
        this.selectedClientHistory.projects = [...this.selectedClientHistory.projects];
      }

      const projectUpdatePayload: any = {
        client_id: this.selectedClientHistory.id,
        service_id: p.service_id || p.service?.id,
        payment_plan: safePlan,
        total_price_quoted: updatedQuoted,
        start_date: p.start_date || null,
        end_date: p.end_date && p.start_date && p.end_date < p.start_date ? p.start_date : (p.end_date || null),
        project_notes: p.project_notes || null,
      };
      this.api.updateProject(p.id, projectUpdatePayload).subscribe({
        next: (saved: any) => {
          const data = saved?.data || saved;
          if (data?.total_price_quoted !== undefined) {
            p.total_price_quoted = Number(data.total_price_quoted);
            this.rebuildSelectedClientView();
          }
          this.cdr.markForCheck();
        },
        error: (err: any) => {
          this.messageService.add({ severity: 'error', summary: 'Sync Error', detail: err?.error?.message || 'Could not update project billing.' });
        },
      });

      this.expandedBillingProjectId = p.id;
      this.persistBillingEntry(p, { ...f, amount: enteredNum });
    } else {
      if (!hasAmount || isNaN(amountNum) || amountNum <= 0) {
        this.paymentAmountError = 'Please enter a valid payment amount.';
        this.messageService.add({ severity: 'error', summary: 'Validation Error', detail: 'Please enter a valid payment amount.' });
        return;
      }

      if (hasQuoted && !isNaN(quotedNum) && quotedNum >= 0) {
        p.total_price_quoted = quotedNum;
        this.allProjects = this.allProjects.map((x: any) =>
          x.id === p.id ? { ...x, total_price_quoted: quotedNum } : x
        );
        this.api
          .updateProject(p.id, {
            client_id: this.selectedClientHistory.id,
            service_id: p.service_id || p.service?.id,
            total_price_quoted: quotedNum,
          })
          .subscribe({ next: () => {}, error: () => {} });
      }

      const b = this.editingPaymentEntry.entry;
      b.amount = amountNum;
      b.status = 'paid';
      b.frequency = f.frequency || b.frequency;
      b.billing_date = f.billing_date || b.billing_date;
      b.renewal_date = f.renewal_date || '';
      b.notes = f.notes || '';
      b.auto_payment_date = this.paymentAutoStart;
      b.auto_due_date = this.paymentAutoDue;
      b.paid_at = b.paid_at || new Date().toISOString().slice(0, 10);

      if (b.id && b.id < 1000000000000) {
        this.api
          .updateBilling(b.id, {
            amount: amountNum,
            status: 'paid',
            billing_date: f.billing_date || new Date().toISOString().slice(0, 10),
            renewal_date: f.renewal_date || null,
            notes: f.notes || null,
          })
          .subscribe({ next: () => {}, error: () => {} });
      }
      this.selectedClientHistory.billings = [...(this.selectedClientHistory.billings || [])];
      this.expandedBillingProjectId = p.id;
      this.api.logActivity({
        module: 'billing',
        action_type: 'Payment Updated',
        description: `Updated payment ${formatINR(amountNum)} for "${p.project_name}" (${this.formatDateDDMMMYYYY(b.billing_date)})`,
      });
      this.messageService.add({ severity: 'success', summary: 'Updated', detail: 'Payment entry updated.' });
    }

    this.editingPaymentEntry = null;
    this.rebuildSelectedClientView();
    this.cdr.markForCheck();
  }

  private persistBillingEntry(p: any, f: any): void {
    const amount = Number(f.amount || 0);
    const todayStr = new Date().toISOString().slice(0, 10);
    const localEntry: any = {
      id: Date.now(),
      client_id: this.selectedClientHistory?.id,
      service_id: p.service_id || p.service?.id,
      project_id: p.id,
      domain_or_project: p.project_name || p.domain_name || '',
      amount,
      status: 'paid',
      frequency: f.frequency || this.getProjectFrequency(p),
      billing_date: f.billing_date || todayStr,
      renewal_date: f.renewal_date || '',
      paid_at: todayStr,
      notes: f.notes || '',
      auto_payment_date: this.paymentAutoStart,
      auto_due_date: this.paymentAutoDue,
    };

    if (!this.selectedClientHistory.billings) this.selectedClientHistory.billings = [];
    this.selectedClientHistory.billings = [localEntry, ...this.selectedClientHistory.billings];
    this.expandedBillingProjectId = p.id;

    if (p.service_id || p.service?.id) {
      this.api
        .createBilling({
          client_id: this.selectedClientHistory.id,
          service_id: p.service_id || p.service?.id,
          project_id: p.id,
          domain_or_project: p.project_name || null,
          amount,
          billing_date: localEntry.billing_date,
          renewal_date: localEntry.renewal_date || null,
          status: 'paid',
          notes: f.notes || null,
        })
        .subscribe({
          next: (res: any) => {
            const saved = res?.data || res;
            if (saved?.id) {
              localEntry.id = saved.id;
            }
          },
          error: () => {},
        });
    }

    this.api.logActivity({
      module: 'billing',
      action_type: 'Payment Recorded',
      description: `Recorded payment of ${formatINR(amount)} for "${p.project_name}" (${this.formatDateDDMMMYYYY(localEntry.billing_date)})`,
    });
    this.allBillings = [localEntry, ...this.allBillings];
    this.messageService.add({ severity: 'success', summary: 'Saved', detail: 'Payment recorded successfully.' });
  }

  deletePaymentEntry(b: any, p: any, event?: Event): void {
    event?.stopPropagation();
    const amountVal = Number(b?.amount || 0);
    const formatted = formatINR(amountVal);
    this.confirmationService.confirm({
      header: 'Delete Payment',
      message: `Delete this payment of ${formatted}?`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Delete',
      rejectLabel: 'Cancel',
      accept: () => {
        const finalizeRemoval = () => {
          if (this.selectedClientHistory?.billings) {
            this.selectedClientHistory.billings = this.selectedClientHistory.billings.filter((x: any) => x !== b && x.id !== b.id);
          }
          this.allBillings = this.allBillings.filter((x: any) => x !== b && x.id !== b.id);
          this.rebuildSelectedClientView();
          this.api.logActivity({
            module: 'billing',
            action_type: 'Payment Deleted',
            description: `Deleted payment of ${formatted} from "${p?.project_name || 'Project'}" (${this.formatDateDDMMMYYYY(b?.paid_at || b?.billing_date)})`,
          });
          this.messageService.add({ severity: 'info', summary: 'Deleted', detail: `Payment of ${formatted} deleted.` });
          this.cdr.markForCheck();
        };

        if (b?.id && b.id < 1000000000000) {
          this.api.deleteBilling(b.id).subscribe({
            next: () => finalizeRemoval(),
            error: (err: any) => {
              this.messageService.add({
                severity: 'error',
                summary: 'Error',
                detail: err?.error?.message || 'Failed to delete payment record.',
              });
              this.cdr.markForCheck();
            },
          });
        } else {
          finalizeRemoval();
        }
      },
    });
  }
}
