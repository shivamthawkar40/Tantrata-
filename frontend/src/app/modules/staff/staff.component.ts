import { Component, OnInit, OnDestroy, ViewChild, inject, ChangeDetectorRef, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, NgForm } from '@angular/forms';
import { Subscription } from 'rxjs';
import { DialogModule } from 'primeng/dialog';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { InputMaskModule } from 'primeng/inputmask';
import { SelectModule } from 'primeng/select';
import { MultiSelectModule } from 'primeng/multiselect';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ApiService } from '../../services/api.service';
import { AuthService, ALL_MODULES, ALL_PERMISSION_ACTIONS, PermissionAction } from '../../services/auth.service';
import { SearchService } from '../../services/search.service';
import {
  autoCapitalizeName,
  extractIndianPhoneDigits,
  formatIndianPhoneDisplay,
  formatPhoneForMask,
  normalizeEmail,
  validateStrictEmail,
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
    MultiSelectModule,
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
  readonly actionOptions = ALL_PERMISSION_ACTIONS;
  private readonly fullActions: PermissionAction[] = ['read', 'add', 'edit', 'delete'];
  permissionsExpanded = false;
  grantedModulesCount = 0;
  moduleActionsView: Record<string, PermissionAction[]> = {};
  moduleChecked: Record<string, boolean> = {};
  isAdminRoleSelected = false;

  @ViewChild('staffForm') staffForm?: NgForm;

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
    module_permissions: {} as Record<string, PermissionAction[]>,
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

  getStaffInitials(name: string | null | undefined): string {
    const parts = String(name || 'S').trim().split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return (parts[0] || 'S').slice(0, 2).toUpperCase();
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
    this.isSubmitting = false;
    this.formError = '';
    this.staffNameError = '';
    this.showPassword = false;
    this.showConfirmPassword = false;
    this.permissionsExpanded = false;
    const modPerms: Record<string, PermissionAction[]> = {};
    for (const m of this.moduleOptions) {
      if (m.key === 'dashboard') {
        modPerms[m.key] = ['read'];
      } else if (m.key === 'clients') {
        modPerms[m.key] = ['read', 'add', 'edit'];
      } else {
        modPerms[m.key] = [];
      }
    }
    this.newStaff = {
      name: '',
      phone: '',
      email: '',
      password: '',
      password_confirmation: '',
      role: 'staff',
      is_active: true,
      permissions: ['dashboard', 'clients'],
      module_permissions: modPerms,
    };
    this.syncPermissionViewState();
    this.showStaffModal = true;
    setTimeout(() => {
      this.resetFormValidationState();
      this.cdr.markForCheck();
    }, 0);
  }

  closeStaffModal(): void {
    this.showStaffModal = false;
    this.isSubmitting = false;
    this.formError = '';
    this.staffNameError = '';
    this.permissionsExpanded = false;
    this.resetFormValidationState();
  }

  onStaffModalHide(): void {
    this.isSubmitting = false;
    this.formError = '';
    this.staffNameError = '';
    this.permissionsExpanded = false;
    this.resetFormValidationState();
  }

  private resetFormValidationState(): void {
    try {
      const form = this.staffForm?.form;
      if (form) {
        form.markAsPristine();
        form.markAsUntouched();
        Object.values(form.controls).forEach((ctrl) => {
          ctrl.markAsPristine();
          ctrl.markAsUntouched();
        });
      }
    } catch {
      // ignore if form view child is not mounted yet
    }
  }

  openViewEditStaff(st: any): void {
    this.editingStaffId = st.id;
    this.isSubmitting = false;
    this.formError = '';
    this.staffNameError = '';
    this.showPassword = false;
    this.showConfirmPassword = false;
    this.permissionsExpanded = false;
    const modPerms: Record<string, PermissionAction[]> = {};
    if (st.module_permissions && typeof st.module_permissions === 'object' && !Array.isArray(st.module_permissions)) {
      for (const m of this.moduleOptions) {
        const list = st.module_permissions[m.key];
        modPerms[m.key] = Array.isArray(list) ? [...list] : [];
      }
    } else if (Array.isArray(st.permissions)) {
      for (const m of this.moduleOptions) {
        modPerms[m.key] = st.permissions.includes(m.key) ? ['read', 'add', 'edit', 'delete'] : [];
      }
    } else {
      for (const m of this.moduleOptions) {
        modPerms[m.key] = [];
      }
    }
    this.newStaff = {
      name: st.name || '',
      phone: formatPhoneForMask(st.phone),
      email: st.email || '',
      password: '',
      password_confirmation: '',
      role: st.role || 'staff',
      is_active: st.is_active !== false,
      permissions: Object.keys(modPerms).filter((k) => modPerms[k].length > 0),
      module_permissions: modPerms,
    };
    this.syncPermissionViewState();
    this.showStaffModal = true;
    setTimeout(() => {
      this.resetFormValidationState();
      this.cdr.markForCheck();
    }, 0);
  }

  trackByModuleKey(_index: number, item: { key: string }): string {
    return item.key;
  }

  onRoleChange(): void {
    this.syncPermissionViewState();
  }

  private syncPermissionViewState(): void {
    const isAdminRole = this.newStaff.role === 'admin' || this.newStaff.role === 'super_admin';
    this.isAdminRoleSelected = isAdminRole;
    const nextActions: Record<string, PermissionAction[]> = {};
    const nextChecked: Record<string, boolean> = {};
    let granted = 0;

    for (const m of this.moduleOptions) {
      if (!Array.isArray(this.newStaff.module_permissions[m.key])) {
        this.newStaff.module_permissions[m.key] = [];
      }
      const actions = isAdminRole ? this.fullActions : this.newStaff.module_permissions[m.key];
      nextActions[m.key] = actions;
      const isGranted = actions.length > 0;
      nextChecked[m.key] = isGranted;
      if (isGranted) granted++;
    }

    this.moduleActionsView = nextActions;
    this.moduleChecked = nextChecked;
    this.grantedModulesCount = granted;
  }

  getModuleActions(key: string): PermissionAction[] {
    return this.moduleActionsView[key] || this.newStaff.module_permissions[key] || [];
  }

  onModuleActionsChange(key: string, selected: PermissionAction[] | null): void {
    if (this.isAdminRoleSelected) {
      return;
    }
    const clean = Array.isArray(selected) ? [...selected] : [];
    if (clean.length > 0 && !clean.includes('read')) {
      clean.unshift('read');
    }
    const deduped = Array.from(new Set(clean));
    this.newStaff.module_permissions = {
      ...this.newStaff.module_permissions,
      [key]: deduped,
    };
    this.newStaff.permissions = Object.keys(this.newStaff.module_permissions).filter(
      (k) => (this.newStaff.module_permissions[k] || []).length > 0
    );
    this.syncPermissionViewState();
  }

  getGrantedModulesCount(): number {
    return this.grantedModulesCount;
  }

  hasModulePermission(key: string): boolean {
    return !!this.moduleChecked[key];
  }

  toggleModulePermission(key: string, checked: boolean): void {
    this.onModuleActionsChange(key, checked ? ['read'] : []);
  }

  onStaffNameChange(value: string | null | undefined): void {
    const raw = String(value ?? '');
    const capitalized = autoCapitalizeName(raw);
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
    const normalizedEmail = normalizeEmail(this.newStaff.email);
    this.newStaff.email = normalizedEmail;
    const stEmailErr = validateStrictEmail(normalizedEmail, false);
    if (stEmailErr) {
      this.formError = stEmailErr;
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
      email: normalizedEmail || null,
      role: this.newStaff.role,
      is_active: this.newStaff.is_active,
      permissions:
        this.newStaff.role === 'admin' || this.newStaff.role === 'super_admin'
          ? this.moduleOptions.map((m) => m.key)
          : Object.keys(this.newStaff.module_permissions).filter(
              (k) => (this.newStaff.module_permissions[k] || []).length > 0
            ),
      module_permissions:
        this.newStaff.role === 'admin' || this.newStaff.role === 'super_admin'
          ? Object.fromEntries(this.moduleOptions.map((m) => [m.key, ['read', 'add', 'edit', 'delete']]))
          : this.newStaff.module_permissions,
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
