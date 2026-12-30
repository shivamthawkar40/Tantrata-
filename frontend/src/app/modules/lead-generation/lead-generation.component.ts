import { Component, OnInit, OnDestroy, inject, ChangeDetectorRef, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { InputNumberModule } from 'primeng/inputnumber';
import { SelectModule } from 'primeng/select';
import { DialogModule } from 'primeng/dialog';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ApiService } from '../../services/api.service';
import { AuthService } from '../../services/auth.service';
import { SearchService } from '../../services/search.service';
import { DdmmyyyyPipe } from '../../shared/date-format';
import { InrPipe, formatINR } from '../../shared/currency-format';
import { DateInputComponent } from '../../shared/date-input.component';
import { buildWhatsAppUrl, formatBrandedWhatsAppMessage } from '../../shared/whatsapp';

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
    DialogModule,
    TableModule,
    TagModule,
    DdmmyyyyPipe,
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
  staffList: any[] = [];
  staffFilterOptions: Array<{ label: string; value: string }> = [{ label: 'All Staff', value: 'all' }];
  staffSelectOptions: Array<{ label: string; value: number | null }> = [{ label: 'Unassigned', value: null }];
  isLoading = false;

  // KPI metrics
  totalLeads = 0;
  newCount = 0;
  qualifiedCount = 0;
  convertedCount = 0;
  pipelineValue = 0;

  // Modal state
  showLeadModal = false;
  isSavingLead = false;
  leadFormError = '';
  editingLeadId: number | null = null;
  leadForm: any = {
    name: '',
    company_name: '',
    phone: '',
    email: '',
    service_interest: '',
    source: 'Website',
    status: 'New',
    estimated_value: null,
    follow_up_date: '',
    assigned_to: null,
    notes: '',
  };

  statusOptions = [
    { label: 'New', value: 'New' },
    { label: 'Contacted', value: 'Contacted' },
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

  ngOnInit(): void {
    this.searchSub = this.searchService.query$.subscribe((q) => {
      this.searchQuery = q;
      this.applyFilters();
      this.cdr.markForCheck();
    });
    this.loadStaff();
    this.loadLeads();
  }

  ngOnDestroy(): void {
    this.searchSub?.unsubscribe();
  }

  trackById(_index: number, item: any): any {
    return item?.id ?? _index;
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
        this.leads = Array.isArray(res) ? res : [];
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

  applyFilters(): void {
    const q = (this.localSearch || this.searchQuery).trim().toLowerCase();
    this.filteredLeads = this.leads.filter((l) => {
      if (this.statusFilter !== 'all' && l.status !== this.statusFilter) return false;
      if (this.sourceFilter !== 'all' && l.source !== this.sourceFilter) return false;
      if (this.staffFilter !== 'all' && String(l.assigned_to || '') !== String(this.staffFilter)) return false;
      if (!q) return true;
      return [l.name, l.company_name, l.phone, l.email, l.service_interest, l.source].some((v) =>
        (v || '').toString().toLowerCase().includes(q)
      );
    });

    this.totalLeads = this.leads.length;
    this.newCount = this.leads.filter((l) => l.status === 'New').length;
    this.qualifiedCount = this.leads.filter((l) => l.status === 'Qualified' || l.status === 'Proposal Sent').length;
    this.convertedCount = this.leads.filter((l) => l.status === 'Converted').length;
    this.pipelineValue = this.leads
      .filter((l) => l.status !== 'Lost')
      .reduce((sum, l) => sum + (Number(l.estimated_value) || 0), 0);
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

  openAddLead(): void {
    this.editingLeadId = null;
    this.leadFormError = '';
    this.leadForm = {
      name: '',
      company_name: '',
      phone: '',
      email: '',
      service_interest: '',
      source: 'Website',
      status: 'New',
      estimated_value: null,
      follow_up_date: '',
      assigned_to: null,
      notes: '',
    };
    this.showLeadModal = true;
  }

  openEditLead(lead: any): void {
    this.editingLeadId = lead.id;
    this.leadFormError = '';
    this.leadForm = {
      name: lead.name || '',
      company_name: lead.company_name || '',
      phone: lead.phone || '',
      email: lead.email || '',
      service_interest: lead.service_interest || '',
      source: lead.source || 'Website',
      status: lead.status || 'New',
      estimated_value: lead.estimated_value !== null && lead.estimated_value !== undefined ? Number(lead.estimated_value) : null,
      follow_up_date: lead.follow_up_date ? String(lead.follow_up_date).slice(0, 10) : '',
      assigned_to: lead.assigned_to ? Number(lead.assigned_to) : null,
      notes: lead.notes || '',
    };
    this.showLeadModal = true;
  }

  saveLead(): void {
    this.leadFormError = '';
    const name = (this.leadForm.name || '').trim();
    const phone = (this.leadForm.phone || '').trim();
    if (!name) {
      this.leadFormError = 'Lead Name is required.';
      return;
    }
    if (!phone) {
      this.leadFormError = 'Phone number is required.';
      return;
    }
    if (this.isSavingLead) return;

    this.isSavingLead = true;
    const payload = {
      ...this.leadForm,
      name,
      phone,
      company_name: (this.leadForm.company_name || '').trim() || null,
      email: (this.leadForm.email || '').trim() || null,
      service_interest: (this.leadForm.service_interest || '').trim() || null,
      follow_up_date: this.leadForm.follow_up_date || null,
      notes: (this.leadForm.notes || '').trim() || null,
    };

    const req$ = this.editingLeadId
      ? this.api.updateLead(this.editingLeadId, payload)
      : this.api.createLead(payload);

    req$.subscribe({
      next: () => {
        this.isSavingLead = false;
        this.showLeadModal = false;
        this.messageService.add({
          severity: 'success',
          summary: this.editingLeadId ? 'Lead Updated' : 'Lead Added',
          detail: `${name} saved successfully.`,
        });
        this.loadLeads();
      },
      error: (err: any) => {
        this.isSavingLead = false;
        const errors = err?.error?.errors;
        const firstErr = errors && typeof errors === 'object' ? errors[Object.keys(errors)[0]]?.[0] : null;
        this.leadFormError = firstErr || err?.error?.message || 'Could not save lead.';
        this.cdr.markForCheck();
      },
    });
  }

  openWhatsAppLead(lead: any): void {
    const msg = formatBrandedWhatsAppMessage([
      `Hello *${lead.name}*,`,
      ``,
      `Thank you for connecting with us${lead.service_interest ? ` regarding *${lead.service_interest}*` : ''}.`,
      `Let us know a convenient time to discuss your requirements.`,
    ]);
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

  convertLead(lead: any): void {
    if (lead.status === 'Converted' && lead.converted_client_id) {
      this.router.navigate(['/clients'], { queryParams: { clientId: lead.converted_client_id } });
      return;
    }

    this.confirmationService.confirm({
      header: 'Convert Lead to Client',
      message: `Convert "${lead.name}" (${lead.phone}) into a real Client record?`,
      icon: 'pi pi-user-plus',
      acceptLabel: 'Convert to Client',
      rejectLabel: 'Cancel',
      accept: () => {
        this.api.convertLeadToClient(lead.id).subscribe({
          next: (res: any) => {
            this.messageService.add({
              severity: 'success',
              summary: 'Converted',
              detail: res?.message || `${lead.name} converted to a client.`,
            });
            this.loadLeads();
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
      message: `Are you sure you want to delete lead "${lead.name}"?`,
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
            this.loadLeads();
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
    return val ? formatINR(val) : '—';
  }
}
