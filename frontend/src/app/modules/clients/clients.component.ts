import { Component, OnInit, OnDestroy, inject, ChangeDetectorRef, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { forkJoin, Subscription } from 'rxjs';
import { finalize, timeout } from 'rxjs/operators';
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
import { AuthService } from '../../services/auth.service';
import { SearchService } from '../../services/search.service';
import { formatDateDDMMYYYY } from '../../shared/date-format';
import { InrPipe, formatINR, parseInrAmount } from '../../shared/currency-format';
import {
  capitalizeFirst,
  extractIndianPhoneDigits,
  formatIndianPhoneDisplay,
  formatPhoneForMask,
} from '../../shared/validation';
import { CapitalizeFirstDirective } from '../../shared/capitalize-first.directive';
import { DateInputComponent } from '../../shared/date-input.component';
import { AutoSetBadgeComponent } from '../../shared/auto-set-badge.component';
import { environment } from '../../../environments/environment';
import {
  buildWhatsAppUrl,
  formatBrandedWhatsAppMessage,
} from '../../shared/whatsapp';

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
    CapitalizeFirstDirective,
    DateInputComponent,
    AutoSetBadgeComponent,
  ],
  templateUrl: './clients.component.html',
  styleUrl: './clients.component.scss',
})
export class ClientsComponent implements OnInit, OnDestroy {
  private api = inject(ApiService);
  auth = inject(AuthService);
  private searchService = inject(SearchService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private cdr = inject(ChangeDetectorRef);
  private messageService = inject(MessageService);
  private confirmationService = inject(ConfirmationService);
  private searchSub?: Subscription;
  private querySub?: Subscription;
  private loadSub?: Subscription;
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

  // Quick Add Service Modal (inside Add Project)
  showQuickServiceModal = false;
  isSavingQuickService = false;
  quickServiceError = '';
  quickServiceForm: any = { name: '', billing_cycle: 'monthly' };

  // Quick Add Staff Modal (stacked above Add Project)
  showQuickStaffModal = false;
  isSavingQuickStaff = false;
  quickStaffError = '';
  quickStaffForm: any = {
    name: '',
    phone: '',
    email: '',
    password: '',
    password_confirmation: '',
    role: 'staff',
  };
  quickStaffRoleOptions = [
    { label: 'Staff', value: 'staff' },
    { label: 'Admin', value: 'admin' },
  ];

  // Client Lock & PIN Access Control
  unlockedClientIds = new Set<number>();
  pinPromptClient: any = null;
  pinPromptInput = '';
  pinPromptShow = false;
  pinPromptError = '';
  isVerifyingPin = false;
  pinPromptShake = false;

  lockModalClient: any = null;
  lockPinInput = '';
  lockPinConfirm = '';
  lockPinShow = false;
  lockModalError = '';
  isSavingLock = false;
  isRemovingLock = false;
  lockPermissionsLoading = false;
  lockPermissionsSaving = false;
  lockStaffPermissions: Array<{ user_id: number; name: string; email?: string; is_active?: boolean; can_view: boolean }> = [];

  // Invoice Preview Modal (supports Paid, Full Project Summary, and Single Due Invoice)
  invoiceProject: any = null;
  invoiceMeta: any = null;
  invoiceHistory: any[] = [];
  invoiceMode: 'paid' | 'project' | 'due' = 'project';
  invoiceDueRow: any = null;
  invoiceTitle = 'Invoice Preview';
  invoiceStatusLabel = 'UNPAID';
  invoiceStatusClass = 'st-unpaid';
  invoiceRef = '';
  invoiceIssueDate = '';
  invoiceRemaining = 0;
  invoiceUpiId = '';
  isDownloadingInvoicePdf = false;
  isSendingInvoiceEmail = false;
  isSendingInvoiceBoth = false;
  copiedUpi = false;
  sendingEmailKey: string | null = null;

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
    payment_date: '',
    billing_date: '',
    renewal_date: '',
    notes: '',
  };
  isSavingPayment = false;
  paymentAmountError = '';
  modalHasQuotedCap = false;
  modalMaxPayable = 0;
  paymentAmountExceedsLimit = false;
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
            } else {
              this.pendingSelectClientId = null;
              this.pendingSelectProjectId = null;
              this.clearStaleClientQueryParam(cid);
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
    this.loadSub?.unsubscribe();
  }

  trackById(_index: number, item: any): any {
    return item?.id ?? _index;
  }

  trackByHistoryRow(index: number, row: any): any {
    if (row?.isMissedPlaceholder) return `missed-${row.expectedDueDate || index}`;
    return row?.id ?? index;
  }

  private readonly avatarPalette = [
    'linear-gradient(135deg, #199A9E 0%, #0F766E 100%)',
    'linear-gradient(135deg, #6366F1 0%, #4338CA 100%)',
    'linear-gradient(135deg, #0EA5E9 0%, #0369A1 100%)',
    'linear-gradient(135deg, #10B981 0%, #047857 100%)',
    'linear-gradient(135deg, #F59E0B 0%, #D97706 100%)',
    'linear-gradient(135deg, #EC4899 0%, #BE185D 100%)',
    'linear-gradient(135deg, #8B5CF6 0%, #6D28D9 100%)',
  ];

  getClientAvatarBg(name: string | null | undefined): string {
    const s = String(name || 'C');
    let hash = 0;
    for (let i = 0; i < s.length; i++) {
      hash = (hash * 31 + s.charCodeAt(i)) | 0;
    }
    return this.avatarPalette[Math.abs(hash) % this.avatarPalette.length];
  }

  get dueClientsCount(): number {
    return this.clients.filter((c) => Number(c._computedDue ?? c.due_amount ?? 0) > 0.001).length;
  }

  setMobileDueFilter(value: 'all' | 'due' | 'clear'): void {
    this.dueFilter = value;
    this.rebuildDisplayedClients();
  }

  cycleMobileSortOption(): void {
    const order: Array<'pinned' | 'name_asc' | 'name_desc' | 'due_desc' | 'due_asc'> = [
      'pinned',
      'due_desc',
      'name_asc',
      'name_desc',
      'due_asc',
    ];
    const idx = order.indexOf(this.sortOption);
    this.sortOption = order[(idx + 1) % order.length];
    this.rebuildDisplayedClients();
  }

  get currentSortLabel(): string {
    const match = this.sortSelectOptions.find((o) => o.value === this.sortOption);
    return match ? match.label : 'Default Order';
  }

  get activeDetailTabIndex(): number {
    if (this.activeDetailTab === 'projects') return 1;
    if (this.activeDetailTab === 'billing') return 2;
    return 0;
  }

  loadClients(): void {
    this.loadSub?.unsubscribe();
    this.isLoadingClients = true;
    this.loadSub = forkJoin({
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
          const match = this.clients.find((c) => Number(c.id) === cid);
          if (match) {
            this.selectedClientId = cid;
            if (pid) {
              this.expandedProjectAccordionId = pid;
              this.expandedBillingProjectId = pid;
            }
            this.loadClientDetail(cid);
          } else {
            this.clearStaleClientQueryParam(cid);
          }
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

    // O(N) per-project lookup maps so orphaned billings from deleted projects NEVER wipe out active project dues
    const projectsByClient = new Map<number, any[]>();
    for (const p of this.allProjects) {
      const cid = Number(p.client_id || p.client?.id);
      if (!cid) continue;
      const arr = projectsByClient.get(cid) || [];
      arr.push(p);
      projectsByClient.set(cid, arr);
    }

    const paidByProject = new Map<number, number>();
    const unpaidByClient = new Map<number, number>();
    for (const b of this.allBillings) {
      const cid = Number(b.client_id || b.client?.id);
      if (!cid) continue;
      if (this.isPaidBillingStatus(b.status)) {
        const pid = Number(b.project_id || b.project?.id || 0);
        if (pid > 0) {
          paidByProject.set(pid, (paidByProject.get(pid) || 0) + (Number(b.amount) || 0));
        }
      } else {
        unpaidByClient.set(cid, (unpaidByClient.get(cid) || 0) + (Number(b.balance_due ?? b.amount ?? 0) || 0));
      }
    }

    const isAdmin = this.auth.isAdmin;
    const hasLoadedProjects = this.allProjects.length > 0 || this.allBillings.length > 0;
    let list = this.clients
      .filter((c) => isAdmin || !c?.is_locked || c?.can_view === true)
      .map((c) => {
        const cid = Number(c.id);
        let due: number;
        if (this.selectedClientHistory && Number(this.selectedClientHistory.id) === cid) {
          due = this.clientTotalDue;
        } else if (hasLoadedProjects) {
          const clientProjects = projectsByClient.get(cid) || [];
          if (clientProjects.length > 0) {
            due = clientProjects.reduce((sum, p) => {
              const quoted = Number(p.total_price_quoted ?? p.total_cost ?? p.price ?? 0) || 0;
              const paid = paidByProject.get(Number(p.id)) || 0;
              return sum + Math.max(0, quoted - paid);
            }, 0);
          } else {
            due = Math.max(0, unpaidByClient.get(cid) || Number(c.due_amount ?? c.pending_amount ?? 0));
          }
        } else {
          due = Math.max(0, Number(c.due_amount ?? c.pending_amount ?? 0));
        }
        due = Math.round(due * 100) / 100;
        // Keep a cached copy on the source client object so dueClientsCount stays accurate across filter switches
        c._computedDue = due;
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
      list = list.filter((c) => c._dueAmount > 0.001);
    } else if (this.dueFilter === 'clear') {
      list = list.filter((c) => c._dueAmount <= 0.001);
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
    let totalDue = 0;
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
          _displayDate: this.formatDateDDMMMYYYY(row.payment_date || row.paid_at || row.billing_date),
          _autoDate: this.isPaymentAutoDate(row, p),
          _freqLabel: this.getFrequencyLabel(row.frequency || freq),
          _monthInfo: this.getPaymentMonthInfo(row, p),
        };
      });
      const missedLabels = this.getMissedMonthlyLabels(p);
      const totalDueAmount =
        freq === 'monthly' && missedLabels.length > 0
          ? Math.round(quoted * missedLabels.length * 100) / 100
          : remaining;
      const isFullPaid = status === 'Full Paid' || (quoted > 0 && remaining <= 0.001);
      const canAddPayment = status !== 'Full Paid' && (quoted <= 0 || remaining > 0.001);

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
        totalDueAmount,
        dueMonthsCount: missedLabels.length,
        isFullPaid,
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
      totalDue += remaining;
    }

    this.clientTotalQuoted = Math.round(totalQuoted * 100) / 100;
    this.clientTotalPaid = Math.round(totalPaid * 100) / 100;
    this.clientTotalDue = Math.round(totalDue * 100) / 100;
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

  isClientLocked(c: any): boolean {
    return !!c?.is_locked;
  }

  isClientUnlockedInSession(c: any): boolean {
    return !c?.is_locked || this.unlockedClientIds.has(Number(c?.id));
  }

  selectClientRow(client: any, event?: Event): void {
    event?.stopPropagation();
    if (this.selectedClientId === client.id) {
      this.closeClientDetail();
      return;
    }
    if (client?.is_locked && !this.unlockedClientIds.has(Number(client.id))) {
      this.openPinPrompt(client);
      return;
    }
    this.expandClientRow(client);
  }

  private expandClientRow(client: any): void {
    this.selectedClientId = client.id;
    this.activeDetailTab = 'details';
    this.isEditingClientDetails = false;
    this.inlineEditingProjectId = null;
    this.expandedProjectAccordionId = null;
    this.expandedBillingProjectId = null;
    this.loadClientDetail(client.id);
  }

  openPinPrompt(client: any): void {
    this.pinPromptClient = client;
    this.pinPromptInput = '';
    this.pinPromptShow = false;
    this.pinPromptError = '';
    this.pinPromptShake = false;
    this.isVerifyingPin = false;
    this.cdr.markForCheck();
  }

  closePinPrompt(): void {
    this.pinPromptClient = null;
    this.pinPromptInput = '';
    this.pinPromptError = '';
    this.pinPromptShake = false;
    this.isVerifyingPin = false;
    this.cdr.markForCheck();
  }

  submitPinPrompt(): void {
    const client = this.pinPromptClient;
    if (!client?.id || this.isVerifyingPin) return;
    const pin = String(this.pinPromptInput || '').replace(/\D/g, '');
    if (pin.length < 4 || pin.length > 6) {
      this.pinPromptError = 'Please enter a 4 to 6 digit numeric PIN.';
      this.triggerPinShake();
      return;
    }

    this.pinPromptError = '';
    this.isVerifyingPin = true;
    this.api.verifyClientPin(client.id, pin).subscribe({
      next: (res: any) => {
        this.isVerifyingPin = false;
        if (res?.unlocked) {
          this.unlockedClientIds.add(Number(client.id));
          this.pinPromptClient = null;
          this.pinPromptInput = '';
          this.expandClientRow(client);
          this.messageService.add({
            severity: 'success',
            summary: 'Unlocked',
            detail: `${client.name} unlocked for this session.`,
          });
        } else {
          this.pinPromptError = res?.message || 'Invalid PIN. Please try again.';
          this.triggerPinShake();
        }
        this.cdr.markForCheck();
      },
      error: (err: any) => {
        this.isVerifyingPin = false;
        this.pinPromptError = err?.error?.message || 'Invalid PIN. Please try again.';
        this.triggerPinShake();
        this.cdr.markForCheck();
      },
    });
  }

  private triggerPinShake(): void {
    this.pinPromptShake = false;
    this.cdr.markForCheck();
    setTimeout(() => {
      this.pinPromptShake = true;
      this.cdr.markForCheck();
    }, 10);
  }

  relockClient(client: any, event?: Event): void {
    event?.stopPropagation();
    const id = Number(client?.id);
    if (!id) return;
    this.unlockedClientIds.delete(id);
    if (this.selectedClientId === id) {
      this.closeClientDetail();
    }
    this.messageService.add({
      severity: 'info',
      summary: 'Re-locked',
      detail: `${client.name || 'Client'} is locked again.`,
    });
    this.cdr.markForCheck();
  }

  openLockModal(client: any, event?: Event): void {
    event?.stopPropagation();
    if (!this.auth.isAdmin || !client?.id) return;
    this.lockModalClient = client;
    this.lockPinInput = '';
    this.lockPinConfirm = '';
    this.lockPinShow = false;
    this.lockModalError = '';
    this.isSavingLock = false;
    this.isRemovingLock = false;
    this.lockStaffPermissions = [];
    if (client.is_locked) {
      this.loadLockPermissions(client.id);
    }
    this.cdr.markForCheck();
  }

  closeLockModal(): void {
    this.lockModalClient = null;
    this.lockPinInput = '';
    this.lockPinConfirm = '';
    this.lockModalError = '';
    this.lockStaffPermissions = [];
    this.cdr.markForCheck();
  }

  private loadLockPermissions(clientId: number): void {
    this.lockPermissionsLoading = true;
    this.api.getClientPermissions(clientId).subscribe({
      next: (res: any) => {
        this.lockStaffPermissions = Array.isArray(res?.staff) ? res.staff : [];
        this.lockPermissionsLoading = false;
        this.cdr.markForCheck();
      },
      error: () => {
        this.lockPermissionsLoading = false;
        this.cdr.markForCheck();
      },
    });
  }

  saveLockPin(): void {
    const client = this.lockModalClient;
    if (!client?.id || this.isSavingLock) return;
    const pin = String(this.lockPinInput || '').replace(/\D/g, '');
    const confirm = String(this.lockPinConfirm || '').replace(/\D/g, '');

    if (!/^\d{4,6}$/.test(pin)) {
      this.lockModalError = 'PIN must be 4 to 6 numeric digits.';
      return;
    }
    if (pin !== confirm) {
      this.lockModalError = 'PIN and Confirm PIN do not match.';
      return;
    }

    const wasLocked = !!client.is_locked;
    this.lockModalError = '';
    this.isSavingLock = true;
    this.api.lockClient(client.id, { pin, pin_confirmation: confirm }).subscribe({
      next: () => {
        this.isSavingLock = false;
        this.clients = this.clients.map((x: any) =>
          Number(x.id) === Number(client.id) ? { ...x, is_locked: true } : x
        );
        client.is_locked = true;
        if (this.selectedClientHistory && Number(this.selectedClientHistory.id) === Number(client.id)) {
          this.selectedClientHistory.is_locked = true;
        }
        this.rebuildDisplayedClients();
        this.lockPinInput = '';
        this.lockPinConfirm = '';
        if (!wasLocked) {
          this.unlockedClientIds.delete(Number(client.id));
          if (this.selectedClientId === client.id) {
            this.closeClientDetail();
          }
        }
        this.messageService.add({
          severity: 'success',
          summary: wasLocked ? 'PIN Updated' : 'Client Locked',
          detail: wasLocked
            ? `Lock PIN updated for ${client.name}.`
            : `${client.name} is now locked with your custom PIN.`,
        });
        this.closeLockModal();
        this.cdr.markForCheck();
      },
      error: (err: any) => {
        this.isSavingLock = false;
        this.lockModalError = err?.error?.message || 'Could not save client lock PIN.';
        this.cdr.markForCheck();
      },
    });
  }

  saveLockPermissions(): void {
    const client = this.lockModalClient;
    if (!client?.id || this.lockPermissionsSaving) return;
    this.lockPermissionsSaving = true;
    const payload = this.lockStaffPermissions.map((s) => ({
      user_id: Number(s.user_id),
      can_view: !!s.can_view,
    }));
    this.api.updateClientPermissions(client.id, payload).subscribe({
      next: () => {
        this.lockPermissionsSaving = false;
        this.messageService.add({
          severity: 'success',
          summary: 'Access Updated',
          detail: `Staff access permissions saved for ${client.name}.`,
        });
        this.closeLockModal();
        this.cdr.markForCheck();
      },
      error: (err: any) => {
        this.lockPermissionsSaving = false;
        this.lockModalError = err?.error?.message || 'Could not save permissions.';
        this.cdr.markForCheck();
      },
    });
  }

  removeClientLock(): void {
    const client = this.lockModalClient;
    if (!client?.id || this.isRemovingLock) return;
    this.confirmationService.confirm({
      header: 'Remove Client Lock',
      message: `Remove PIN lock from "${client.name}"? All permitted staff will be able to view this client normally.`,
      icon: 'pi pi-lock-open',
      acceptLabel: 'Remove Lock',
      rejectLabel: 'Cancel',
      accept: () => {
        this.isRemovingLock = true;
        this.api.unlockClient(client.id).subscribe({
          next: () => {
            this.isRemovingLock = false;
            this.clients = this.clients.map((x: any) =>
              Number(x.id) === Number(client.id) ? { ...x, is_locked: false } : x
            );
            client.is_locked = false;
            this.unlockedClientIds.delete(Number(client.id));
            if (this.selectedClientHistory && Number(this.selectedClientHistory.id) === Number(client.id)) {
              this.selectedClientHistory.is_locked = false;
            }
            this.rebuildDisplayedClients();
            this.closeLockModal();
            this.messageService.add({
              severity: 'success',
              summary: 'Lock Removed',
              detail: `${client.name} is now unlocked permanently.`,
            });
            this.cdr.markForCheck();
          },
          error: (err: any) => {
            this.isRemovingLock = false;
            this.lockModalError = err?.error?.message || 'Could not remove client lock.';
            this.cdr.markForCheck();
          },
        });
      },
    });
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

  private clearStaleClientQueryParam(clientId: number): void {
    if (this.selectedClientId === clientId) {
      this.closeClientDetail();
    }
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { clientId: null, projectId: null, tab: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
    this.messageService.add({
      severity: 'warn',
      summary: 'Client Not Found',
      detail: `Client #${clientId} no longer exists or has been deleted.`,
    });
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
      error: (err: any) => {
        this.isLoadingDetail = false;
        if (err?.status === 404) {
          this.clients = this.clients.filter((c) => Number(c.id) !== Number(id));
          this.rebuildDisplayedClients();
          this.clearStaleClientQueryParam(id);
        } else {
          this.messageService.add({
            severity: 'error',
            summary: 'Error',
            detail: err?.error?.message || 'Could not load client details.',
          });
        }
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

    const name = capitalizeFirst((this.clientDetailsForm.name || '').trim());
    this.clientDetailsForm.name = name;
    const email = (this.clientDetailsForm.email || '').trim();
    const phoneDigits = extractIndianPhoneDigits(this.clientDetailsForm.phone);

    if (!name || !this.nameRegex.test(name)) {
      this.clientDetailsNameError = 'Client name can only contain letters and spaces.';
      this.clientDetailsError = this.clientDetailsNameError;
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
    const name = capitalizeFirst((this.newClient.name || '').trim());
    this.newClient.name = name;
    const emailVal = (this.newClient.email || '').trim();
    const phoneDigits = extractIndianPhoneDigits(this.newClient.phone);

    if (!name || !this.nameRegex.test(name)) {
      this.clientNameError = 'Client name can only contain letters and spaces.';
      this.formError = this.clientNameError;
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
      total_price_quoted: this.getProjectQuoted(p),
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
    const pname = capitalizeFirst((this.inlineProjectForm.project_name || '').trim());
    this.inlineProjectForm.project_name = pname;
    if (!pname) {
      this.inlineProjectNameError = 'Project name is required.';
      this.messageService.add({ severity: 'warn', summary: 'Required', detail: 'Project name is required.' });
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

    const quoted = this.inlineProjectForm.total_price_quoted !== '' && this.inlineProjectForm.total_price_quoted !== null && this.inlineProjectForm.total_price_quoted !== undefined
      ? Number(this.inlineProjectForm.total_price_quoted)
      : this.getProjectQuoted(p);
    const payload = {
      client_id: this.selectedClientHistory.id,
      project_name: pname,
      service_id: Number(this.inlineProjectForm.service_id),
      staff_id: this.inlineProjectForm.staff_id ? Number(this.inlineProjectForm.staff_id) : null,
      total_price_quoted: isNaN(quoted) || quoted < 0 ? 0 : quoted,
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
        const merged = {
          ...p,
          ...payload,
          ...saved,
          total_price_quoted: saved?.total_price_quoted !== undefined && saved?.total_price_quoted !== null
            ? Number(saved.total_price_quoted)
            : payload.total_price_quoted,
          service: saved?.service || serviceObj,
          staff: saved?.staff || staffObj,
        };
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

  onProjectServiceSelected(serviceId: any): void {
    if (!serviceId) return;
    const svc = this.servicesList.find((s: any) => Number(s.id) === Number(serviceId));
    if (svc?.billing_cycle) {
      this.projectForm.frequency = this.normalizeFrequency(svc.billing_cycle);
    }
  }

  openQuickServiceModal(): void {
    this.quickServiceError = '';
    this.quickServiceForm = { name: '', billing_cycle: this.projectForm.frequency || 'monthly' };
    this.showQuickServiceModal = true;
  }

  openQuickStaffModal(): void {
    this.quickStaffError = '';
    this.quickStaffForm = {
      name: '',
      phone: '',
      email: '',
      password: '',
      password_confirmation: '',
      role: 'staff',
    };
    this.showQuickStaffModal = true;
  }

  saveQuickStaff(): void {
    if (this.isSavingQuickStaff) return;
    this.quickStaffError = '';
    const name = capitalizeFirst((this.quickStaffForm.name || '').trim());
    const email = (this.quickStaffForm.email || '').trim();
    const digits = extractIndianPhoneDigits(this.quickStaffForm.phone);
    const password = this.quickStaffForm.password || '';
    const confirm = this.quickStaffForm.password_confirmation || '';

    if (!name) {
      this.quickStaffError = 'Staff name is required.';
      return;
    }
    if (digits && !/^[6-9]\d{9}$/.test(digits)) {
      this.quickStaffError = 'Enter a valid 10-digit Indian mobile number starting with 6-9.';
      return;
    }
    if (email && !this.emailRegex.test(email)) {
      this.quickStaffError = 'Please enter a valid email address.';
      return;
    }
    if (password.length < 6) {
      this.quickStaffError = 'Password must be at least 6 characters.';
      return;
    }
    if (password !== confirm) {
      this.quickStaffError = 'Password confirmation does not match.';
      return;
    }

    this.isSavingQuickStaff = true;
    this.api
      .createStaff({
        name,
        phone: digits ? `+91${digits}` : null,
        email: email || null,
        role: this.quickStaffForm.role || 'staff',
        is_active: true,
        password,
        password_confirmation: confirm,
      })
      .subscribe({
        next: (res: any) => {
          const created = res?.data || res;
          this.staffList = [created, ...this.staffList];
          this.staffSelectOptions = [{ id: null, name: 'Unassigned' }, ...this.staffList];
          this.projectForm.staff_id = created.id;
          this.isSavingQuickStaff = false;
          this.showQuickStaffModal = false;
          this.messageService.add({
            severity: 'success',
            summary: 'Staff Added',
            detail: `"${created.name}" added and selected.`,
          });
          this.cdr.markForCheck();
        },
        error: (err: any) => {
          this.isSavingQuickStaff = false;
          this.quickStaffError = this.extractApiError(err);
          this.cdr.markForCheck();
        },
      });
  }

  saveQuickService(): void {
    if (this.isSavingQuickService) return;
    this.quickServiceError = '';
    const sname = capitalizeFirst((this.quickServiceForm.name || '').trim());
    if (!sname) {
      this.quickServiceError = 'Service name is required.';
      return;
    }
    const cycle = this.quickServiceForm.billing_cycle || 'monthly';
    this.isSavingQuickService = true;
    this.api
      .createService({
        name: sname,
        default_price: 0,
        billing_cycle: cycle,
        is_active: true,
      })
      .subscribe({
        next: (res: any) => {
          const created = res?.data || res;
          this.servicesList = [created, ...this.servicesList];
          this.projectForm.service_id = created.id;
          this.projectForm.frequency = this.normalizeFrequency(created.billing_cycle || cycle);
          this.isSavingQuickService = false;
          this.showQuickServiceModal = false;
          this.messageService.add({
            severity: 'success',
            summary: 'Service Added',
            detail: `"${created.name}" added and synced with Services.`,
          });
          this.cdr.markForCheck();
        },
        error: (err: any) => {
          this.isSavingQuickService = false;
          this.quickServiceError = this.extractApiError(err);
          this.cdr.markForCheck();
        },
      });
  }

  saveNewProject(): void {
    this.projectFormError = '';
    this.projectNameError = '';
    if (!this.selectedClientHistory?.id || this.isSavingProject) return;
    const pname = capitalizeFirst((this.projectForm.project_name || '').trim());
    this.projectForm.project_name = pname;
    if (!pname) {
      this.projectNameError = 'Project name is required.';
      this.projectFormError = this.projectNameError;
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
        const merged = {
          ...payload,
          ...saved,
          total_price_quoted: saved?.total_price_quoted !== undefined && saved?.total_price_quoted !== null
            ? Number(saved.total_price_quoted)
            : quoted,
          service: saved?.service || serviceObj,
          staff: saved?.staff || staffObj,
        };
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
    if (p?.frequency) {
      return p.frequency;
    }
    const bills = this.getBillingsForProject(p);
    const latestBill = bills?.[0];
    return p?.payment_plan || latestBill?.frequency || p?.billing_cycle || 'one_time';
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

    const paidStr = b.payment_date
      ? String(b.payment_date).slice(0, 10)
      : b.paid_at
      ? String(b.paid_at).slice(0, 10)
      : '';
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
    const recurringAmount = this.getProjectQuoted(p);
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
      amount: recurringAmount,
      frequency: 'monthly',
      _sortTime: new Date(m.expectedDueDate + 'T00:00:00').getTime(),
    }));

    return [...bills, ...missedRows].sort((a: any, b: any) => {
      if (b._sortTime !== a._sortTime) return b._sortTime - a._sortTime;
      if (a.isMissedPlaceholder !== b.isMissedPlaceholder) return a.isMissedPlaceholder ? -1 : 1;
      return (Number(b.id) || 0) - (Number(a.id) || 0);
    });
  }

  private getAdminContactPhone(): string {
    return this.auth.currentUser?.phone || '';
  }

  private getAdminUpiId(): string {
    const envUpi = (environment.adminUpiId || '').trim();
    if (envUpi && !envUpi.includes('YOUR_REAL_UPI_ID')) {
      return envUpi;
    }
    const profileUpi = (this.auth.currentUser?.company_upi_id || '').trim();
    if (profileUpi) {
      return profileUpi;
    }
    return 'tantrata@upi';
  }

  openWhatsAppForProject(p: any, row?: any, event?: Event): void {
    event?.stopPropagation();
    const meta = this.getCachedProjectMeta(p);
    const client = this.selectedClientHistory;
    const clientName = client?.name || 'Client';
    const projectName = p?.project_name || 'Project';
    const serviceName = meta.serviceType || 'Service';
    const quotedVal = Number(meta.quoted || 0);
    const paidTotalVal = Number(meta.paid || 0);
    const isMissed = !!row?.isMissedPlaceholder;
    const isPaidEntry = !!row && !isMissed;
    const dueVal = isMissed
      ? Number(row.amount ?? quotedVal)
      : isPaidEntry
      ? Math.max(0, Number(meta.totalDueAmount ?? meta.remaining ?? 0))
      : Number(meta.totalDueAmount ?? meta.remaining ?? 0);
    const dueDateLabel = isMissed
      ? row._formattedDueDate || meta.dueDateLabel || '-'
      : meta.dueDateLabel && meta.dueDateLabel !== '-'
      ? meta.dueDateLabel
      : p?.end_date
      ? formatDateDDMMYYYY(p.end_date)
      : '-';

    const adminContact = this.getAdminContactPhone();
    const adminUpi = this.getAdminUpiId();
    const encodedProject = encodeURIComponent(projectName);
    const upiQuickPayLink = `upi://pay?pa=${encodeURIComponent(adminUpi)}&pn=Tantrata+Solution&cu=INR&tn=${encodedProject}`;

    const bodyLines: string[] = [];

    if (isPaidEntry) {
      const entryAmount = Number(row?.amount || 0);
      bodyLines.push(
        `Hello *${clientName}*,`,
        ``,
        `Thank you! We have received your payment for the service below:`,
        ``,
        `• *Project:* ${projectName}`,
        `• *Service:* ${serviceName}`,
        `• *Payment Date:* ${row?._displayDate || '-'}`,
        `• *Paid Amount:* *${formatINR(entryAmount)}*`,
        `• *Total Quoted:* ${formatINR(quotedVal)}`,
        `• *Total Paid:* ${formatINR(paidTotalVal)}`,
        `• *Pending Balance:* ${formatINR(dueVal)}`
      );
      if (dueVal > 0 && dueDateLabel && dueDateLabel !== '-') {
        bodyLines.push(`• *Next Due Date:* ${dueDateLabel}`);
      }
      if (row?.notes) {
        bodyLines.push(`• *Notes:* ${row.notes}`);
      }
      if (dueVal > 0) {
        bodyLines.push(
          ``,
          `*Pay Remaining via UPI:*`,
          `UPI ID: ${adminUpi}`,
          `Quick Pay: ${upiQuickPayLink}`
        );
      }
    } else {
      bodyLines.push(
        `Hello *${clientName}*,`,
        ``,
        isMissed
          ? `This is a friendly reminder regarding your overdue payment for *${row?.monthLabel || 'the billing cycle'}*:`
          : `This is a friendly reminder regarding your pending balance for the service below:`,
        ``,
        `• *Project:* ${projectName}`,
        `• *Service:* ${serviceName}`,
        `• *Total Quoted:* ${formatINR(quotedVal)}`,
        `• *Paid Amount:* ${formatINR(paidTotalVal)}`,
        `• *Pending / Due Amount:* *${formatINR(dueVal)}*`,
        `• *Due Date:* ${dueDateLabel}`,
        ``,
        `*Pay via UPI:*`,
        `UPI ID: ${adminUpi}`,
        `Quick Pay: ${upiQuickPayLink}`
      );
    }

    if (adminContact) {
      bodyLines.push(``, `Contact: ${adminContact}`);
    }

    const message = formatBrandedWhatsAppMessage(bodyLines);
    const url = buildWhatsAppUrl(client?.phone, message);
    if (!url) {
      this.messageService.add({
        severity: 'warn',
        summary: 'No Phone Number',
        detail: `No valid WhatsApp number saved for ${clientName}.`,
      });
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  sendEmailForProject(p: any, row?: any, event?: Event): void {
    event?.stopPropagation();
    const client = this.selectedClientHistory;
    if (!client?.id || !p?.id) return;
    if (!client.email) {
      this.messageService.add({
        severity: 'warn',
        summary: 'No Email Address',
        detail: `No email address saved for ${client.name || 'this client'}.`,
      });
      return;
    }

    const key = row ? `row-${p.id}-${row.id || row.monthLabel}` : `proj-${p.id}`;
    if (this.sendingEmailKey) return;
    this.sendingEmailKey = key;

    const meta = this.getCachedProjectMeta(p);
    const historyRows = this.getCachedHistory(p).map((h: any) => ({
      date: h.isMissedPlaceholder ? `Due: ${h._formattedDueDate}` : h._displayDate,
      amount: Number(h.amount || 0),
      status: h.isMissedPlaceholder ? `Due (${h.monthLabel})` : 'Paid',
      notes: h.isMissedPlaceholder ? `Due: ${h.monthLabel}` : (h.notes || '-'),
      is_due: !!h.isMissedPlaceholder,
    }));

    const payload: any = {
      client_id: Number(client.id),
      project_id: Number(p.id),
      total_due_override: Number(meta.totalDueAmount ?? meta.remaining ?? 0),
    };
    if (row?.isMissedPlaceholder) {
      payload.due_label = `Due: ${row.monthLabel}`;
      payload.due_amount = Number(row.amount ?? meta.quoted ?? 0);
    } else if (row) {
      payload.payment_id = Number(row.id) < 1000000000000 ? Number(row.id) : null;
      payload.due_label = `Paid Entry (${row._displayDate})`;
      payload.due_amount = Number(meta.totalDueAmount ?? meta.remaining ?? 0);
    } else {
      payload.history = historyRows;
    }

    this.api.sendProjectEmail(payload).subscribe({
      next: (res: any) => {
        this.sendingEmailKey = null;
        this.messageService.add({
          severity: 'success',
          summary: 'Email Sent',
          detail: res?.message || `Email sent to ${client.email}.`,
        });
        this.cdr.markForCheck();
      },
      error: (err: any) => {
        this.sendingEmailKey = null;
        this.messageService.add({
          severity: 'error',
          summary: 'Email Failed',
          detail: err?.error?.message || 'Could not send email.',
        });
        this.cdr.markForCheck();
      },
    });
  }

  openPaidInvoice(p: any, event?: Event): void {
    this.openInvoicePreview(p, undefined, event);
  }

  openInvoicePreview(p: any, dueRow?: any, event?: Event): void {
    event?.stopPropagation();
    const meta = this.getCachedProjectMeta(p);
    const today = formatDateDDMMYYYY(this.formatISODate(new Date()));
    const isDue = !!dueRow?.isMissedPlaceholder;
    const isPaid = !isDue && !!meta.isFullPaid;

    this.invoiceProject = p;
    this.invoiceMeta = meta;
    this.invoiceDueRow = isDue ? dueRow : null;
    this.invoiceIssueDate = today;
    this.invoiceUpiId = this.getAdminUpiId();

    if (isDue) {
      this.invoiceMode = 'due';
      this.invoiceTitle = `Due Invoice — ${dueRow.monthLabel || 'Cycle'}`;
      this.invoiceStatusLabel = 'DUE';
      this.invoiceStatusClass = 'st-unpaid';
      const monthSlug = String(dueRow.monthLabel || 'CYCLE').replace(/[^a-zA-Z0-9]+/g, '').toUpperCase().slice(0, 8);
      this.invoiceRef = `DUE-${String(p.id).padStart(4, '0')}-${monthSlug}`;
      this.invoiceRemaining = Number(dueRow.amount ?? meta.quoted ?? 0);
      this.invoiceHistory = [dueRow];
    } else if (isPaid) {
      this.invoiceMode = 'paid';
      this.invoiceTitle = 'Paid Invoice Preview';
      this.invoiceStatusLabel = 'FULL PAID';
      this.invoiceStatusClass = 'st-paid';
      this.invoiceRef = `INV-${String(p.id).padStart(4, '0')}`;
      this.invoiceRemaining = 0;
      this.invoiceHistory = this.getCachedHistory(p).filter((r: any) => !r.isMissedPlaceholder);
    } else {
      this.invoiceMode = 'project';
      this.invoiceTitle = 'Invoice Preview';
      const hasPaid = Number(meta.paid || 0) > 0;
      this.invoiceStatusLabel = hasPaid ? 'PARTIAL PAID' : 'UNPAID';
      this.invoiceStatusClass = hasPaid ? 'st-partial' : 'st-unpaid';
      this.invoiceRef = `INV-${String(p.id).padStart(4, '0')}`;
      this.invoiceRemaining = Math.max(0, Number(meta.totalDueAmount ?? meta.remaining ?? 0));
      this.invoiceHistory = this.getCachedHistory(p);
    }
    this.cdr.markForCheck();
  }

  private escapeHtml(val: any): string {
    return String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  private sanitizeFilenameSegment(val: any, fallback: string): string {
    const cleaned = String(val ?? '')
      .trim()
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
    return cleaned || fallback;
  }

  async downloadPaidInvoicePdf(silentToast = false): Promise<boolean> {
    const p = this.invoiceProject;
    const meta = this.invoiceMeta;
    const client = this.selectedClientHistory;
    if (!p || !meta || !client || this.isDownloadingInvoicePdf) return false;

    this.isDownloadingInvoicePdf = true;
    this.cdr.markForCheck();

    let hostEl: HTMLDivElement | null = null;
    try {
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
        import('html2canvas'),
        import('jspdf'),
      ]);

      const isDue = this.invoiceMode === 'due';
      const isPaid = this.invoiceMode === 'paid';
      const headingText = isPaid ? 'PAID INVOICE' : isDue ? 'DUE INVOICE' : 'INVOICE SUMMARY';
      const statusText = this.invoiceStatusLabel;
      const statusBg = isPaid ? '#DCFCE7' : this.invoiceStatusClass === 'st-partial' ? '#FEF3C7' : '#FEE2E2';
      const statusFg = isPaid ? '#047857' : this.invoiceStatusClass === 'st-partial' ? '#B45309' : '#B91C1C';
      const statusBd = isPaid ? '#6EE7B7' : this.invoiceStatusClass === 'st-partial' ? '#FCD34D' : '#FCA5A5';

      const rowsHtml = isDue && this.invoiceDueRow
        ? `
          <tr style="background:#FFFFFF;">
            <td style="padding:10px 12px;border-bottom:1px solid #CBD5E1;white-space:nowrap;">${this.escapeHtml(this.invoiceDueRow._formattedDueDate || '-')}</td>
            <td style="padding:10px 12px;border-bottom:1px solid #CBD5E1;font-weight:600;color:#1E293B;">${this.escapeHtml(this.invoiceDueRow.monthLabel ? 'Due: ' + this.invoiceDueRow.monthLabel : 'Due Cycle')}</td>
            <td style="padding:10px 12px;border-bottom:1px solid #CBD5E1;color:#475569;">${this.escapeHtml(meta.frequencyLabel || 'Monthly')}</td>
            <td style="padding:10px 12px;border-bottom:1px solid #CBD5E1;text-align:right;font-weight:800;color:#B91C1C;white-space:nowrap;">${this.escapeHtml(formatINR(this.invoiceRemaining))}</td>
            <td style="padding:10px 12px;border-bottom:1px solid #CBD5E1;text-align:center;color:#B91C1C;font-weight:700;">DUE</td>
          </tr>`
        : this.invoiceHistory
            .map((r: any, idx: number) => {
              const rowDate = r.isMissedPlaceholder ? `Due: ${r._formattedDueDate || '-'}` : (r._displayDate || '-');
              const rowDesc = r.isMissedPlaceholder ? `Due: ${r.monthLabel || 'Cycle'}` : (r.notes || (r._monthInfo?.label || 'Payment Received'));
              const rowFreq = r._freqLabel || meta.frequencyLabel || '-';
              const rowStatus = r.isMissedPlaceholder ? 'DUE' : 'PAID';
              const rowColor = r.isMissedPlaceholder ? '#B91C1C' : '#047857';
              const rowBg = idx % 2 === 1 ? '#F8FAFC' : '#FFFFFF';
              return `
                <tr style="background:${rowBg};">
                  <td style="padding:10px 12px;border-bottom:1px solid #CBD5E1;white-space:nowrap;">${this.escapeHtml(rowDate)}</td>
                  <td style="padding:10px 12px;border-bottom:1px solid #CBD5E1;color:#334155;">${this.escapeHtml(rowDesc)}</td>
                  <td style="padding:10px 12px;border-bottom:1px solid #CBD5E1;color:#475569;">${this.escapeHtml(rowFreq)}</td>
                  <td style="padding:10px 12px;border-bottom:1px solid #CBD5E1;text-align:right;font-weight:700;white-space:nowrap;">${this.escapeHtml(formatINR(r.amount || 0))}</td>
                  <td style="padding:10px 12px;border-bottom:1px solid #CBD5E1;text-align:center;color:${rowColor};font-weight:700;white-space:nowrap;">${rowStatus}</td>
                </tr>`;
            })
            .join('');

      const adminContact = this.getAdminContactPhone();
      const hasBalance = !isPaid && this.invoiceRemaining > 0;

      const summaryHtml = isDue
        ? `
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:18px;align-items:stretch;">
            <div style="background:#F8FAFC;border:1px solid #CBD5E1;border-radius:10px;padding:12px 14px;font-size:12.5px;color:#334155;">
              <div style="font-size:10px;font-weight:800;text-transform:uppercase;color:#64748B;letter-spacing:0.05em;margin-bottom:4px;">Pay via UPI</div>
              <div style="font-weight:700;color:#0F766E;font-size:13.5px;">${this.escapeHtml(this.invoiceUpiId || 'tantrata@upi')}</div>
              <div style="font-size:11.5px;color:#64748B;margin-top:5px;">Please mention Invoice Ref <strong>${this.escapeHtml(this.invoiceRef)}</strong> in UPI remarks.</div>
            </div>
            <div style="display:flex;flex-direction:column;justify-content:center;padding:12px 16px;background:#FEF2F2;border:1px solid #FCA5A5;border-radius:10px;">
              <span style="font-size:12px;font-weight:700;color:#991B1B;">Due Amount (${this.escapeHtml(this.invoiceDueRow?.monthLabel || 'Cycle')})</span>
              <strong style="font-size:20px;font-weight:800;color:#B91C1C;margin-top:2px;">${this.escapeHtml(formatINR(this.invoiceRemaining))}</strong>
            </div>
          </div>`
        : `
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:18px;align-items:stretch;">
            <div style="background:${hasBalance ? '#F0FDFA' : '#ECFDF5'};border:1px solid ${hasBalance ? '#5EEAD4' : '#86EFAC'};border-radius:10px;padding:12px 14px;font-size:12.5px;color:#334155;display:flex;flex-direction:column;justify-content:center;gap:4px;">
              ${
                hasBalance && this.invoiceUpiId
                  ? `<div style="font-size:10px;font-weight:800;text-transform:uppercase;color:#0F766E;letter-spacing:0.05em;">Pay via UPI</div>
                     <div style="font-weight:800;color:#0F766E;font-size:14px;">${this.escapeHtml(this.invoiceUpiId)}</div>
                     <div style="font-size:11.5px;color:#475569;">Please mention Invoice Ref <strong>${this.escapeHtml(this.invoiceRef)}</strong> in UPI remarks.</div>`
                  : `<div style="font-size:10px;font-weight:800;text-transform:uppercase;color:#047857;letter-spacing:0.05em;">Payment Status</div>
                     <div style="font-weight:700;color:#047857;font-size:13px;">Paid in Full &mdash; Thank You!</div>
                     <div style="font-size:11.5px;color:#475569;">Invoice Ref: ${this.escapeHtml(this.invoiceRef)}</div>`
              }
            </div>
            <div style="background:#F8FAFC;border:1px solid #CBD5E1;border-radius:10px;overflow:hidden;font-size:13px;">
              <div style="display:flex;justify-content:space-between;padding:8px 14px;border-bottom:1px solid #CBD5E1;">
                <span style="color:#475569;">Total Quoted</span>
                <strong style="color:#0F172A;">${this.escapeHtml(formatINR(meta.quoted || 0))}</strong>
              </div>
              <div style="display:flex;justify-content:space-between;padding:8px 14px;border-bottom:1px solid #CBD5E1;background:#ECFDF5;">
                <span style="color:#047857;font-weight:600;">Total Paid</span>
                <strong style="color:#047857;">${this.escapeHtml(formatINR(meta.paid || 0))}</strong>
              </div>
              <div style="display:flex;justify-content:space-between;padding:10px 14px;background:${hasBalance ? '#FEF2F2' : '#ECFDF5'};">
                <span style="color:${hasBalance ? '#B91C1C' : '#047857'};font-weight:700;">Balance Due</span>
                <strong style="font-size:15px;color:${hasBalance ? '#B91C1C' : '#047857'};">${this.escapeHtml(formatINR(this.invoiceRemaining))}</strong>
              </div>
            </div>
          </div>`;

      const upiBlock = '';

      hostEl = document.createElement('div');
      hostEl.style.position = 'fixed';
      hostEl.style.left = '-10000px';
      hostEl.style.top = '0';
      hostEl.style.width = '780px';
      hostEl.style.padding = '24px';
      hostEl.style.background = '#FFFFFF';
      hostEl.style.fontFamily = 'Arial, Helvetica, sans-serif';
      hostEl.style.color = '#1E293B';
      hostEl.style.boxSizing = 'border-box';
      hostEl.innerHTML = `
        <div style="border:1px solid #CBD5E1;border-radius:12px;overflow:hidden;background:#FFFFFF;">
          <div style="background:#0F766E;color:#FFFFFF;padding:22px 28px;border-bottom:4px solid #14B8A6;display:flex;justify-content:space-between;align-items:center;">
            <div>
              <div style="font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#CCFBF1;font-weight:700;">Tantrata Solution Pvt. Ltd.</div>
              <div style="font-size:23px;font-weight:800;margin-top:4px;">${headingText}</div>
              <div style="font-size:12px;margin-top:4px;color:#E6F7F5;">Ref: ${this.escapeHtml(this.invoiceRef)} &bull; Issued: ${this.escapeHtml(this.invoiceIssueDate)}</div>
            </div>
            <div style="background:${statusBg};color:${statusFg};border:1px solid ${statusBd};padding:6px 15px;border-radius:999px;font-weight:800;font-size:12px;letter-spacing:0.06em;">${this.escapeHtml(statusText)}</div>
          </div>
          <div style="padding:24px 28px;">
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-bottom:20px;font-size:13px;line-height:1.5;">
              <div style="background:#F8FAFC;border:1px solid #CBD5E1;border-radius:10px;padding:12px 14px;">
                <div style="color:#64748B;font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:0.05em;">Billed To</div>
                <div style="font-weight:700;font-size:15px;margin-top:4px;color:#0F172A;">${this.escapeHtml(client.name || '')}</div>
                ${client.company_name ? `<div style="color:#334155;">${this.escapeHtml(client.company_name)}</div>` : ''}
                ${client.phone ? `<div style="color:#475569;">${this.escapeHtml(client.phone)}</div>` : ''}
                ${client.email ? `<div style="color:#475569;">${this.escapeHtml(client.email)}</div>` : ''}
              </div>
              <div style="background:#F8FAFC;border:1px solid #CBD5E1;border-radius:10px;padding:12px 14px;">
                <div style="color:#64748B;font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:0.05em;">Project Summary</div>
                <div style="font-weight:700;font-size:15px;margin-top:4px;color:#0F172A;">${this.escapeHtml(p.project_name || '')}</div>
                <div style="color:#0F766E;font-weight:600;">${this.escapeHtml(meta.serviceType || '')}</div>
                <div style="color:#475569;">Frequency: ${this.escapeHtml(meta.frequencyLabel || '')}</div>
                <div style="color:#475569;">${isDue && this.invoiceDueRow?._formattedDueDate ? `Due Date: <strong style="color:#B91C1C;">${this.escapeHtml(this.invoiceDueRow._formattedDueDate)}</strong>` : `${this.escapeHtml(meta.startDateLabel || '-')} &rarr; ${this.escapeHtml(meta.dueDateLabel || '-')}`}</div>
              </div>
            </div>
            <table style="width:100%;border-collapse:collapse;font-size:12.5px;border:1px solid #CBD5E1;">
              <thead>
                <tr style="background:#E2E8F0;color:#334155;text-transform:uppercase;font-size:10.5px;">
                  <th style="padding:10px 12px;text-align:left;border-bottom:1.5px solid #CBD5E1;">Date</th>
                  <th style="padding:10px 12px;text-align:left;border-bottom:1.5px solid #CBD5E1;">Description / Cycle</th>
                  <th style="padding:10px 12px;text-align:left;border-bottom:1.5px solid #CBD5E1;">Frequency</th>
                  <th style="padding:10px 12px;text-align:right;border-bottom:1.5px solid #CBD5E1;">Amount</th>
                  <th style="padding:10px 12px;text-align:center;border-bottom:1.5px solid #CBD5E1;">Status</th>
                </tr>
              </thead>
              <tbody>${rowsHtml || '<tr><td colspan="5" style="padding:12px;color:#64748B;">No payment rows recorded yet.</td></tr>'}</tbody>
            </table>
            ${summaryHtml}
            ${upiBlock}
            <div style="margin-top:24px;padding-top:12px;border-top:1px solid #CBD5E1;font-size:12px;color:#64748B;display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;">
              <span>Thank you for your business! &bull; Tantrata Solution Pvt. Ltd.</span>
              ${adminContact ? `<span>Contact: ${this.escapeHtml(adminContact)}</span>` : ''}
            </div>
          </div>
        </div>
      `;
      document.body.appendChild(hostEl);

      const canvas = await html2canvas(hostEl, {
        scale: 2,
        backgroundColor: '#FFFFFF',
        useCORS: true,
        logging: false,
      });

      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF({ orientation: 'p', unit: 'mm', format: 'a4' });
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const imgWidth = pageWidth;
      const imgHeight = (canvas.height * imgWidth) / canvas.width;

      let heightLeft = imgHeight;
      let position = 0;
      pdf.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight);
      heightLeft -= pageHeight;

      while (heightLeft > 0) {
        position = heightLeft - imgHeight;
        pdf.addPage();
        pdf.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight);
        heightLeft -= pageHeight;
      }

      const safeProject = this.sanitizeFilenameSegment(p.project_name, 'Project');
      const safeClient = this.sanitizeFilenameSegment(client.name, 'Client');
      const prefix = isDue ? `Due_${this.sanitizeFilenameSegment(this.invoiceDueRow?.monthLabel, 'Cycle')}` : 'Invoice';
      const filename = `${prefix}_${safeProject}_${safeClient}.pdf`;
      pdf.save(filename);

      if (!silentToast) {
        this.messageService.add({
          severity: 'success',
          summary: 'PDF Saved',
          detail: `${filename} downloaded.`,
        });
      }
      return true;
    } catch (err: any) {
      this.messageService.add({
        severity: 'error',
        summary: 'PDF Download Failed',
        detail: err?.message || 'Could not generate invoice PDF.',
      });
      return false;
    } finally {
      if (hostEl && hostEl.parentNode) {
        hostEl.parentNode.removeChild(hostEl);
      }
      this.isDownloadingInvoicePdf = false;
      this.cdr.markForCheck();
    }
  }

  sendPaidInvoiceEmail(): void {
    const p = this.invoiceProject;
    const meta = this.invoiceMeta;
    const client = this.selectedClientHistory;
    if (!p?.id || !meta || !client?.id || this.isSendingInvoiceEmail) return;

    if (!client.email) {
      this.messageService.add({
        severity: 'warn',
        summary: 'No Email Address',
        detail: `No email address saved for ${client.name || 'this client'}.`,
      });
      return;
    }

    this.isSendingInvoiceEmail = true;
    this.cdr.markForCheck();

    const isDue = this.invoiceMode === 'due';
    const isPaid = this.invoiceMode === 'paid';
    const historyRows = isDue
      ? []
      : this.invoiceHistory.map((r: any) => ({
          date: r.isMissedPlaceholder ? `Due: ${r._formattedDueDate || '-'}` : (r._displayDate || '-'),
          amount: Number(r.amount || 0),
          frequency: r._freqLabel || meta.frequencyLabel || '-',
          status: r.isMissedPlaceholder ? 'DUE' : 'Paid',
          notes: r.isMissedPlaceholder ? `Due: ${r.monthLabel || 'Cycle'}` : (r.notes || '-'),
          is_due: !!r.isMissedPlaceholder,
        }));

    this.api
      .sendProjectEmail({
        client_id: Number(client.id),
        project_id: Number(p.id),
        is_paid_invoice: isPaid,
        invoice_mode: this.invoiceMode,
        invoice_status: this.invoiceStatusLabel,
        invoice_ref: this.invoiceRef,
        frequency: meta.frequencyLabel || '-',
        start_date: meta.startDateLabel || '-',
        project_due_date: meta.dueDateLabel || '-',
        total_paid_override: Number(meta.paid || 0),
        total_due_override: Number(this.invoiceRemaining || 0),
        due_label: isDue ? (this.invoiceDueRow?.monthLabel ? `Due: ${this.invoiceDueRow.monthLabel}` : 'Due Cycle') : null,
        due_date: isDue ? (this.invoiceDueRow?._formattedDueDate || null) : null,
        due_amount: isDue ? Number(this.invoiceRemaining || 0) : null,
        upi_id: !isPaid ? this.invoiceUpiId : null,
        history: historyRows,
      })
      .pipe(
        timeout(15000),
        finalize(() => {
          this.isSendingInvoiceEmail = false;
          this.cdr.markForCheck();
        })
      )
      .subscribe({
        next: (res: any) => {
          this.messageService.add({
            severity: 'success',
            summary: 'Invoice Email Sent',
            detail: res?.message || `Invoice sent to ${client.email}.`,
          });
        },
        error: (err: any) => {
          const isTimeout = err?.name === 'TimeoutError';
          this.messageService.add({
            severity: 'error',
            summary: isTimeout ? 'Request Timed Out' : 'Send Failed',
            detail: isTimeout
              ? 'Request timed out or failed — please try again.'
              : err?.error?.message || 'Request timed out or failed — please try again.',
          });
        },
      });
  }

  copyInvoiceUpi(): void {
    const upi = (this.invoiceUpiId || 'tantrata@upi').trim();
    if (!upi) return;
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(upi).then(() => {
        this.copiedUpi = true;
        this.messageService.add({ severity: 'success', summary: 'Copied', detail: `UPI ID "${upi}" copied.` });
        this.cdr.markForCheck();
        setTimeout(() => {
          this.copiedUpi = false;
          this.cdr.markForCheck();
        }, 2000);
      });
    } else {
      this.messageService.add({ severity: 'info', summary: 'UPI ID', detail: upi });
    }
  }

  private buildInvoiceWhatsAppCaption(): string {
    const p = this.invoiceProject;
    const meta = this.invoiceMeta;
    const client = this.selectedClientHistory;
    const clientName = client?.name || 'Client';
    const isDue = this.invoiceMode === 'due';
    const isPaid = this.invoiceMode === 'paid';
    const lines: string[] = [
      `Hello *${clientName}*,`,
      ``,
      `Here is your *${isPaid ? 'Paid Invoice' : isDue ? 'Due Invoice' : 'Invoice Summary'}* from Tantrata Solution Pvt. Ltd.:`,
      ``,
      `• *Invoice Ref:* ${this.invoiceRef}`,
      `• *Status:* *${this.invoiceStatusLabel}*`,
      `• *Project:* ${p?.project_name || 'Project'}`,
      `• *Service:* ${meta?.serviceType || 'Service'}`,
      `• *Frequency:* ${meta?.frequencyLabel || '-'}`,
    ];

    if (isDue && this.invoiceDueRow) {
      lines.push(
        `• *Due Cycle:* ${this.invoiceDueRow.monthLabel || '-'}`,
        `• *Due Date:* ${this.invoiceDueRow._formattedDueDate || '-'}`,
        `• *Due Amount:* *${formatINR(this.invoiceRemaining)}*`
      );
    } else {
      lines.push(
        `• *Total Quoted:* ${formatINR(meta?.quoted || 0)}`,
        `• *Total Paid:* ${formatINR(meta?.paid || 0)}`,
        `• *Balance Due:* *${formatINR(this.invoiceRemaining)}*`
      );
      const paidDates = this.invoiceHistory
        .filter((r: any) => !r.isMissedPlaceholder && r._displayDate)
        .map((r: any) => `${r._displayDate} (${formatINR(r.amount || 0)})`);
      if (paidDates.length) {
        lines.push(`• *Payments:* ${paidDates.join(', ')}`);
      }
    }

    if (!isPaid && this.invoiceRemaining > 0 && this.invoiceUpiId) {
      lines.push(``, `*Pay via UPI:* ${this.invoiceUpiId}`);
    }

    const adminContact = this.getAdminContactPhone();
    if (adminContact) {
      lines.push(``, `Contact: ${adminContact}`);
    }

    return formatBrandedWhatsAppMessage(lines);
  }

  private async generateInvoicePdfArtifact(): Promise<{ pdf: any; filename: string; base64: string } | null> {
    const p = this.invoiceProject;
    const meta = this.invoiceMeta;
    const client = this.selectedClientHistory;
    if (!p || !meta || !client) return null;

    let hostEl: HTMLDivElement | null = null;
    try {
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
        import('html2canvas'),
        import('jspdf'),
      ]);

      const isDue = this.invoiceMode === 'due';
      const isPaid = this.invoiceMode === 'paid';
      const headingText = isPaid ? 'PAID INVOICE' : isDue ? 'DUE INVOICE' : 'INVOICE';
      const statusText = this.invoiceStatusLabel;
      const statusBg = isPaid ? '#DCFCE7' : this.invoiceStatusClass === 'st-partial' ? '#FEF3C7' : '#FEE2E2';
      const statusFg = isPaid ? '#047857' : this.invoiceStatusClass === 'st-partial' ? '#B45309' : '#B91C1C';
      const statusBd = isPaid ? '#6EE7B7' : this.invoiceStatusClass === 'st-partial' ? '#FCD34D' : '#FCA5A5';

      const fallbackLineItem = `
        <tr style="background:#FFFFFF;">
          <td style="padding:10px 12px;border-bottom:1px solid #CBD5E1;white-space:nowrap;">${this.escapeHtml(meta.startDateLabel || this.invoiceIssueDate || '-')}</td>
          <td style="padding:10px 12px;border-bottom:1px solid #CBD5E1;font-weight:600;color:#1E293B;">${this.escapeHtml(p.project_name || 'Project')} — ${this.escapeHtml(meta.serviceType || 'Service')}</td>
          <td style="padding:10px 12px;border-bottom:1px solid #CBD5E1;color:#475569;">${this.escapeHtml(meta.frequencyLabel || '-')}</td>
          <td style="padding:10px 12px;border-bottom:1px solid #CBD5E1;text-align:right;font-weight:700;white-space:nowrap;">${this.escapeHtml(formatINR(meta.quoted || 0))}</td>
          <td style="padding:10px 12px;border-bottom:1px solid #CBD5E1;text-align:center;color:${statusFg};font-weight:700;white-space:nowrap;">${this.escapeHtml(statusText)}</td>
        </tr>`;

      const rowsHtml = isDue && this.invoiceDueRow
        ? `
          <tr style="background:#FFFFFF;">
            <td style="padding:10px 12px;border-bottom:1px solid #CBD5E1;white-space:nowrap;">${this.escapeHtml(this.invoiceDueRow._formattedDueDate || '-')}</td>
            <td style="padding:10px 12px;border-bottom:1px solid #CBD5E1;font-weight:600;color:#1E293B;">${this.escapeHtml(this.invoiceDueRow.monthLabel ? 'Due: ' + this.invoiceDueRow.monthLabel : 'Due Cycle')}</td>
            <td style="padding:10px 12px;border-bottom:1px solid #CBD5E1;color:#475569;">${this.escapeHtml(meta.frequencyLabel || 'Monthly')}</td>
            <td style="padding:10px 12px;border-bottom:1px solid #CBD5E1;text-align:right;font-weight:800;color:#B91C1C;white-space:nowrap;">${this.escapeHtml(formatINR(this.invoiceRemaining))}</td>
            <td style="padding:10px 12px;border-bottom:1px solid #CBD5E1;text-align:center;color:#B91C1C;font-weight:700;">DUE</td>
          </tr>`
        : this.invoiceHistory.length
        ? this.invoiceHistory
            .map((r: any, idx: number) => {
              const rowDate = r.isMissedPlaceholder ? `Due: ${r._formattedDueDate || '-'}` : (r._displayDate || '-');
              const rowDesc = r.isMissedPlaceholder ? `Due: ${r.monthLabel || 'Cycle'}` : (r.notes || (r._monthInfo?.label || 'Payment Received'));
              const rowFreq = r._freqLabel || meta.frequencyLabel || '-';
              const rowStatus = r.isMissedPlaceholder ? 'DUE' : 'PAID';
              const rowColor = r.isMissedPlaceholder ? '#B91C1C' : '#047857';
              const rowBg = idx % 2 === 1 ? '#F8FAFC' : '#FFFFFF';
              return `
                <tr style="background:${rowBg};">
                  <td style="padding:10px 12px;border-bottom:1px solid #CBD5E1;white-space:nowrap;">${this.escapeHtml(rowDate)}</td>
                  <td style="padding:10px 12px;border-bottom:1px solid #CBD5E1;color:#334155;">${this.escapeHtml(rowDesc)}</td>
                  <td style="padding:10px 12px;border-bottom:1px solid #CBD5E1;color:#475569;">${this.escapeHtml(rowFreq)}</td>
                  <td style="padding:10px 12px;border-bottom:1px solid #CBD5E1;text-align:right;font-weight:700;white-space:nowrap;">${this.escapeHtml(formatINR(r.amount || 0))}</td>
                  <td style="padding:10px 12px;border-bottom:1px solid #CBD5E1;text-align:center;color:${rowColor};font-weight:700;white-space:nowrap;">${rowStatus}</td>
                </tr>`;
            })
            .join('')
        : fallbackLineItem;

      const adminContact = this.getAdminContactPhone();
      const hasBalance = !isPaid && this.invoiceRemaining > 0;
      const dueDateHeader = isDue && this.invoiceDueRow?._formattedDueDate ? this.invoiceDueRow._formattedDueDate : (meta.dueDateLabel || '-');

      const summaryHtml = isDue
        ? `
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:18px;align-items:stretch;">
            <div style="background:#F8FAFC;border:1px solid #CBD5E1;border-radius:10px;padding:12px 14px;font-size:12.5px;color:#334155;">
              <div style="font-size:10px;font-weight:800;text-transform:uppercase;color:#64748B;letter-spacing:0.05em;margin-bottom:4px;">Pay via UPI</div>
              <div style="font-weight:700;color:#0F766E;font-size:13.5px;">${this.escapeHtml(this.invoiceUpiId || 'tantrata@upi')}</div>
              <div style="font-size:11.5px;color:#64748B;margin-top:5px;">Please mention Invoice Ref <strong>${this.escapeHtml(this.invoiceRef)}</strong> in UPI remarks.</div>
            </div>
            <div style="display:flex;flex-direction:column;justify-content:center;padding:12px 16px;background:#FEF2F2;border:1px solid #FCA5A5;border-radius:10px;">
              <span style="font-size:12px;font-weight:700;color:#991B1B;">Due Amount (${this.escapeHtml(this.invoiceDueRow?.monthLabel || 'Cycle')})</span>
              <strong style="font-size:20px;font-weight:800;color:#B91C1C;margin-top:2px;">${this.escapeHtml(formatINR(this.invoiceRemaining))}</strong>
            </div>
          </div>`
        : `
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:18px;align-items:stretch;">
            <div style="background:${hasBalance ? '#F0FDFA' : '#ECFDF5'};border:1px solid ${hasBalance ? '#5EEAD4' : '#86EFAC'};border-radius:10px;padding:12px 14px;font-size:12.5px;color:#334155;display:flex;flex-direction:column;justify-content:center;gap:4px;">
              ${
                hasBalance && this.invoiceUpiId
                  ? `<div style="font-size:10px;font-weight:800;text-transform:uppercase;color:#0F766E;letter-spacing:0.05em;">Pay via UPI</div>
                     <div style="font-weight:800;color:#0F766E;font-size:14px;">${this.escapeHtml(this.invoiceUpiId)}</div>
                     <div style="font-size:11.5px;color:#475569;">Please mention Invoice Ref <strong>${this.escapeHtml(this.invoiceRef)}</strong> in UPI remarks.</div>`
                  : `<div style="font-size:10px;font-weight:800;text-transform:uppercase;color:#047857;letter-spacing:0.05em;">Payment Status</div>
                     <div style="font-weight:700;color:#047857;font-size:13px;">Paid in Full &mdash; Thank You!</div>
                     <div style="font-size:11.5px;color:#475569;">Invoice Ref: ${this.escapeHtml(this.invoiceRef)}</div>`
              }
            </div>
            <div style="background:#F8FAFC;border:1px solid #CBD5E1;border-radius:10px;overflow:hidden;font-size:13px;">
              <div style="display:flex;justify-content:space-between;padding:8px 14px;border-bottom:1px solid #CBD5E1;">
                <span style="color:#475569;">Total Quoted</span>
                <strong style="color:#0F172A;">${this.escapeHtml(formatINR(meta.quoted || 0))}</strong>
              </div>
              <div style="display:flex;justify-content:space-between;padding:8px 14px;border-bottom:1px solid #CBD5E1;background:#ECFDF5;">
                <span style="color:#047857;font-weight:600;">Total Paid</span>
                <strong style="color:#047857;">${this.escapeHtml(formatINR(meta.paid || 0))}</strong>
              </div>
              <div style="display:flex;justify-content:space-between;padding:10px 14px;background:${hasBalance ? '#FEF2F2' : '#ECFDF5'};">
                <span style="color:${hasBalance ? '#B91C1C' : '#047857'};font-weight:700;">Balance Due</span>
                <strong style="font-size:15px;color:${hasBalance ? '#B91C1C' : '#047857'};">${this.escapeHtml(formatINR(this.invoiceRemaining))}</strong>
              </div>
            </div>
          </div>`;

      const upiBlock = '';

      hostEl = document.createElement('div');
      hostEl.style.position = 'fixed';
      hostEl.style.left = '-10000px';
      hostEl.style.top = '0';
      hostEl.style.width = '780px';
      hostEl.style.padding = '24px';
      hostEl.style.background = '#FFFFFF';
      hostEl.style.fontFamily = 'Arial, Helvetica, sans-serif';
      hostEl.style.color = '#1E293B';
      hostEl.style.boxSizing = 'border-box';
      hostEl.innerHTML = `
        <div style="border:1px solid #CBD5E1;border-radius:12px;overflow:hidden;background:#FFFFFF;">
          <div style="background:#0F766E;color:#FFFFFF;padding:22px 28px;border-bottom:4px solid #14B8A6;display:flex;justify-content:space-between;align-items:center;">
            <div style="display:flex;align-items:center;gap:14px;">
              <div style="width:42px;height:42px;border-radius:10px;background:#14B8A6;color:#FFFFFF;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:20px;">T</div>
              <div>
                <div style="font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#CCFBF1;font-weight:700;">Tantrata Solution Pvt. Ltd.</div>
                <div style="font-size:22px;font-weight:800;margin-top:2px;">${headingText}</div>
                <div style="font-size:11.5px;margin-top:3px;color:#E6F7F5;">Ref: ${this.escapeHtml(this.invoiceRef)} &bull; Issued: ${this.escapeHtml(this.invoiceIssueDate)}${!isPaid && dueDateHeader && dueDateHeader !== '-' ? ` &bull; Due: ${this.escapeHtml(dueDateHeader)}` : ''}</div>
              </div>
            </div>
            <div style="background:${statusBg};color:${statusFg};border:1px solid ${statusBd};padding:6px 15px;border-radius:999px;font-weight:800;font-size:12px;letter-spacing:0.06em;">${this.escapeHtml(statusText)}</div>
          </div>
          <div style="padding:24px 28px;">
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-bottom:20px;font-size:13px;line-height:1.5;">
              <div style="background:#F8FAFC;border:1px solid #CBD5E1;border-radius:10px;padding:12px 14px;">
                <div style="color:#64748B;font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:0.05em;">Billed To</div>
                <div style="font-weight:700;font-size:15px;margin-top:4px;color:#0F172A;">${this.escapeHtml(client.name || '')}</div>
                ${client.company_name ? `<div style="color:#334155;">${this.escapeHtml(client.company_name)}</div>` : ''}
                ${client.phone ? `<div style="color:#475569;">${this.escapeHtml(client.phone)}</div>` : ''}
                ${client.email ? `<div style="color:#475569;">${this.escapeHtml(client.email)}</div>` : ''}
              </div>
              <div style="background:#F8FAFC;border:1px solid #CBD5E1;border-radius:10px;padding:12px 14px;">
                <div style="color:#64748B;font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:0.05em;">Project Summary</div>
                <div style="font-weight:700;font-size:15px;margin-top:4px;color:#0F172A;">${this.escapeHtml(p.project_name || '')}</div>
                <div style="color:#0F766E;font-weight:600;">${this.escapeHtml(meta.serviceType || '')}</div>
                <div style="color:#475569;">Frequency: ${this.escapeHtml(meta.frequencyLabel || '')}</div>
                <div style="color:#475569;">${isDue && this.invoiceDueRow?._formattedDueDate ? `Due Date: <strong style="color:#B91C1C;">${this.escapeHtml(this.invoiceDueRow._formattedDueDate)}</strong>` : `${this.escapeHtml(meta.startDateLabel || '-')} &rarr; ${this.escapeHtml(meta.dueDateLabel || '-')}`}</div>
              </div>
            </div>
            <table style="width:100%;border-collapse:collapse;font-size:12.5px;border:1px solid #CBD5E1;">
              <thead>
                <tr style="background:#EEF2F6;color:#334155;text-transform:uppercase;font-size:10.5px;">
                  <th style="padding:10px 12px;text-align:left;border-bottom:1.5px solid #CBD5E1;">Date</th>
                  <th style="padding:10px 12px;text-align:left;border-bottom:1.5px solid #CBD5E1;">Description / Cycle</th>
                  <th style="padding:10px 12px;text-align:left;border-bottom:1.5px solid #CBD5E1;">Frequency</th>
                  <th style="padding:10px 12px;text-align:right;border-bottom:1.5px solid #CBD5E1;">Amount</th>
                  <th style="padding:10px 12px;text-align:center;border-bottom:1.5px solid #CBD5E1;">Status</th>
                </tr>
              </thead>
              <tbody>${rowsHtml}</tbody>
            </table>
            ${summaryHtml}
            ${upiBlock}
            <div style="margin-top:24px;padding-top:12px;border-top:1px solid #CBD5E1;font-size:12px;color:#64748B;display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;">
              <span>Thank you for your business! &bull; Tantrata Solution Pvt. Ltd.</span>
              ${adminContact ? `<span>Contact: ${this.escapeHtml(adminContact)}</span>` : ''}
            </div>
          </div>
        </div>
      `;
      document.body.appendChild(hostEl);

      const canvas = await html2canvas(hostEl, { scale: 2, backgroundColor: '#FFFFFF', useCORS: true, logging: false });
      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF({ orientation: 'p', unit: 'mm', format: 'a4' });
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const imgWidth = pageWidth;
      const imgHeight = (canvas.height * imgWidth) / canvas.width;
      let heightLeft = imgHeight;
      let position = 0;
      pdf.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight);
      heightLeft -= pageHeight;
      while (heightLeft > 0) {
        position = heightLeft - imgHeight;
        pdf.addPage();
        pdf.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight);
        heightLeft -= pageHeight;
      }

      const safeProject = this.sanitizeFilenameSegment(p.project_name, 'Project');
      const safeClient = this.sanitizeFilenameSegment(client.name, 'Client');
      const prefix = isDue ? `Due_${this.sanitizeFilenameSegment(this.invoiceDueRow?.monthLabel, 'Cycle')}` : 'Invoice';
      const filename = `${prefix}_${safeProject}_${safeClient}.pdf`;
      const dataUri = pdf.output('datauristring');
      const base64 = dataUri.includes(',') ? dataUri.split(',')[1] : dataUri;

      return { pdf, filename, base64 };
    } finally {
      if (hostEl && hostEl.parentNode) {
        hostEl.parentNode.removeChild(hostEl);
      }
    }
  }

  async sendInvoiceWhatsApp(alsoDownloadPdf = true): Promise<void> {
    const p = this.invoiceProject;
    const meta = this.invoiceMeta;
    const client = this.selectedClientHistory;
    if (!p || !meta || !client || this.isSendingInvoiceBoth || this.isSendingInvoiceEmail) return;

    const caption = this.buildInvoiceWhatsAppCaption();
    const url = buildWhatsAppUrl(client?.phone, caption);
    if (!url) {
      this.messageService.add({
        severity: 'warn',
        summary: 'No Phone Number',
        detail: `No valid WhatsApp number saved for ${client.name || 'Client'}.`,
      });
      return;
    }

    if (alsoDownloadPdf && !this.isDownloadingInvoicePdf) {
      const saved = await this.downloadPaidInvoicePdf(true);
      if (saved) {
        this.messageService.add({
          severity: 'info',
          summary: 'WhatsApp API not configured',
          detail: 'WhatsApp API not configured — downloaded PDF & opened WhatsApp Web.',
        });
      }
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  sendInvoiceBoth(): void {
    const p = this.invoiceProject;
    const meta = this.invoiceMeta;
    const client = this.selectedClientHistory;
    if (!p?.id || !meta || !client?.id || this.isSendingInvoiceBoth || this.isSendingInvoiceEmail) return;

    this.isSendingInvoiceBoth = true;
    this.cdr.markForCheck();

    const isDue = this.invoiceMode === 'due';
    const caption = this.buildInvoiceWhatsAppCaption();
    const historyRows = isDue
      ? []
      : this.invoiceHistory.map((r: any) => ({
          date: r.isMissedPlaceholder ? `Due: ${r._formattedDueDate || '-'}` : (r._displayDate || '-'),
          amount: Number(r.amount || 0),
          frequency: r._freqLabel || meta.frequencyLabel || '-',
          status: r.isMissedPlaceholder ? 'DUE' : 'Paid',
          notes: r.isMissedPlaceholder ? `Due: ${r.monthLabel || 'Cycle'}` : (r.notes || '-'),
          is_due: !!r.isMissedPlaceholder,
        }));

    // Fast lightweight JSON call — never blocks UI thread with html2canvas during Send Both
    this.api
      .sendInvoiceBoth({
        client_id: Number(client.id),
        project_id: Number(p.id),
        invoice_mode: this.invoiceMode,
        invoice_status: this.invoiceStatusLabel,
        invoice_ref: this.invoiceRef,
        frequency: meta.frequencyLabel || '-',
        start_date: meta.startDateLabel || '-',
        project_due_date: meta.dueDateLabel || '-',
        due_label: isDue ? (this.invoiceDueRow?.monthLabel ? `Due: ${this.invoiceDueRow.monthLabel}` : 'Due Cycle') : null,
        due_date: isDue ? (this.invoiceDueRow?._formattedDueDate || null) : null,
        due_amount: isDue ? Number(this.invoiceRemaining || 0) : null,
        total_paid_override: Number(meta.paid || 0),
        total_due_override: Number(this.invoiceRemaining || 0),
        upi_id: this.invoiceUpiId || 'tantrata@upi',
        history: historyRows,
        whatsapp_caption: caption,
        send_email: true,
        send_whatsapp: true,
      })
      .pipe(
        timeout(15000),
        finalize(() => {
          this.isSendingInvoiceBoth = false;
          this.cdr.markForCheck();
        })
      )
      .subscribe({
        next: (res: any) => {
          if (res?.email_sent) {
            this.messageService.add({ severity: 'success', summary: 'Email Sent', detail: res.email_message || res.message });
          } else {
            this.messageService.add({ severity: 'warn', summary: 'Email Status', detail: res?.email_message || 'Email not sent.' });
          }

          const waConfigured = res?.whatsapp_api_configured ?? res?.whatsapp_configured;
          if (res?.whatsapp_sent) {
            this.messageService.add({ severity: 'success', summary: 'WhatsApp Sent', detail: res.whatsapp_message });
          } else if (waConfigured === false) {
            this.messageService.add({
              severity: 'info',
              summary: 'WhatsApp Bot Not Configured',
              detail: 'Set WHATSAPP_PROVIDER=bot in backend/.env and run whatsapp-bot for automatic WhatsApp PDF delivery.',
            });
          } else {
            this.messageService.add({ severity: 'warn', summary: 'WhatsApp Status', detail: res?.whatsapp_message || 'WhatsApp not sent.' });
          }
        },
        error: (err: any) => {
          const isTimeout = err?.name === 'TimeoutError';
          this.messageService.add({
            severity: 'error',
            summary: isTimeout ? 'Request Timed Out' : 'Send Failed',
            detail: isTimeout
              ? 'Request timed out or failed — please try again.'
              : err?.error?.message || 'Request timed out or failed — please try again.',
          });
        },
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
    const oldTotalCost = this.getProjectQuoted(p);
    const oldFreqLabel = this.getFrequencyLabel(this.getProjectFrequency(p));
    const oldStatus = p.status || 'Unpaid';
    const newTotalCost = f.total_price_quoted !== '' && f.total_price_quoted !== null ? Number(f.total_price_quoted) : oldTotalCost;
    const newFreqLabel = this.getFrequencyLabel(f.frequency || this.getProjectFrequency(p));
    const billingChanges: Array<{ field: string; from?: string; to?: string }> = [];
    if (Math.abs(newTotalCost - oldTotalCost) > 0.001) {
      billingChanges.push({ field: 'Total Quoted', from: formatINR(oldTotalCost), to: formatINR(newTotalCost) });
    }
    if (newFreqLabel !== oldFreqLabel) {
      billingChanges.push({ field: 'Frequency', from: oldFreqLabel, to: newFreqLabel });
    }
    if ((f.status || 'Unpaid') !== oldStatus) {
      billingChanges.push({ field: 'Status', from: oldStatus, to: f.status || 'Unpaid' });
    }
    if (!billingChanges.length) {
      billingChanges.push({ field: 'Total Quoted', to: formatINR(newTotalCost) });
    }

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
      meta: {
        project_id: p.id,
        total_quoted: newTotalCost,
        changes: billingChanges,
      },
    });
    this.messageService.add({ severity: 'success', summary: 'Updated', detail: 'Billing details updated.' });

    this.editingBillingProject = null;
    this.cdr.markForCheck();
  }

  openAddPaymentModal(p: any, event?: Event, dueRow?: any): void {
    event?.stopPropagation();
    const bills = this.getBillingsForProject(p);
    const lastBill = bills?.[0];
    const freq = this.normalizeFrequency(this.getProjectFrequency(p));
    const totalQuoted = this.getProjectQuoted(p);
    const alreadyPaid = this.getProjectPaid(p);
    const remaining = Math.max(0, Math.round((totalQuoted - alreadyPaid) * 100) / 100);
    if (totalQuoted > 0 && remaining <= 0) {
      this.messageService.add({
        severity: 'info',
        summary: 'Fully Paid',
        detail: 'This project is already fully paid. No additional payment can be recorded.',
      });
      return;
    }

    const todayIso = new Date().toISOString().slice(0, 10);
    const isDueMonthRow = !!dueRow?.isMissedPlaceholder;
    const dueMonthStart =
      isDueMonthRow && dueRow?.expectedDueDate
        ? String(dueRow.expectedDueDate).slice(0, 10)
        : null;
    const chainedStart = !dueMonthStart && !!lastBill?.renewal_date;
    const startDate = dueMonthStart || (lastBill?.renewal_date || p.start_date || todayIso).slice(0, 10);
    const nextDue = this.calcNextDueDate(startDate, freq);

    let defaultAmount: number | null = null;
    if (isDueMonthRow) {
      const rowParsed = parseInrAmount(dueRow?.amount);
      const rowAmt = Math.round(((Number.isFinite(rowParsed) && rowParsed > 0 ? rowParsed : totalQuoted) || 0) * 100) / 100;
      if (totalQuoted > 0 && remaining > 0) {
        defaultAmount = Math.min(rowAmt > 0 ? rowAmt : remaining, remaining);
      } else if (rowAmt > 0) {
        defaultAmount = rowAmt;
      }
    } else if (remaining > 0) {
      defaultAmount = remaining;
    } else if (totalQuoted > 0) {
      defaultAmount = Math.round(totalQuoted * 100) / 100;
    }

    this.paymentAmountError = '';
    this.paymentAmountExceedsLimit = false;
    this.modalHasQuotedCap = totalQuoted > 0;
    this.modalMaxPayable = remaining;
    this.editingPaymentEntry = { isNew: true, project: p };
    this.paymentAutoStart = chainedStart && (freq === 'monthly' || freq === 'yearly');
    this.paymentAutoDue = !!nextDue && (freq === 'monthly' || freq === 'yearly');
    this.paymentEntryForm = {
      total_price_quoted: defaultAmount,
      amount: defaultAmount,
      frequency: freq,
      payment_date: todayIso,
      billing_date: startDate,
      renewal_date: nextDue || '',
      notes: isDueMonthRow && dueRow?.monthLabel ? `Payment for ${dueRow.monthLabel}` : '',
    };
    this.cdr.markForCheck();
  }

  openEditPaymentEntry(b: any, p: any, event?: Event): void {
    event?.stopPropagation();
    const currentQuoted = this.getProjectQuoted(p);
    const alreadyPaid = this.getProjectPaid(p);
    const oldAmt = Number(b?.amount || 0);
    const remaining = Math.max(0, Math.round((currentQuoted - Math.max(0, alreadyPaid - oldAmt)) * 100) / 100);

    this.paymentAmountError = '';
    this.paymentAmountExceedsLimit = false;
    this.modalHasQuotedCap = currentQuoted > 0;
    this.modalMaxPayable = remaining;
    this.editingPaymentEntry = { isNew: false, entry: b, project: p };
    this.paymentAutoStart = b?.auto_payment_date === true;
    this.paymentAutoDue = b?.auto_due_date === true;
    this.paymentEntryForm = {
      total_price_quoted: currentQuoted > 0 ? currentQuoted : null,
      amount: b.amount ?? null,
      frequency: this.normalizeFrequency(b.frequency || this.getProjectFrequency(p)),
      payment_date: b.payment_date
        ? String(b.payment_date).slice(0, 10)
        : b.paid_at
        ? String(b.paid_at).slice(0, 10)
        : b.billing_date
        ? String(b.billing_date).slice(0, 10)
        : '',
      billing_date: b.billing_date ? String(b.billing_date).slice(0, 10) : '',
      renewal_date: b.renewal_date ? String(b.renewal_date).slice(0, 10) : '',
      notes: b.notes || '',
    };
  }

  onPaymentAmountChange(rawVal: any): void {
    const parsed = parseInrAmount(rawVal);
    const normalized =
      rawVal === '' || rawVal === null || rawVal === undefined
        ? null
        : isNaN(parsed)
        ? rawVal
        : parsed;
    if (this.editingPaymentEntry?.isNew) {
      this.paymentEntryForm.total_price_quoted = normalized;
    } else if (this.editingPaymentEntry) {
      this.paymentEntryForm.amount = normalized;
    }

    this.paymentAmountError = '';
    this.paymentAmountExceedsLimit = false;

    if (rawVal === '' || rawVal === null || rawVal === undefined) {
      return;
    }
    if (isNaN(parsed)) {
      return;
    }
    if (this.modalHasQuotedCap && parsed > this.modalMaxPayable + 0.001) {
      this.paymentAmountExceedsLimit = true;
      this.paymentAmountError = `Amount cannot exceed the remaining balance of ${formatINR(this.modalMaxPayable)}.`;
    }
  }

  private extractPaymentErrorMessage(err: any): string {
    const errors = err?.error?.errors;
    if (errors && typeof errors === 'object') {
      const firstKey = Object.keys(errors)[0];
      if (firstKey && Array.isArray(errors[firstKey]) && errors[firstKey][0]) {
        return String(errors[firstKey][0]);
      }
    }
    return (
      err?.error?.message ||
      err?.message ||
      'Could not save payment. Please check the amount and try again.'
    );
  }

  onPaymentStartDateChange(isManualStartChange: boolean = false): void {
    if (isManualStartChange) {
      this.paymentAutoStart = false;
    }
    const start = this.paymentEntryForm?.billing_date;
    const freq = this.paymentEntryForm?.frequency;
    if (freq === 'one_time') {
      this.paymentAutoStart = false;
      this.paymentAutoDue = false;
      this.paymentEntryForm.renewal_date = start || '';
      return;
    }
    if (!start || freq === 'custom') {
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

    const totalQuoted = this.getProjectQuoted(p);
    const alreadyPaid = this.getProjectPaid(p);
    const hasQuotedCap = totalQuoted > 0;

    this.paymentAmountError = '';
    this.paymentAmountExceedsLimit = false;

    if (this.editingPaymentEntry.isNew) {
      const enteredNum = parseInrAmount(f.total_price_quoted);
      if (isNaN(enteredNum) || enteredNum <= 0) {
        this.paymentAmountError = 'Please enter a valid payment amount greater than ₹0.00.';
        this.messageService.add({ severity: 'error', summary: 'Validation Error', detail: this.paymentAmountError });
        return;
      }

      const remaining = Math.max(0, Math.round((totalQuoted - alreadyPaid) * 100) / 100);
      if (hasQuotedCap && enteredNum > remaining + 0.001) {
        this.modalHasQuotedCap = true;
        this.modalMaxPayable = remaining;
        this.paymentAmountExceedsLimit = true;
        this.paymentAmountError = `Amount cannot exceed the remaining balance of ${formatINR(remaining)}.`;
        this.messageService.add({ severity: 'error', summary: 'Overpayment Blocked', detail: this.paymentAmountError });
        return;
      }

      const todayIso = new Date().toISOString().slice(0, 10);
      const safePaymentDate = f.payment_date || todayIso;
      const safeStart = f.billing_date || p.start_date || todayIso;
      const safeEnd = f.frequency === 'one_time' ? safeStart : (f.renewal_date || p.end_date || null);
      const safePlan = f.frequency === 'custom' ? 'one_time' : (f.frequency || p.payment_plan || 'one_time');
      const updatedQuoted = totalQuoted > 0 ? totalQuoted : enteredNum;
      const billingRenewal = f.frequency === 'one_time' ? safeStart : (f.renewal_date || null);
      const serviceId = p.service_id || p.service?.id;

      const projectMetadataChanged =
        updatedQuoted !== totalQuoted ||
        safePlan !== (p.payment_plan || 'one_time') ||
        (safeEnd && safeEnd !== (p.end_date || null));

      this.isSavingPayment = true;
      this.persistBillingEntry(p, {
        ...f,
        amount: enteredNum,
        payment_date: safePaymentDate,
        billing_date: safeStart,
        renewal_date: billingRenewal,
      }, () => {
        p.total_price_quoted = updatedQuoted;
        p.payment_plan = safePlan;
        p.frequency = f.frequency || p.frequency;
        p.auto_start_date = this.paymentAutoStart;
        p.auto_due_date = this.paymentAutoDue;
        if (safeStart && (!p.start_date || this.getBillingsForProject(p).length <= 1)) {
          p.start_date = safeStart;
        }
        if (safeEnd) {
          p.end_date = safeEnd;
        }

        this.allProjects = this.allProjects.map((x: any) =>
          x.id === p.id ? { ...x, total_price_quoted: updatedQuoted, payment_plan: safePlan, frequency: p.frequency, start_date: p.start_date, end_date: p.end_date } : x
        );
        if (this.selectedClientHistory?.projects) {
          this.selectedClientHistory.projects = [...this.selectedClientHistory.projects];
        }

        if (serviceId && projectMetadataChanged) {
          const projectUpdatePayload: any = {
            client_id: this.selectedClientHistory.id,
            service_id: serviceId,
            payment_plan: safePlan,
            frequency: f.frequency || p.frequency || 'one_time',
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
            error: () => {},
          });
        }
      });
      return;
    }

    const amountNum = parseInrAmount(f.amount);
    if (isNaN(amountNum) || amountNum <= 0) {
      this.paymentAmountError = 'Please enter a valid payment amount greater than ₹0.00.';
      this.messageService.add({ severity: 'error', summary: 'Validation Error', detail: this.paymentAmountError });
      return;
    }

    const b = this.editingPaymentEntry.entry;
    const oldAmt = Number(b?.amount || 0);
    const remaining = Math.max(0, Math.round((totalQuoted - Math.max(0, alreadyPaid - oldAmt)) * 100) / 100);
    if (hasQuotedCap && amountNum > remaining + 0.001) {
      this.modalHasQuotedCap = true;
      this.modalMaxPayable = remaining;
      this.paymentAmountExceedsLimit = true;
      this.paymentAmountError = `Amount cannot exceed the remaining balance of ${formatINR(remaining)}.`;
      this.messageService.add({ severity: 'error', summary: 'Overpayment Blocked', detail: this.paymentAmountError });
      return;
    }

    const effectiveRenewal = f.frequency === 'one_time' ? (f.billing_date || null) : (f.renewal_date || null);
    const effectiveBillingDate = f.billing_date || b.billing_date || new Date().toISOString().slice(0, 10);
    const effectivePaymentDate = f.payment_date || b.payment_date || effectiveBillingDate;

    const oldFreqLabel = this.getFrequencyLabel(b?.frequency || this.getProjectFrequency(p));
    const oldPayDate = b?.payment_date || b?.paid_at || b?.billing_date || '';
    const finalizeEdit = (saved?: any) => {
      const nextAmt = saved?.amount !== undefined ? Number(saved.amount) : amountNum;
      const nextFreqLabel = this.getFrequencyLabel(f.frequency || b.frequency);
      const nextPayDate = saved?.payment_date || effectivePaymentDate;
      const editChanges: Array<{ field: string; from?: string; to?: string }> = [];
      if (Math.abs(nextAmt - oldAmt) > 0.001) {
        editChanges.push({ field: 'Amount', from: formatINR(oldAmt), to: formatINR(nextAmt) });
      }
      if (nextFreqLabel !== oldFreqLabel) {
        editChanges.push({ field: 'Frequency', from: oldFreqLabel, to: nextFreqLabel });
      }
      if (nextPayDate !== oldPayDate) {
        editChanges.push({
          field: 'Payment Date',
          from: oldPayDate ? this.formatDateDDMMMYYYY(oldPayDate) : '-',
          to: this.formatDateDDMMMYYYY(nextPayDate),
        });
      }
      if (!editChanges.length) {
        editChanges.push({ field: 'Amount', to: formatINR(nextAmt) });
      }
      if (totalQuoted > 0) {
        editChanges.push({ field: 'Total Quoted', to: formatINR(totalQuoted) });
      }

      b.amount = nextAmt;
      b.status = 'paid';
      b.frequency = f.frequency || b.frequency;
      b.payment_date = nextPayDate;
      b.billing_date = effectiveBillingDate;
      b.renewal_date = effectiveRenewal || '';
      b.notes = f.notes || '';
      b.auto_payment_date = this.paymentAutoStart;
      b.auto_due_date = this.paymentAutoDue;
      b.paid_at = effectivePaymentDate;

      this.selectedClientHistory.billings = [...(this.selectedClientHistory.billings || [])];
      this.expandedBillingProjectId = p.id;
      this.api.logActivity({
        module: 'billing',
        action_type: 'Payment Updated',
        description: `Updated payment ${formatINR(amountNum)} for "${p.project_name}" (${this.formatDateDDMMMYYYY(b.payment_date)})`,
        meta: {
          project_id: p.id,
          total_quoted: totalQuoted,
          changes: editChanges,
        },
      });
      this.messageService.add({ severity: 'success', summary: 'Updated', detail: 'Payment entry updated.' });
      this.isSavingPayment = false;
      this.editingPaymentEntry = null;
      this.rebuildSelectedClientView();
      this.cdr.markForCheck();
    };

    if (b.id && b.id < 1000000000000) {
      this.isSavingPayment = true;
      this.api
        .updateBilling(b.id, {
          project_id: p.id,
          amount: amountNum,
          status: 'paid',
          payment_date: effectivePaymentDate,
          billing_date: effectiveBillingDate,
          renewal_date: effectiveRenewal,
          notes: f.notes || null,
        })
        .subscribe({
          next: (res: any) => finalizeEdit(res?.data || res),
          error: (err: any) => {
            this.isSavingPayment = false;
            const msg = this.extractPaymentErrorMessage(err);
            this.paymentAmountError = msg;
            this.paymentAmountExceedsLimit = msg.toLowerCase().includes('exceed');
            this.messageService.add({ severity: 'error', summary: 'Payment Rejected', detail: msg });
            this.cdr.markForCheck();
          },
        });
    } else {
      finalizeEdit();
    }
  }

  private persistBillingEntry(p: any, f: any, onSaved?: () => void): void {
    const amount = parseInrAmount(f.amount);
    const todayStr = new Date().toISOString().slice(0, 10);
    const paymentDate = f.payment_date || todayStr;
    const billingDate = f.billing_date || todayStr;
    const renewalDate = f.renewal_date || null;

    const finalizeCreate = (savedId?: number, savedRecord?: any) => {
      const localEntry: any = {
        id: savedId || Date.now(),
        client_id: this.selectedClientHistory?.id,
        service_id: p.service_id || p.service?.id,
        project_id: p.id,
        domain_or_project: p.project_name || p.domain_name || '',
        amount: Number.isFinite(amount) ? amount : 0,
        status: 'paid',
        frequency: f.frequency || this.getProjectFrequency(p),
        payment_date: savedRecord?.payment_date || paymentDate,
        billing_date: savedRecord?.billing_date || billingDate,
        renewal_date: savedRecord?.renewal_date || renewalDate || '',
        paid_at: paymentDate,
        notes: f.notes || '',
        auto_payment_date: this.paymentAutoStart,
        auto_due_date: this.paymentAutoDue,
      };

      if (!this.selectedClientHistory.billings) this.selectedClientHistory.billings = [];
      this.selectedClientHistory.billings = [localEntry, ...this.selectedClientHistory.billings];
      this.allBillings = [localEntry, ...this.allBillings];
      this.expandedBillingProjectId = p.id;
      onSaved?.();

      const quotedForLog = this.getProjectQuoted(p);
      this.api.logActivity({
        module: 'billing',
        action_type: 'Payment Recorded',
        description: `Recorded payment of ${formatINR(localEntry.amount)} for "${p.project_name}" (${this.formatDateDDMMMYYYY(paymentDate)})`,
        meta: {
          project_id: p.id,
          total_quoted: quotedForLog,
          changes: [
            { field: 'Payment Added', to: formatINR(localEntry.amount) },
            ...(quotedForLog > 0 ? [{ field: 'Total Quoted', to: formatINR(quotedForLog) }] : []),
          ],
        },
      });
      this.messageService.add({ severity: 'success', summary: 'Saved', detail: 'Payment recorded successfully.' });
      this.isSavingPayment = false;
      this.editingPaymentEntry = null;
      this.rebuildSelectedClientView();
      this.cdr.markForCheck();
    };

    if (p.service_id || p.service?.id) {
      this.api
        .createBilling({
          client_id: this.selectedClientHistory.id,
          service_id: p.service_id || p.service?.id,
          project_id: p.id,
          domain_or_project: p.project_name || null,
          amount: Number(amount),
          payment_date: paymentDate,
          billing_date: billingDate,
          renewal_date: renewalDate,
          status: 'paid',
          notes: f.notes || null,
        })
        .subscribe({
          next: (res: any) => {
            const saved = res?.data || res;
            finalizeCreate(saved?.id, saved);
          },
          error: (err: any) => {
            this.isSavingPayment = false;
            const msg = this.extractPaymentErrorMessage(err);
            this.paymentAmountError = msg;
            this.paymentAmountExceedsLimit = msg.toLowerCase().includes('exceed');
            this.messageService.add({ severity: 'error', summary: 'Payment Rejected', detail: msg });
            this.cdr.markForCheck();
          },
        });
    } else {
      finalizeCreate();
    }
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
            meta: {
              project_id: p?.id,
              total_quoted: this.getProjectQuoted(p),
              changes: [
                { field: 'Payment Deleted', from: formatted },
              ],
            },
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
