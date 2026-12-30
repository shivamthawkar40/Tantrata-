import { Component, OnInit, OnDestroy, inject, ChangeDetectorRef, ChangeDetectionStrategy, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { DialogModule } from 'primeng/dialog';
import { ButtonModule } from 'primeng/button';
import { SelectModule } from 'primeng/select';
import { InputTextModule } from 'primeng/inputtext';
import { InputNumberModule } from 'primeng/inputnumber';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ApiService } from '../../services/api.service';
import { AuthService } from '../../services/auth.service';
import { SearchService } from '../../services/search.service';
import { PageActionService } from '../../services/page-action.service';
import { capitalizeFirst } from '../../shared/validation';
import { CapitalizeFirstDirective } from '../../shared/capitalize-first.directive';

type CycleFilter = 'all' | 'monthly' | 'yearly' | 'one_time';
type ViewMode = 'grid' | 'list';

interface ServiceDecorated {
  id: number;
  name: string;
  description: string;
  default_price: number;
  billing_cycle: string;
  cycleLabel: string;
  is_active: boolean;
  projects_count: number;
  iconClass: string;
  iconTheme: string;
  fallbackDesc: string;
}

@Component({
  selector: 'app-services',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    DialogModule,
    ButtonModule,
    SelectModule,
    InputTextModule,
    InputNumberModule,
    TableModule,
    TagModule,
    CapitalizeFirstDirective,
  ],
  templateUrl: './services.component.html',
  styleUrl: './services.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ServicesComponent implements OnInit, OnDestroy {
  private api = inject(ApiService);
  private router = inject(Router);
  auth = inject(AuthService);
  private searchService = inject(SearchService);
  private pageActionService = inject(PageActionService);
  private cdr = inject(ChangeDetectorRef);
  private messageService = inject(MessageService);
  private confirmationService = inject(ConfirmationService);
  private searchSub?: Subscription;
  private addActionSub?: Subscription;
  private loadSub?: Subscription;
  private countRafId: number | null = null;

  @Input() searchQuery = '';
  localSearch = '';
  statusFilter: boolean | null = null;
  cycleFilter: CycleFilter = 'all';
  sortAsc = true;
  viewMode: ViewMode = 'grid';

  services: any[] = [];
  filteredServices: ServiceDecorated[] = [];
  togglingIds = new Set<number>();

  // Real live KPI stats + smooth count-up display values
  totalServicesCount = 0;
  activeServicesCount = 0;
  activePct = 0;
  distinctCyclesCount = 0;
  monthlyCount = 0;
  yearlyCount = 0;
  oneTimeCount = 0;

  displayTotalServices = 0;
  displayActiveServices = 0;
  displayDistinctCycles = 0;

  statusFilterOptions = [
    { label: 'All Statuses', value: null },
    { label: 'Active', value: true },
    { label: 'Inactive', value: false },
  ];

  cycleFilterPills: Array<{ label: string; value: CycleFilter }> = [
    { label: 'All', value: 'all' },
    { label: 'Monthly', value: 'monthly' },
    { label: 'Yearly', value: 'yearly' },
    { label: 'One Time', value: 'one_time' },
  ];

  showServiceModal = false;
  isSubmitting = false;
  serviceNameError = '';
  formError = '';
  editingServiceId: number | null = null;
  newService = {
    name: '',
    description: '',
    default_price: 0,
    billing_cycle: 'yearly',
    is_active: true,
  };
  cycleOptions = [
    { label: 'One Time', value: 'one_time' },
    { label: 'Monthly', value: 'monthly' },
    { label: 'Yearly', value: 'yearly' },
  ];
  statusOptions = [
    { label: 'Active', value: true },
    { label: 'Inactive', value: false },
  ];

  ngOnInit(): void {
    this.searchSub = this.searchService.query$.subscribe((q) => {
      this.searchQuery = q;
      this.updateFilteredServices();
      this.cdr.markForCheck();
    });
    this.addActionSub = this.pageActionService.addService$.subscribe(() => {
      if (this.auth.canAdd('services')) {
        this.openServiceModal();
        this.cdr.markForCheck();
      }
    });
    this.loadServices();
  }

  ngOnDestroy(): void {
    this.searchSub?.unsubscribe();
    this.addActionSub?.unsubscribe();
    this.loadSub?.unsubscribe();
    if (this.countRafId !== null) {
      cancelAnimationFrame(this.countRafId);
    }
  }

  loadServices(): void {
    this.loadSub?.unsubscribe();
    this.loadSub = this.api.getServices().subscribe({
      next: (res) => {
        this.services = Array.isArray(res) ? res : [];
        this.computeStats(true);
        this.updateFilteredServices();
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.messageService.add({
          severity: 'error',
          summary: 'Load Failed',
          detail: err?.error?.message || 'Could not load services.',
        });
      },
    });
  }

  setCycleFilter(cycle: CycleFilter): void {
    if (this.cycleFilter === cycle) return;
    this.cycleFilter = cycle;
    this.updateFilteredServices();
  }

  setViewMode(mode: ViewMode): void {
    this.viewMode = mode;
  }

  toggleSort(): void {
    this.sortAsc = !this.sortAsc;
    this.updateFilteredServices();
  }

  clearLocalSearch(): void {
    this.localSearch = '';
    this.updateFilteredServices();
  }

  updateFilteredServices(): void {
    const q = (this.localSearch || this.searchQuery).trim().toLowerCase();
    const list = this.services.filter((s) => {
      if (this.statusFilter !== null) {
        const isActive = s.is_active !== false;
        if (isActive !== this.statusFilter) return false;
      }
      if (this.cycleFilter !== 'all') {
        const cyc = this.normalizeCycle(s.billing_cycle);
        if (cyc !== this.cycleFilter) return false;
      }
      if (!q) return true;
      return [s.name, s.description, s.billing_cycle].some((v) =>
        (v || '').toString().toLowerCase().includes(q)
      );
    });
    const sorted = [...list].sort((a, b) => {
      const cmp = String(a.name || '').localeCompare(String(b.name || ''));
      return this.sortAsc ? cmp : -cmp;
    });
    this.filteredServices = sorted.map((s) => this.decorateService(s));
  }

  trackByServiceId(_index: number, item: ServiceDecorated): number {
    return item.id;
  }

  private normalizeCycle(raw: string | null | undefined): string {
    const v = String(raw || 'yearly').toLowerCase().trim();
    if (v === 'one time' || v === 'one-time' || v === 'one_time' || v === 'onetime') return 'one_time';
    if (v === 'monthly') return 'monthly';
    if (v === 'yearly' || v === 'annual') return 'yearly';
    return v || 'yearly';
  }

  private getCycleLabel(raw: string | null | undefined): string {
    const c = this.normalizeCycle(raw);
    if (c === 'one_time') return 'One Time';
    if (c === 'monthly') return 'Monthly';
    if (c === 'yearly') return 'Yearly';
    return c.charAt(0).toUpperCase() + c.slice(1);
  }

  private getIconForService(name: string): { iconClass: string; iconTheme: string } {
    const n = (name || '').toLowerCase();
    if (/web|site|dev|app|code|soft|portal|ecom/.test(n)) {
      return { iconClass: 'pi pi-code', iconTheme: 'theme-teal' };
    }
    if (/domain|dns|url/.test(n)) {
      return { iconClass: 'pi pi-globe', iconTheme: 'theme-sky' };
    }
    if (/host|server|cloud|ssl|email/.test(n)) {
      return { iconClass: 'pi pi-server', iconTheme: 'theme-indigo' };
    }
    if (/market|seo|ads|social|smm|brand|promo/.test(n)) {
      return { iconClass: 'pi pi-megaphone', iconTheme: 'theme-emerald' };
    }
    if (/design|ui|ux|logo|graphic|figma/.test(n)) {
      return { iconClass: 'pi pi-palette', iconTheme: 'theme-violet' };
    }
    if (/maint|support|amc|care|fix/.test(n)) {
      return { iconClass: 'pi pi-wrench', iconTheme: 'theme-amber' };
    }
    if (/sec|backup|protect/.test(n)) {
      return { iconClass: 'pi pi-shield', iconTheme: 'theme-rose' };
    }
    return { iconClass: 'pi pi-box', iconTheme: 'theme-teal' };
  }

  private decorateService(s: any): ServiceDecorated {
    const cycle = this.normalizeCycle(s.billing_cycle);
    const cycleLabel = this.getCycleLabel(cycle);
    const { iconClass, iconTheme } = this.getIconForService(s.name || '');
    const desc = (s.description || '').toString().trim();
    return {
      id: Number(s.id),
      name: String(s.name || 'Service'),
      description: desc,
      default_price: Number(s.default_price) || 0,
      billing_cycle: cycle,
      cycleLabel,
      is_active: s.is_active !== false,
      projects_count: Number(s.projects_count ?? 0),
      iconClass,
      iconTheme,
      fallbackDesc: `Reusable ${cycleLabel.toLowerCase()} service category for client projects.`,
    };
  }

  private computeStats(animate = false): void {
    const total = this.services.length;
    const active = this.services.filter((s) => s.is_active !== false).length;
    let monthly = 0;
    let yearly = 0;
    let oneTime = 0;
    const cycleSet = new Set<string>();

    for (const s of this.services) {
      const c = this.normalizeCycle(s.billing_cycle);
      cycleSet.add(c);
      if (c === 'monthly') monthly++;
      else if (c === 'yearly') yearly++;
      else if (c === 'one_time') oneTime++;
    }

    this.totalServicesCount = total;
    this.activeServicesCount = active;
    this.activePct = total > 0 ? Math.round((active / total) * 100) : 0;
    this.distinctCyclesCount = cycleSet.size;
    this.monthlyCount = monthly;
    this.yearlyCount = yearly;
    this.oneTimeCount = oneTime;

    if (!animate) {
      this.displayTotalServices = total;
      this.displayActiveServices = active;
      this.displayDistinctCycles = cycleSet.size;
      return;
    }

    const reduced =
      typeof window !== 'undefined' &&
      (window.innerWidth < 768 ||
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    if (reduced) {
      this.displayTotalServices = total;
      this.displayActiveServices = active;
      this.displayDistinctCycles = cycleSet.size;
      return;
    }

    if (this.countRafId !== null) cancelAnimationFrame(this.countRafId);
    const startTime = performance.now();
    const duration = 550;
    const step = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      this.displayTotalServices = Math.round(total * eased);
      this.displayActiveServices = Math.round(active * eased);
      this.displayDistinctCycles = Math.round(cycleSet.size * eased);
      this.cdr.markForCheck();
      if (t < 1) {
        this.countRafId = requestAnimationFrame(step);
      } else {
        this.displayTotalServices = total;
        this.displayActiveServices = active;
        this.displayDistinctCycles = cycleSet.size;
        this.countRafId = null;
        this.cdr.markForCheck();
      }
    };
    this.countRafId = requestAnimationFrame(step);
  }

  toggleServiceStatus(service: ServiceDecorated, event?: Event): void {
    event?.stopPropagation();
    if (!this.auth.canEdit('services') || this.togglingIds.has(service.id)) return;

    const target = this.services.find((x) => Number(x.id) === service.id);
    if (!target) return;

    const prev = target.is_active !== false;
    const next = !prev;
    target.is_active = next;
    this.togglingIds.add(service.id);
    this.computeStats(false);
    this.updateFilteredServices();
    this.cdr.markForCheck();

    this.api.updateService(service.id, { is_active: next }).subscribe({
      next: () => {
        this.togglingIds.delete(service.id);
        this.api.logActivity({
          module: 'services',
          action_type: 'Service Updated',
          description: `Marked service "${service.name}" as ${next ? 'Active' : 'Inactive'}`,
        });
        this.messageService.add({
          severity: 'success',
          summary: 'Status Updated',
          detail: `${service.name} is now ${next ? 'Active' : 'Inactive'}.`,
        });
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.togglingIds.delete(service.id);
        target.is_active = prev;
        this.computeStats(false);
        this.updateFilteredServices();
        this.messageService.add({
          severity: 'error',
          summary: 'Update Failed',
          detail: err?.error?.message || 'Could not update service status.',
        });
        this.cdr.markForCheck();
      },
    });
  }

  goToServiceProjects(service: ServiceDecorated, event?: Event): void {
    event?.stopPropagation();
    this.router.navigate(['/projects'], {
      queryParams: { serviceId: service.id, service: service.name },
    });
  }

  openServiceModal(): void {
    this.editingServiceId = null;
    this.serviceNameError = '';
    this.formError = '';
    this.newService = {
      name: '',
      description: '',
      default_price: 0,
      billing_cycle: 'yearly',
      is_active: true,
    };
    this.showServiceModal = true;
  }

  openViewEditService(s: any, event?: Event): void {
    event?.stopPropagation();
    this.editingServiceId = s.id;
    this.serviceNameError = '';
    this.formError = '';
    this.newService = {
      name: s.name || '',
      description: s.description || '',
      default_price: Number(s.default_price) || 0,
      billing_cycle: this.normalizeCycle(s.billing_cycle),
      is_active: s.is_active !== false,
    };
    this.showServiceModal = true;
  }

  saveService(): void {
    this.serviceNameError = '';
    this.formError = '';
    const sname = capitalizeFirst(this.newService.name.trim());
    this.newService.name = sname;
    if (!sname) {
      this.serviceNameError = 'Service name is required.';
      return;
    }
    if (this.isSubmitting) return;

    this.isSubmitting = true;
    const payload = {
      ...this.newService,
      name: sname,
      description: this.newService.description.trim() || null,
    };
    const req$ = this.editingServiceId
      ? this.api.updateService(this.editingServiceId, payload)
      : this.api.createService(payload);

    req$.subscribe({
      next: () => {
        this.isSubmitting = false;
        this.showServiceModal = false;
        this.api.logActivity({
          module: 'services',
          action_type: this.editingServiceId ? 'Service Updated' : 'Service Added',
          description: `${this.editingServiceId ? 'Updated' : 'Added'} service "${payload.name}"`,
        });
        this.messageService.add({
          severity: 'success',
          summary: 'Saved',
          detail: this.editingServiceId ? 'Service updated' : 'Service created',
        });
        this.loadServices();
      },
      error: (err) => {
        this.isSubmitting = false;
        const errors = err?.error?.errors;
        if (errors?.name?.[0]) {
          this.serviceNameError = errors.name[0];
        }
        this.formError = err?.error?.message || 'Could not save service.';
        this.cdr.markForCheck();
      },
    });
  }

  deleteService(id: number, event?: Event): void {
    event?.stopPropagation();
    const target = this.services?.find((s: any) => s.id === id);
    const label = target?.name ? `"${target.name}"` : 'this service';
    this.confirmationService.confirm({
      header: 'Delete Service',
      message: `Are you sure you want to delete ${label}?`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Delete',
      rejectLabel: 'Cancel',
      accept: () => {
        this.api.deleteService(id).subscribe({
          next: () => {
            this.api.logActivity({
              module: 'services',
              action_type: 'Service Deleted',
              description: `Deleted service ${label}`,
            });
            this.messageService.add({
              severity: 'info',
              summary: 'Deleted',
              detail: 'Service deleted',
            });
            this.loadServices();
          },
        });
      },
    });
  }
}
