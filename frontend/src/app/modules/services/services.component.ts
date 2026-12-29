import { Component, OnInit, OnDestroy, inject, ChangeDetectorRef, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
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
import { SearchService } from '../../services/search.service';
import { capitalizeFirst } from '../../shared/validation';
import { CapitalizeFirstDirective } from '../../shared/capitalize-first.directive';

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
})
export class ServicesComponent implements OnInit, OnDestroy {
  private api = inject(ApiService);
  private searchService = inject(SearchService);
  private cdr = inject(ChangeDetectorRef);
  private messageService = inject(MessageService);
  private confirmationService = inject(ConfirmationService);
  private searchSub?: Subscription;

  @Input() searchQuery = '';
  localSearch = '';
  statusFilter: boolean | null = null;
  services: any[] = [];
  filteredServices: any[] = [];

  statusFilterOptions = [
    { label: 'All Statuses', value: null },
    { label: 'Active', value: true },
    { label: 'Inactive', value: false },
  ];

  updateFilteredServices(): void {
    const q = (this.localSearch || this.searchQuery).trim().toLowerCase();
    this.filteredServices = this.services.filter((s) => {
      if (this.statusFilter !== null) {
        const isActive = s.is_active !== false;
        if (isActive !== this.statusFilter) return false;
      }
      if (!q) return true;
      return [s.name, s.billing_cycle].some((v) => (v || '').toString().toLowerCase().includes(q));
    });
  }

  showServiceModal = false;
  isSubmitting = false;
  serviceNameError = '';
  formError = '';
  editingServiceId: number | null = null;
  newService = { name: '', default_price: 0, billing_cycle: 'yearly', is_active: true };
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
    this.loadServices();
  }

  ngOnDestroy(): void {
    this.searchSub?.unsubscribe();
  }

  loadServices(): void {
    this.api.getServices().subscribe({
      next: (res) => {
        this.services = Array.isArray(res) ? res : [];
        this.updateFilteredServices();
        this.cdr.markForCheck();
      },
    });
  }

  openServiceModal(): void {
    this.editingServiceId = null;
    this.serviceNameError = '';
    this.formError = '';
    this.newService = { name: '', default_price: 0, billing_cycle: 'yearly', is_active: true };
    this.showServiceModal = true;
  }

  openViewEditService(s: any): void {
    this.editingServiceId = s.id;
    this.serviceNameError = '';
    this.formError = '';
    this.newService = {
      name: s.name || '',
      default_price: Number(s.default_price) || 0,
      billing_cycle: s.billing_cycle || 'yearly',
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
    const payload = { ...this.newService, name: sname };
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

  deleteService(id: number): void {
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
            this.messageService.add({ severity: 'info', summary: 'Deleted', detail: 'Service deleted' });
            this.loadServices();
          },
        });
      },
    });
  }
}
