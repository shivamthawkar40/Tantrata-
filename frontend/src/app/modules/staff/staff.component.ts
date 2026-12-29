import { Component, OnInit, OnDestroy, inject, ChangeDetectorRef, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { DialogModule } from 'primeng/dialog';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { InputMaskModule } from 'primeng/inputmask';
import { SelectModule } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ApiService } from '../../services/api.service';
import { AuthService, ALL_MODULES } from '../../services/auth.service';
import { SearchService } from '../../services/search.service';
import {
  autoCapitalizeName,
  extractIndianPhoneDigits,
  formatIndianPhoneDisplay,
  formatPhoneForMask,
} from '../../shared/validation';

@Component({
  selector: 'app-staff',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    DialogModule,
    ButtonModule,
    InputTextModule,
    InputMaskModule,
    SelectModule,
    TableModule,
    TagModule,
  ],
  templateUrl: './staff.component.html',
  styleUrl: './staff.component.scss',
})
export class StaffComponent implements OnInit, OnDestroy {
  private api = inject(ApiService);
  auth = inject(AuthService);
  private searchService = inject(SearchService);
  private cdr = inject(ChangeDetectorRef);
  private messageService = inject(MessageService);
  private confirmationService = inject(ConfirmationService);
  private searchSub?: Subscription;
  readonly moduleOptions = ALL_MODULES;

  @Input() searchQuery = '';
  localSearch = '';
  roleFilter: string | null = null;
  statusFilter: boolean | null = null;
  staff: any[] = [];
  filteredStaff: any[] = [];

  roleFilterOptions = [
    { label: 'All Roles', value: null },
    { label: 'Super Admin', value: 'super_admin' },
    { label: 'Admin', value: 'admin' },
    { label: 'Staff', value: 'staff' },
  ];

  statusFilterOptions = [
    { label: 'All Statuses', value: null },
    { label: 'Active', value: true },
    { label: 'Inactive', value: false },
  ];

  updateFilteredStaff(): void {
    const q = (this.localSearch || this.searchQuery).trim().toLowerCase();
    this.filteredStaff = this.staff.filter((st) => {
      if (this.roleFilter && st.role !== this.roleFilter) return false;
      if (this.statusFilter !== null && (st.is_active !== false) !== this.statusFilter) return false;
      if (!q) return true;
      return [st.name, st.phone, st.email, st.role].some((v) => (v || '').toString().toLowerCase().includes(q));
    });
  }

  showStaffModal = false;
  isSubmitting = false;
  formError = '';
  staffNameError = '';
  showPassword = false;
  showConfirmPassword = false;
  editingStaffId: number | null = null;
  newStaff = {
    name: '',
    phone: '',
    email: '',
    password: '',
    password_confirmation: '',
    role: 'staff',
    is_active: true,
    permissions: [] as string[],
  };

  roleOptions = [
    { label: 'Super Admin', value: 'super_admin' },
    { label: 'Admin', value: 'admin' },
    { label: 'Staff', value: 'staff' },
  ];

  statusOptions = [
    { label: 'Active', value: true },
    { label: 'Inactive', value: false },
  ];

  ngOnInit(): void {
    this.searchSub = this.searchService.query$.subscribe((q) => {
      this.searchQuery = q;
      this.updateFilteredStaff();
      this.cdr.markForCheck();
    });
    this.loadStaff();
  }

  ngOnDestroy(): void {
    this.searchSub?.unsubscribe();
  }

  formatPhone(raw: string | null | undefined): string {
    return formatIndianPhoneDisplay(raw);
  }

  loadStaff(): void {
    this.api.getStaff().subscribe({
      next: (res) => {
        this.staff = Array.isArray(res) ? res : [];
        this.updateFilteredStaff();
        this.cdr.markForCheck();
      },
    });
  }

  openStaffModal(): void {
    this.editingStaffId = null;
    this.formError = '';
    this.staffNameError = '';
    this.showPassword = false;
    this.showConfirmPassword = false;
    this.newStaff = {
      name: '',
      phone: '',
      email: '',
      password: '',
      password_confirmation: '',
      role: 'staff',
      is_active: true,
      permissions: ['dashboard', 'clients'],
    };
    this.showStaffModal = true;
  }

  openViewEditStaff(st: any): void {
    this.editingStaffId = st.id;
    this.formError = '';
    this.staffNameError = '';
    const existingPerms = Array.isArray(st.permissions) ? [...st.permissions] : [];
    this.newStaff = {
      name: st.name || '',
      phone: formatPhoneForMask(st.phone),
      email: st.email || '',
      password: '',
      password_confirmation: '',
      role: st.role || 'staff',
      is_active: st.is_active !== false,
      permissions: existingPerms,
    };
    this.showStaffModal = true;
  }

  hasModulePermission(key: string): boolean {
    if (this.newStaff.role === 'admin' || this.newStaff.role === 'super_admin') {
      return true;
    }
    return this.newStaff.permissions.includes(key);
  }

  toggleModulePermission(key: string, checked: boolean): void {
    if (this.newStaff.role === 'admin' || this.newStaff.role === 'super_admin') {
      return;
    }
    if (checked) {
      if (!this.newStaff.permissions.includes(key)) {
        this.newStaff.permissions = [...this.newStaff.permissions, key];
      }
    } else {
      this.newStaff.permissions = this.newStaff.permissions.filter((p) => p !== key);
    }
  }

  onStaffNameChange(value: string): void {
    const capitalized = autoCapitalizeName(value);
    if (this.newStaff.name !== capitalized) {
      this.newStaff.name = capitalized;
    }
    if (this.staffNameError) {
      this.staffNameError = '';
    }
  }

  onStaffNameBlur(): void {
    this.newStaff.name = autoCapitalizeName((this.newStaff.name || '').trim());
  }

  saveStaff(): void {
    if (this.isSubmitting) return;
    this.formError = '';
    this.staffNameError = '';
    const name = autoCapitalizeName((this.newStaff.name || '').trim());
    this.newStaff.name = name;
    const digits = extractIndianPhoneDigits(this.newStaff.phone);

    if (!name) {
      this.staffNameError = 'Staff name is required.';
      this.formError = this.staffNameError;
      return;
    }
    if (digits && !/^[6-9]\d{9}$/.test(digits)) {
      this.formError = 'Phone number must be a valid 10-digit Indian mobile number starting with 6-9.';
      return;
    }
    if (this.newStaff.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(this.newStaff.email)) {
      this.formError = 'Please enter a valid email address.';
      return;
    }
    if (!this.editingStaffId && (!this.newStaff.password || this.newStaff.password.length < 6)) {
      this.formError = 'Password must be at least 6 characters.';
      return;
    }
    if (!this.editingStaffId && this.newStaff.password !== this.newStaff.password_confirmation) {
      this.formError = 'Password and Confirm Password do not match.';
      return;
    }

    this.isSubmitting = true;
    const payload: any = {
      name,
      phone: digits ? `+91${digits}` : null,
      email: this.newStaff.email || null,
      role: this.newStaff.role,
      is_active: this.newStaff.is_active,
      permissions:
        this.newStaff.role === 'admin' || this.newStaff.role === 'super_admin'
          ? this.moduleOptions.map((m) => m.key)
          : this.newStaff.permissions,
    };
    if (this.newStaff.password) {
      payload.password = this.newStaff.password;
      payload.password_confirmation = this.newStaff.password_confirmation;
    }

    const req$ = this.editingStaffId
      ? this.api.updateStaff(this.editingStaffId, payload)
      : this.api.createStaff(payload);

    req$.subscribe({
      next: () => {
        this.isSubmitting = false;
        this.showStaffModal = false;
        this.api.logActivity({
          module: 'staff',
          action_type: this.editingStaffId ? 'Staff Updated' : 'Staff Added',
          description: `${this.editingStaffId ? 'Updated' : 'Added'} staff member "${payload.name}" (${payload.role})`,
        });
        this.messageService.add({ severity: 'success', summary: 'Saved', detail: this.editingStaffId ? 'Staff updated' : 'Staff created' });
        this.loadStaff();
      },
      error: (err) => {
        this.isSubmitting = false;
        const errors = err?.error?.errors;
        if (errors?.name?.[0]) {
          this.staffNameError = errors.name[0];
        }
        this.formError = err?.error?.message || 'Could not save staff member.';
        this.cdr.markForCheck();
      },
    });
  }

  deleteStaff(id: number): void {
    const target = this.staff?.find((s: any) => s.id === id);
    const label = target?.name ? `"${target.name}"` : 'this staff member';
    this.confirmationService.confirm({
      header: 'Delete Staff Member',
      message: `Are you sure you want to delete ${label}?`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Delete',
      rejectLabel: 'Cancel',
      accept: () => {
        this.api.deleteStaff(id).subscribe({
          next: () => {
            this.api.logActivity({
              module: 'staff',
              action_type: 'Staff Deleted',
              description: `Deleted staff member ${label}`,
            });
            this.messageService.add({ severity: 'info', summary: 'Deleted', detail: 'Staff deleted' });
            this.loadStaff();
          },
        });
      },
    });
  }
}
