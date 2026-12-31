import { Component, OnInit, OnDestroy, inject, ChangeDetectorRef, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Subscription, finalize, timeout } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { InputNumberModule } from 'primeng/inputnumber';
import { SelectModule } from 'primeng/select';
import { MultiSelectModule } from 'primeng/multiselect';
import { InputMaskModule } from 'primeng/inputmask';
import { InputGroupModule } from 'primeng/inputgroup';
import { InputGroupAddonModule } from 'primeng/inputgroupaddon';
import { DialogModule } from 'primeng/dialog';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ApiService } from '../../services/api.service';
import { AuthService } from '../../services/auth.service';
import { SearchService } from '../../services/search.service';
import { DdmmyyyyPipe, DdmmyyyyTimePipe, formatDateDDMMYYYY } from '../../shared/date-format';
import { InrPipe, formatINR } from '../../shared/currency-format';
import { DateInputComponent } from '../../shared/date-input.component';
import { buildWhatsAppUrl, formatBrandedWhatsAppMessage } from '../../shared/whatsapp';
import { formatIndianPhoneDisplay, formatPhoneForMask } from '../../shared/validation';

@Component({
  selector: 'app-lead-generation',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ButtonModule,
    InputTextModule,
    InputNumberModule,
    SelectModule,
    MultiSelectModule,
    InputMaskModule,
    InputGroupModule,
    InputGroupAddonModule,
    DialogModule,
    TableModule,
    TagModule,
    DdmmyyyyPipe,
    DdmmyyyyTimePipe,
    InrPipe,
    DateInputComponent,
  ],
  templateUrl: './lead-generation.component.html',
  styleUrl: './lead-generation.component.scss',
})
export class LeadGenerationComponent implements OnInit, OnDestroy {
  private api = inject(ApiService);
  private router = inject(Router);
  private searchService = inject(SearchService);
  private messageService = inject(MessageService);
  private confirmationService = inject(ConfirmationService);
  private cdr = inject(ChangeDetectorRef);
  auth = inject(AuthService);
  private searchSub?: Subscription;

  @Input() searchQuery = '';
  localSearch = '';
  statusFilter = 'all';
  sourceFilter = 'all';
  staffFilter = 'all';

  leads: any[] = [];
  filteredLeads: any[] = [];
  upcomingMeetings: any[] = [];
  showUpcomingMeetings = true;

  staffList: any[] = [];
  staffFilterOptions: Array<{ label: string; value: string }> = [{ label: 'All Staff', value: 'all' }];
  staffSelectOptions: Array<{ label: string; value: number | null }> = [{ label: 'Unassigned', value: null }];

  servicesList: any[] = [];
  serviceSelectOptions: Array<{ label: string; value: number }> = [];

  isLoading = false;
  lastConvertedClient: { id: number; name: string; leadName: string } | null = null;

  // KPI metrics
  totalLeads = 0;
  newCount = 0;
  qualifiedCount = 0;
  convertedCount = 0;
  pipelineValue = 0;

  // Add / Edit Lead Modal state
  showLeadModal = false;
  isSavingLead = false;
  leadFormError = '';
  leadPhoneError = '';
  leadEmailError = '';
  leadCostingError = '';
  editingLeadId: number | null = null;
  leadForm: any = this.emptyLeadForm();

  readonly maxLeadAmount = 99999999.99;

  private readonly indianPhoneRegex = /^[6-9][0-9]{9}$/;
  private readonly strictEmailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  private readonly coreEmailProviders = [
    'gmail.com',
    'googlemail.com',
    'yahoo.com',
    'outlook.com',
    'hotmail.com',
    'icloud.com',
    'proton.me',
  ];
  private readonly trustedEmailDomains = new Set([
    'gmail.com',
    'googlemail.com',
    'yahoo.com',
    'yahoo.in',
    'yahoo.co.in',
    'ymail.com',
    'outlook.com',
    'hotmail.com',
    'live.com',
    'msn.com',
    'icloud.com',
    'me.com',
    'proton.me',
    'protonmail.com',
    'rediffmail.com',
    'zoho.com',
    'mail.com',
    'email.com',
    'aol.com',
  ]);

  // Lead Details / Communication Log / Meetings Modal
  showDetailModal = false;
  detailTab: 'details' | 'comms' | 'meetings' = 'comms';
  activeLead: any = null;
  isLoadingDetails = false;

  // Communication Log state
  communications: any[] = [];
  isSavingComm = false;
  commFormError = '';
  commForm: { call_status: string; communicated_at: string; notes: string } = this.emptyCommForm();

  // Meetings state
  meetings: any[] = [];
  isSavingMeeting = false;
  meetingFormError = '';
  editingMeetingId: number | null = null;
  remindingMeetingId: number | null = null;
  meetingForm: any = this.emptyMeetingForm();

  statusOptions = [
    { label: 'New', value: 'New' },
    { label: 'Contacted', value: 'Contacted' },
    { label: 'Interested', value: 'Interested' },
    { label: 'Qualified', value: 'Qualified' },
    { label: 'Proposal Sent', value: 'Proposal Sent' },
    { label: 'Converted', value: 'Converted' },
    { label: 'Lost', value: 'Lost' },
  ];

  statusFilterOptions = [{ label: 'All Statuses', value: 'all' }, ...this.statusOptions];

  sourceOptions = [
    { label: 'Website', value: 'Website' },
    { label: 'WhatsApp', value: 'WhatsApp' },
    { label: 'Referral', value: 'Referral' },
    { label: 'Call', value: 'Call' },
    { label: 'Social Media', value: 'Social Media' },
    { label: 'Other', value: 'Other' },
  ];

  sourceFilterOptions = [{ label: 'All Sources', value: 'all' }, ...this.sourceOptions];

  callStatusOptions = [
    { label: 'Called', value: 'Called' },
    { label: 'Not Called', value: 'Not Called' },
    { label: 'No Answer', value: 'No Answer' },
    { label: 'Follow-up Required', value: 'Follow-up Required' },
  ];

  meetingStatusOptions = [
    { label: 'Scheduled', value: 'Scheduled' },
    { label: 'Completed', value: 'Completed' },
    { label: 'Rescheduled', value: 'Rescheduled' },
    { label: 'Cancelled', value: 'Cancelled' },
    { label: 'No Show', value: 'No Show' },
  ];

  meetingModeOptions = [
    { label: 'In-person', value: 'In-person' },
    { label: 'Google Meet', value: 'Google Meet' },
    { label: 'Phone Call', value: 'Phone' },
    { label: 'Zoom', value: 'Zoom' },
    { label: 'WhatsApp Call', value: 'WhatsApp Call' },
    { label: 'Other', value: 'Other' },
  ];

  ngOnInit(): void {
    this.searchSub = this.searchService.query$.subscribe((q) => {
      this.searchQuery = q;
      this.applyFilters();
      this.cdr.markForCheck();
    });
    this.loadStaff();
    this.loadServices();
    this.loadLeads();
    this.loadUpcomingMeetings();
  }

  ngOnDestroy(): void {
    this.searchSub?.unsubscribe();
  }

  trackById(_index: number, item: any): any {
    return item?.id ?? _index;
  }

  private emptyLeadForm(): any {
    return {
      name: '',
      company_name: '',
      phone: '',
      email: '',
      service_ids: [] as number[],
      service_interest: '',
      source: 'Website',
      status: 'New',
      costing_amount: null,
      costing_notes: '',
      follow_up_date: '',
      assigned_to: null,
      notes: '',
    };
  }

  private nowLocalDateTimeInput(): string {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
  }

  private todayIsoDate(): string {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  }

  private emptyCommForm(): { call_status: string; communicated_at: string; notes: string } {
    return {
      call_status: 'Called',
      communicated_at: this.nowLocalDateTimeInput(),
      notes: '',
    };
  }

  private emptyMeetingForm(defaultStaffId: number | null = null): any {
    return {
      title: '',
      meeting_date: this.todayIsoDate(),
      meeting_time: '11:00',
      assigned_staff_id: defaultStaffId,
      status: 'Scheduled',
      mode: 'Google Meet',
      location_or_link: '',
      notes: '',
      send_reminders: true,
    };
  }

  private loadStaff(): void {
    this.api.getStaff().subscribe({
      next: (res: any) => {
        const list = Array.isArray(res) ? res : (res?.data || []);
        this.staffList = list;
        this.staffFilterOptions = [
          { label: 'All Staff', value: 'all' },
          ...list.map((s: any) => ({ label: s.name || `User #${s.id}`, value: String(s.id) })),
        ];
        this.staffSelectOptions = [
          { label: 'Unassigned', value: null },
          ...list.map((s: any) => ({ label: s.name || `User #${s.id}`, value: Number(s.id) })),
        ];
        this.cdr.markForCheck();
      },
      error: () => {},
    });
  }

  private loadServices(): void {
    this.api.getServices().subscribe({
      next: (res: any) => {
        const list = Array.isArray(res) ? res : (res?.data || []);
        this.servicesList = list;
        this.serviceSelectOptions = list
          .filter((s: any) => s.is_active !== false)
          .map((s: any) => ({ label: s.name, value: Number(s.id) }));
        this.cdr.markForCheck();
      },
      error: () => {},
    });
  }

  loadLeads(): void {
    this.isLoading = true;
    const params: Record<string, string> = {};
    if (this.statusFilter !== 'all') params['status'] = this.statusFilter;
    if (this.sourceFilter !== 'all') params['source'] = this.sourceFilter;
    if (this.staffFilter !== 'all') params['assigned_to'] = this.staffFilter;
    const q = (this.localSearch || this.searchQuery).trim();
    if (q) params['search'] = q;

    this.api.getLeads(params).subscribe({
      next: (res) => {
        const raw = Array.isArray(res) ? res : [];
        this.leads = raw.map((l) => this.decorateLead(l));
        this.applyFilters();
        this.isLoading = false;
        this.cdr.markForCheck();
      },
      error: () => {
        this.isLoading = false;
        this.cdr.markForCheck();
      },
    });
  }

  loadUpcomingMeetings(): void {
    this.api.getUpcomingLeadMeetings(12).subscribe({
      next: (res) => {
        this.upcomingMeetings = Array.isArray(res) ? res : [];
        this.cdr.markForCheck();
      },
      error: () => {},
    });
  }

  private decorateLead(l: any): any {
    const meetingsArr = Array.isArray(l?.meetings) ? l.meetings : [];
    const activeMeeting = meetingsArr.find((m: any) => m.status === 'Scheduled' || m.status === 'Rescheduled')
      || meetingsArr[0]
      || null;
    const hasCompletedMeeting = meetingsArr.some((m: any) => m.status === 'Completed');
    const serviceBadges: string[] = [];

    if (Array.isArray(l?.service_names) && l.service_names.length) {
      serviceBadges.push(...l.service_names);
    } else if (l?.service?.name) {
      serviceBadges.push(l.service.name);
    }

    const customInterest = String(l?.service_interest || '').trim();
    if (customInterest) {
      const lowerExisting = new Set(serviceBadges.map((s) => s.toLowerCase()));
      customInterest.split(',').map((s) => s.trim()).filter(Boolean).forEach((part) => {
        if (!lowerExisting.has(part.toLowerCase())) {
          serviceBadges.push(part);
          lowerExisting.add(part.toLowerCase());
        }
      });
    }

    const displayAmount = l?.costing_amount !== null && l?.costing_amount !== undefined
      ? Number(l.costing_amount)
      : null;

    const canHighlightConvert = l?.status !== 'Converted' && (l?.status === 'Interested' || hasCompletedMeeting);

    return {
      ...l,
      _serviceBadges: serviceBadges,
      _displayCosting: displayAmount,
      _nextMeeting: activeMeeting,
      _hasCompletedMeeting: hasCompletedMeeting,
      _canHighlightConvert: canHighlightConvert,
      _callSummary: l?.last_call_at
        ? `${l.last_call_status || 'Called'}: ${formatDateDDMMYYYY(l.last_call_at)}`
        : (l?.last_call_status || 'Not Called Yet'),
      _callTone: this.getCallTone(l?.last_call_status, !!l?.last_call_at),
    };
  }

  private getCallTone(status: string | null | undefined, hasDate: boolean): string {
    if (!hasDate && !status) return 'muted';
    const s = String(status || '').toLowerCase();
    if (s.includes('follow')) return 'warn';
    if (s.includes('no answer')) return 'danger';
    if (s === 'not called') return 'muted';
    if (s.includes('called')) return 'success';
    return 'muted';
  }

  applyFilters(): void {
    const q = (this.localSearch || this.searchQuery).trim().toLowerCase();
    this.filteredLeads = this.leads.filter((l) => {
      if (this.statusFilter !== 'all' && l.status !== this.statusFilter) return false;
      if (this.sourceFilter !== 'all' && l.source !== this.sourceFilter) return false;
      if (this.staffFilter !== 'all' && String(l.assigned_to || '') !== String(this.staffFilter)) return false;
      if (!q) return true;
      return [
        l.name,
        l.company_name,
        l.phone,
        l.email,
        l.service_interest,
        l.costing_notes,
        l.source,
        ...(l._serviceBadges || []),
      ].some((v) => (v || '').toString().toLowerCase().includes(q));
    });

    this.totalLeads = this.leads.length;
    this.newCount = this.leads.filter((l) => l.status === 'New').length;
    this.qualifiedCount = this.leads.filter(
      (l) => l.status === 'Interested' || l.status === 'Qualified' || l.status === 'Proposal Sent'
    ).length;
    this.convertedCount = this.leads.filter((l) => l.status === 'Converted').length;
    this.pipelineValue = this.leads
      .filter((l) => l.status !== 'Lost')
      .reduce((sum, l) => sum + (Number(l.costing_amount) || 0), 0);
  }

  clearFilters(): void {
    this.localSearch = '';
    this.statusFilter = 'all';
    this.sourceFilter = 'all';
    this.staffFilter = 'all';
    this.loadLeads();
  }

  getStatusSeverity(status: string): 'success' | 'warn' | 'danger' | 'info' | 'secondary' {
    switch (status) {
      case 'Converted':
        return 'success';
      case 'Interested':
        return 'success';
      case 'Qualified':
      case 'Proposal Sent':
        return 'info';
      case 'Contacted':
        return 'warn';
      case 'Lost':
        return 'danger';
      default:
        return 'secondary';
    }
  }

  getMeetingStatusSeverity(status: string): 'success' | 'warn' | 'danger' | 'info' | 'secondary' {
    switch (status) {
      case 'Completed':
        return 'success';
      case 'Scheduled':
        return 'info';
      case 'Rescheduled':
        return 'warn';
      case 'Cancelled':
      case 'No Show':
        return 'danger';
      default:
        return 'secondary';
    }
  }

  getCallStatusSeverity(status: string): 'success' | 'warn' | 'danger' | 'info' | 'secondary' {
    switch (status) {
      case 'Called':
        return 'success';
      case 'Follow-up Required':
        return 'warn';
      case 'No Answer':
        return 'danger';
      default:
        return 'secondary';
    }
  }

  formatTime12h(raw: string | null | undefined): string {
    if (!raw) return '—';
    const parts = String(raw).trim().match(/^(\d{1,2}):(\d{2})/);
    if (!parts) return String(raw);
    let hours = Number(parts[1]);
    const mins = parts[2];
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12 || 12;
    return `${String(hours).padStart(2, '0')}:${mins} ${ampm}`;
  }

  openAddLead(): void {
    this.editingLeadId = null;
    this.leadFormError = '';
    this.leadPhoneError = '';
    this.leadEmailError = '';
    this.leadCostingError = '';
    this.leadForm = this.emptyLeadForm();
    this.showLeadModal = true;
  }

  openEditLead(lead: any): void {
    this.editingLeadId = lead.id;
    this.leadFormError = '';
    this.leadPhoneError = '';
    this.leadEmailError = '';
    this.leadCostingError = '';
    const existingIds: number[] = Array.isArray(lead.service_ids)
      ? lead.service_ids.map((id: any) => Number(id)).filter(Boolean)
      : (lead.service_id ? [Number(lead.service_id)] : []);

    this.leadForm = {
      name: lead.name || '',
      company_name: lead.company_name || '',
      phone: formatPhoneForMask(this.sanitizeIndianDigits(lead.phone || '')),
      email: lead.email ? String(lead.email).trim().toLowerCase() : '',
      service_ids: existingIds,
      service_interest: lead.service_interest || '',
      source: lead.source || 'Website',
      status: lead.status || 'New',
      costing_amount: lead.costing_amount !== null && lead.costing_amount !== undefined ? Number(lead.costing_amount) : null,
      costing_notes: lead.costing_notes || '',
      follow_up_date: lead.follow_up_date ? String(lead.follow_up_date).slice(0, 10) : '',
      assigned_to: lead.assigned_to ? Number(lead.assigned_to) : null,
      notes: lead.notes || '',
    };
    this.leadEmailError = this.validateEmailField(this.leadForm.email);
    this.showLeadModal = true;
  }

  onServicesSelectionChange(): void {
    const selectedIds: number[] = Array.isArray(this.leadForm.service_ids) ? this.leadForm.service_ids : [];
    const selectedNames = this.servicesList
      .filter((s) => selectedIds.includes(Number(s.id)))
      .map((s) => s.name);
    if (selectedNames.length && !(this.leadForm.service_interest || '').trim()) {
      this.leadForm.service_interest = selectedNames.join(', ');
    }
  }

  sanitizeIndianDigits(raw: string): string {
    let digits = String(raw || '').replace(/\D+/g, '');
    if (digits.length === 12 && digits.startsWith('91')) {
      digits = digits.slice(2);
    } else if (digits.length === 11 && digits.startsWith('0')) {
      digits = digits.slice(1);
    }
    return digits.slice(0, 10);
  }

  formatLeadPhone(raw: string | null | undefined): string {
    const digits = this.sanitizeIndianDigits(String(raw || ''));
    if (!this.indianPhoneRegex.test(digits)) {
      return '-';
    }
    return formatIndianPhoneDisplay(digits);
  }

  onLeadPhoneInput(value: string | number | null | undefined): void {
    const clean = this.sanitizeIndianDigits(String(value ?? ''));
    if (!clean) {
      this.leadPhoneError = '';
    } else if (!/^[6-9]/.test(clean)) {
      this.leadPhoneError = 'Enter a valid 10-digit Indian mobile number (starting with 6–9).';
    } else if (clean.length === 10 && !this.indianPhoneRegex.test(clean)) {
      this.leadPhoneError = 'Enter a valid 10-digit Indian mobile number (starting with 6–9).';
    } else {
      this.leadPhoneError = '';
    }
  }

  onLeadEmailInput(value?: string): void {
    const raw = String(value !== undefined ? value : (this.leadForm.email || ''));
    const normalized = raw.trim().toLowerCase();
    if (normalized !== this.leadForm.email) {
      this.leadForm.email = normalized;
    }
    this.leadEmailError = this.validateEmailField(normalized);
  }

  private levenshteinDistance(a: string, b: string): number {
    const m = a.length;
    const n = b.length;
    if (m === 0) return n;
    if (n === 0) return m;
    const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
    for (let i = 0; i <= m; i++) dp[i][0] = i;
    for (let j = 0; j <= n; j++) dp[0][j] = j;
    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        dp[i][j] = Math.min(
          dp[i - 1][j] + 1,
          dp[i][j - 1] + 1,
          dp[i - 1][j - 1] + cost
        );
      }
    }
    return dp[m][n];
  }

  private findSuggestedEmailDomain(domain: string): string | null {
    if (!domain || this.trustedEmailDomains.has(domain)) {
      return null;
    }
    let bestMatch: string | null = null;
    let bestDist = Infinity;
    for (const provider of this.coreEmailProviders) {
      const dist = this.levenshteinDistance(domain, provider);
      if (dist > 0 && dist <= 2 && dist < bestDist) {
        bestDist = dist;
        bestMatch = provider;
      }
    }
    return bestMatch;
  }

  private validateEmailField(email: string): string {
    if (!email) return '';
    if (!this.strictEmailRegex.test(email)) {
      return 'Enter a valid email address (e.g. name@company.com).';
    }
    const domain = email.split('@')[1]?.toLowerCase() || '';
    const suggestion = this.findSuggestedEmailDomain(domain);
    if (suggestion) {
      return `Invalid email domain (@${domain}). Did you mean @${suggestion}?`;
    }
    return '';
  }

  onLeadAmountChange(val: number | null): void {
    const num = val === null || val === undefined || (val as any) === '' ? null : Number(val);
    let err = '';
    if (num !== null && !isNaN(num)) {
      if (num < 0) {
        err = 'Amount cannot be negative.';
      } else if (num > this.maxLeadAmount) {
        err = 'Maximum allowed amount is ₹9,99,99,999.99.';
      }
    }
    this.leadCostingError = err;
  }

  get hasLeadFormBlockingError(): boolean {
    const email = String(this.leadForm.email || '').trim().toLowerCase();
    const costing = this.leadForm.costing_amount;
    const invalidCosting = costing !== null && costing !== undefined && (Number(costing) < 0 || Number(costing) > this.maxLeadAmount);
    return Boolean(
      this.leadEmailError ||
      this.leadCostingError ||
      invalidCosting ||
      (email && this.validateEmailField(email))
    );
  }

  saveLead(): void {
    this.leadFormError = '';
    this.leadPhoneError = '';
    this.leadEmailError = '';
    this.leadCostingError = '';

    const name = (this.leadForm.name || '').trim();
    const phone = this.sanitizeIndianDigits(this.leadForm.phone || '');
    const email = String(this.leadForm.email || '').trim().toLowerCase();
    this.leadForm.email = email;

    if (!name) {
      this.leadFormError = 'Lead Name is required.';
      return;
    }
    if (!this.indianPhoneRegex.test(phone)) {
      this.leadPhoneError = 'Enter a valid 10-digit Indian mobile number (starting with 6–9).';
      return;
    }
    const emailErr = this.validateEmailField(email);
    if (emailErr) {
      this.leadEmailError = emailErr;
      return;
    }
    const costing = this.leadForm.costing_amount;
    if (costing !== null && costing !== undefined && costing !== '') {
      const cNum = Number(costing);
      if (isNaN(cNum) || cNum < 0) {
        this.leadCostingError = 'Amount cannot be negative.';
        return;
      }
      if (cNum > this.maxLeadAmount) {
        this.leadCostingError = 'Maximum allowed amount is ₹9,99,99,999.99.';
        return;
      }
    }
    if (this.isSavingLead) return;

    this.isSavingLead = true;
    const selectedIds = Array.isArray(this.leadForm.service_ids)
      ? this.leadForm.service_ids.map((id: any) => Number(id)).filter(Boolean)
      : [];

    const payload = {
      ...this.leadForm,
      name,
      phone,
      company_name: (this.leadForm.company_name || '').trim() || null,
      email: email ? email.toLowerCase() : null,
      service_ids: selectedIds,
      service_id: selectedIds.length ? selectedIds[0] : null,
      service_interest: (this.leadForm.service_interest || '').trim() || null,
      costing_notes: (this.leadForm.costing_notes || '').trim() || null,
      follow_up_date: this.leadForm.follow_up_date || null,
      notes: (this.leadForm.notes || '').trim() || null,
    };

    const req$ = this.editingLeadId
      ? this.api.updateLead(this.editingLeadId, payload)
      : this.api.createLead(payload);

    req$.subscribe({
      next: (saved: any) => {
        this.isSavingLead = false;
        this.showLeadModal = false;
        this.messageService.add({
          severity: 'success',
          summary: this.editingLeadId ? 'Lead Updated' : 'Lead Added',
          detail: `${name} saved successfully.`,
        });
        if (this.activeLead && saved?.id === this.activeLead.id) {
          this.activeLead = this.decorateLead(saved);
        }
        this.loadLeads();
      },
      error: (err: any) => {
        this.isSavingLead = false;
        const errors = err?.error?.errors;
        if (errors?.phone?.[0]) this.leadPhoneError = errors.phone[0];
        if (errors?.email?.[0]) this.leadEmailError = errors.email[0];
        if (errors?.costing_amount?.[0]) this.leadCostingError = errors.costing_amount[0];
        const firstErr = errors && typeof errors === 'object' ? errors[Object.keys(errors)[0]]?.[0] : null;
        this.leadFormError = firstErr || err?.error?.message || 'Could not save lead.';
        this.cdr.markForCheck();
      },
    });
  }

  /* =========================================================
     Lead Details, Communication Log & Meetings Modal
     ========================================================= */

  openLeadDetails(lead: any, tab: 'details' | 'comms' | 'meetings' = 'comms'): void {
    this.activeLead = this.decorateLead(lead);
    this.detailTab = tab;
    this.commFormError = '';
    this.meetingFormError = '';
    this.editingMeetingId = null;
    this.commForm = this.emptyCommForm();
    this.meetingForm = this.emptyMeetingForm(lead.assigned_to ? Number(lead.assigned_to) : null);
    this.communications = Array.isArray(lead.communications) ? lead.communications : [];
    this.meetings = Array.isArray(lead.meetings) ? lead.meetings : [];
    this.showDetailModal = true;
    this.refreshActiveLeadDetails(lead.id);
  }

  openUpcomingMeeting(meeting: any): void {
    const leadId = meeting?.lead_id || meeting?.lead?.id;
    if (!leadId) return;
    const found = this.leads.find((l) => l.id === leadId);
    if (found) {
      this.openLeadDetails(found, 'meetings');
    } else if (meeting.lead) {
      this.openLeadDetails(meeting.lead, 'meetings');
    }
  }

  private refreshActiveLeadDetails(leadId: number): void {
    this.isLoadingDetails = true;
    this.api.getLead(leadId).subscribe({
      next: (full: any) => {
        this.activeLead = this.decorateLead(full);
        this.communications = Array.isArray(full.communications) ? full.communications : [];
        this.meetings = Array.isArray(full.meetings) ? full.meetings : [];
        this.syncLeadInList(full);
        this.isLoadingDetails = false;
        this.cdr.markForCheck();
      },
      error: () => {
        this.isLoadingDetails = false;
        this.cdr.markForCheck();
      },
    });
  }

  private syncLeadInList(updated: any): void {
    const idx = this.leads.findIndex((l) => l.id === updated.id);
    if (idx >= 0) {
      this.leads[idx] = this.decorateLead(updated);
      this.applyFilters();
    }
  }

  saveCommunication(): void {
    if (!this.activeLead || this.isSavingComm) return;
    this.commFormError = '';
    if (!this.commForm.call_status) {
      this.commFormError = 'Please select a call status.';
      return;
    }
    if (!this.commForm.communicated_at) {
      this.commFormError = 'Please select date and time.';
      return;
    }

    this.isSavingComm = true;
    this.api
      .addLeadCommunication(this.activeLead.id, {
        call_status: this.commForm.call_status,
        communicated_at: this.commForm.communicated_at,
        notes: (this.commForm.notes || '').trim() || null,
      })
      .pipe(finalize(() => { this.isSavingComm = false; this.cdr.markForCheck(); }))
      .subscribe({
        next: (res: any) => {
          this.commForm = this.emptyCommForm();
          if (res?.communication) {
            this.communications = [res.communication, ...this.communications];
          }
          this.messageService.add({
            severity: 'success',
            summary: 'Call Logged',
            detail: `Recorded ${res?.communication?.call_status || 'communication'} for ${this.activeLead.name}.`,
          });
          this.refreshActiveLeadDetails(this.activeLead.id);
        },
        error: (err: any) => {
          const errors = err?.error?.errors;
          const firstErr = errors && typeof errors === 'object' ? errors[Object.keys(errors)[0]]?.[0] : null;
          this.commFormError = firstErr || err?.error?.message || 'Could not log communication.';
          this.cdr.markForCheck();
        },
      });
  }

  deleteCommunication(comm: any): void {
    if (!this.activeLead) return;
    this.confirmationService.confirm({
      header: 'Delete Call Log',
      message: 'Remove this communication log entry?',
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Delete',
      rejectLabel: 'Cancel',
      accept: () => {
        this.api.deleteLeadCommunication(this.activeLead.id, comm.id).subscribe({
          next: () => {
            this.communications = this.communications.filter((c) => c.id !== comm.id);
            this.messageService.add({ severity: 'info', summary: 'Removed', detail: 'Communication log removed.' });
            this.refreshActiveLeadDetails(this.activeLead.id);
          },
          error: (err: any) => {
            this.messageService.add({
              severity: 'error',
              summary: 'Delete Failed',
              detail: err?.error?.message || 'Could not delete communication log.',
            });
          },
        });
      },
    });
  }

  editMeeting(meeting: any): void {
    this.editingMeetingId = meeting.id;
    this.meetingFormError = '';
    this.meetingForm = {
      title: meeting.title || '',
      meeting_date: meeting.meeting_date ? String(meeting.meeting_date).slice(0, 10) : this.todayIsoDate(),
      meeting_time: meeting.meeting_time || '11:00',
      assigned_staff_id: meeting.assigned_staff_id ? Number(meeting.assigned_staff_id) : null,
      status: meeting.status || 'Scheduled',
      mode: meeting.mode || 'Google Meet',
      location_or_link: meeting.location_or_link || '',
      notes: meeting.notes || '',
      send_reminders: true,
    };
  }

  resetMeetingForm(): void {
    this.editingMeetingId = null;
    this.meetingFormError = '';
    this.meetingForm = this.emptyMeetingForm(
      this.activeLead?.assigned_to ? Number(this.activeLead.assigned_to) : null
    );
  }

  saveMeeting(): void {
    if (!this.activeLead || this.isSavingMeeting) return;
    this.meetingFormError = '';
    const title = (this.meetingForm.title || '').trim();
    if (!title) {
      this.meetingFormError = 'Meeting Title / Agenda is required.';
      return;
    }
    if (!this.meetingForm.meeting_date) {
      this.meetingFormError = 'Meeting Date is required.';
      return;
    }
    if (!this.meetingForm.meeting_time) {
      this.meetingFormError = 'Meeting Time is required.';
      return;
    }

    this.isSavingMeeting = true;
    const payload = {
      title,
      meeting_date: this.meetingForm.meeting_date,
      meeting_time: this.meetingForm.meeting_time,
      assigned_staff_id: this.meetingForm.assigned_staff_id || null,
      status: this.meetingForm.status || 'Scheduled',
      mode: this.meetingForm.mode || null,
      location_or_link: (this.meetingForm.location_or_link || '').trim() || null,
      notes: (this.meetingForm.notes || '').trim() || null,
      send_reminders: Boolean(this.meetingForm.send_reminders),
    };

    const req$ = this.editingMeetingId
      ? this.api.updateLeadMeeting(this.activeLead.id, this.editingMeetingId, payload)
      : this.api.createLeadMeeting(this.activeLead.id, payload);

    req$
      .pipe(
        timeout(20000),
        finalize(() => { this.isSavingMeeting = false; this.cdr.markForCheck(); })
      )
      .subscribe({
        next: (res: any) => {
          const isEdit = !!this.editingMeetingId;
          this.resetMeetingForm();
          const dispatch = res?.dispatch;
          let detail = isEdit ? 'Meeting updated.' : 'Meeting scheduled.';
          if (dispatch) {
            const parts = [];
            parts.push(dispatch.email_sent ? 'Email sent' : 'Email not sent');
            parts.push(dispatch.whatsapp_sent ? 'WhatsApp sent' : (dispatch.whatsapp_configured ? 'WhatsApp failed' : 'WhatsApp not configured'));
            detail += ` (${parts.join(' • ')})`;
          }
          this.messageService.add({ severity: 'success', summary: isEdit ? 'Meeting Updated' : 'Meeting Scheduled', detail });
          this.refreshActiveLeadDetails(this.activeLead.id);
          this.loadUpcomingMeetings();
        },
        error: (err: any) => {
          const errors = err?.error?.errors;
          const firstErr = errors && typeof errors === 'object' ? errors[Object.keys(errors)[0]]?.[0] : null;
          this.meetingFormError = firstErr || err?.error?.message || 'Could not save meeting. Please try again.';
          this.cdr.markForCheck();
        },
      });
  }

  quickUpdateMeetingStatus(meeting: any, status: string): void {
    if (!this.activeLead || !meeting?.id || meeting.status === status) return;
    this.api
      .updateLeadMeeting(this.activeLead.id, meeting.id, {
        status,
        send_reminders: status === 'Rescheduled',
      })
      .subscribe({
        next: () => {
          this.messageService.add({
            severity: 'success',
            summary: 'Meeting Updated',
            detail: `Status changed to ${status}.`,
          });
          this.refreshActiveLeadDetails(this.activeLead.id);
          this.loadUpcomingMeetings();
        },
        error: (err: any) => {
          this.messageService.add({
            severity: 'error',
            summary: 'Update Failed',
            detail: err?.error?.message || 'Could not update meeting status.',
          });
        },
      });
  }

  resendMeetingReminder(meeting: any): void {
    if (!this.activeLead || this.remindingMeetingId === meeting.id) return;
    this.remindingMeetingId = meeting.id;
    this.api
      .remindLeadMeeting(this.activeLead.id, meeting.id)
      .pipe(
        timeout(20000),
        finalize(() => { this.remindingMeetingId = null; this.cdr.markForCheck(); })
      )
      .subscribe({
        next: (res: any) => {
          const d = res?.dispatch || {};
          const detail = `Email: ${d.email_sent ? 'Sent' : d.email_status || 'Failed'} • WhatsApp: ${d.whatsapp_sent ? 'Sent' : d.whatsapp_status || 'Not sent'}`;
          this.messageService.add({ severity: 'success', summary: 'Reminder Dispatched', detail, life: 6000 });
          this.refreshActiveLeadDetails(this.activeLead.id);
        },
        error: (err: any) => {
          this.messageService.add({
            severity: 'error',
            summary: 'Reminder Failed',
            detail: err?.error?.message || 'Could not dispatch meeting reminder.',
          });
        },
      });
  }

  deleteMeeting(meeting: any): void {
    if (!this.activeLead) return;
    this.confirmationService.confirm({
      header: 'Delete Meeting',
      message: `Delete meeting "${meeting.title}"?`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Delete',
      rejectLabel: 'Cancel',
      accept: () => {
        this.api.deleteLeadMeeting(this.activeLead.id, meeting.id).subscribe({
          next: () => {
            this.meetings = this.meetings.filter((m) => m.id !== meeting.id);
            this.messageService.add({ severity: 'info', summary: 'Deleted', detail: 'Meeting deleted.' });
            this.refreshActiveLeadDetails(this.activeLead.id);
            this.loadUpcomingMeetings();
          },
          error: (err: any) => {
            this.messageService.add({
              severity: 'error',
              summary: 'Delete Failed',
              detail: err?.error?.message || 'Could not delete meeting.',
            });
          },
        });
      },
    });
  }

  /* =========================================================
     Quick Actions & Conversion
     ========================================================= */

  openWhatsAppLead(lead: any): void {
    const msg = formatBrandedWhatsAppMessage([
      `Hello *${lead.name}*,`,
      ``,
      `Thank you for connecting with us${lead.service_interest ? ` regarding *${lead.service_interest}*` : ''}.`,
      lead.costing_amount ? `Quoted Costing: *${formatINR(lead.costing_amount)}*` : '',
      `Let us know a convenient time to discuss your requirements.`,
    ].filter((line, idx, arr) => line !== '' || idx === 1));
    const url = buildWhatsAppUrl(lead.phone, msg);
    if (!url) {
      this.messageService.add({ severity: 'warn', summary: 'Invalid Phone', detail: 'No valid WhatsApp number found for this lead.' });
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  callLead(lead: any): void {
    const phone = String(lead?.phone || '').replace(/[^\d+]/g, '');
    if (phone) {
      window.open(`tel:${phone}`, '_self');
    }
  }

  viewClient(clientId: number): void {
    this.router.navigate(['/clients'], { queryParams: { clientId } });
  }

  convertLead(lead: any): void {
    if (lead.status === 'Converted' && lead.converted_client_id) {
      this.viewClient(lead.converted_client_id);
      return;
    }

    this.confirmationService.confirm({
      header: 'Convert Lead to Client',
      message: `Convert "${lead.name}" (${lead.phone}) into a Client record with service interest, costing, and assigned staff notes?`,
      icon: 'pi pi-user-plus',
      acceptLabel: 'Convert to Client',
      rejectLabel: 'Cancel',
      accept: () => {
        this.api.convertLeadToClient(lead.id).subscribe({
          next: (res: any) => {
            const client = res?.client;
            const updatedLead = res?.lead;
            if (updatedLead) {
              this.syncLeadInList(updatedLead);
              if (this.activeLead && this.activeLead.id === updatedLead.id) {
                this.activeLead = this.decorateLead(updatedLead);
              }
            }
            if (client?.id) {
              this.lastConvertedClient = {
                id: Number(client.id),
                name: client.name || lead.name,
                leadName: lead.name,
              };
            }
            this.messageService.add({
              severity: 'success',
              summary: 'Lead Converted',
              detail: res?.message || `${lead.name} converted to a client.`,
              life: 7000,
            });
            this.loadLeads();
            this.loadUpcomingMeetings();
          },
          error: (err: any) => {
            this.messageService.add({
              severity: 'error',
              summary: 'Conversion Failed',
              detail: err?.error?.message || 'Could not convert lead.',
            });
            this.cdr.markForCheck();
          },
        });
      },
    });
  }

  deleteLead(lead: any): void {
    this.confirmationService.confirm({
      header: 'Delete Lead',
      message: `Are you sure you want to delete lead "${lead.name}"? All call logs and meetings for this lead will also be removed.`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Delete',
      rejectLabel: 'Cancel',
      accept: () => {
        this.api.deleteLead(lead.id).subscribe({
          next: () => {
            this.messageService.add({
              severity: 'info',
              summary: 'Deleted',
              detail: `Lead "${lead.name}" deleted.`,
            });
            if (this.activeLead?.id === lead.id) {
              this.showDetailModal = false;
              this.activeLead = null;
            }
            this.loadLeads();
            this.loadUpcomingMeetings();
          },
          error: (err: any) => {
            this.messageService.add({
              severity: 'error',
              summary: 'Delete Failed',
              detail: err?.error?.message || 'Could not delete lead.',
            });
          },
        });
      },
    });
  }

  formatEst(val: any): string {
    return val !== null && val !== undefined && val !== '' ? formatINR(val) : '—';
  }
}
