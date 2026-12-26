import { Component, OnInit, inject, ChangeDetectorRef, HostListener, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, NavigationEnd, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { MenuModule } from 'primeng/menu';
import { BadgeModule } from 'primeng/badge';
import { PopoverModule } from 'primeng/popover';
import { DialogModule } from 'primeng/dialog';
import { MenuItem, MessageService } from 'primeng/api';
import { ApiService } from '../../services/api.service';
import { AuthService, AuthUser } from '../../services/auth.service';
import { SearchService } from '../../services/search.service';
import { DdmmyyyyTimePipe } from '../../shared/date-format';

interface NavEntry {
  label: string;
  icon: string;
  route: string;
  subtitle: string;
}

@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterOutlet,
    ButtonModule,
    InputTextModule,
    MenuModule,
    BadgeModule,
    PopoverModule,
    DialogModule,
    DdmmyyyyTimePipe,
  ],
  templateUrl: './shell.component.html',
  styleUrl: './shell.component.scss',
})
export class ShellComponent implements OnInit {
  private api = inject(ApiService);
  private auth = inject(AuthService);
  private searchService = inject(SearchService);
  private router = inject(Router);
  private cdr = inject(ChangeDetectorRef);
  private messageService = inject(MessageService);
  private elRef = inject(ElementRef);

  sidebarCollapsed = false;
  mobileDrawerOpen = false;
  searchQuery = '';
  searchFocused = false;
  allClientsCache: any[] = [];
  allProjectsCache: any[] = [];

  unreadCount = 0;
  recentNotifications: any[] = [];
  currentUser: AuthUser | null = null;
  activeRoute = '/dashboard';

  // Admin Profile & Multi-Channel Settings Modal
  showProfileModal = false;
  isSavingProfile = false;
  isTestingAlerts = false;
  profileError = '';
  profileSuccess = '';
  profileWarning = '';
  profileForm = {
    name: '',
    email: '',
    phone: '',
    email_notifications_enabled: true,
  };

  readonly navEntries: NavEntry[] = [
    { label: 'Dashboard', icon: 'pi pi-home', route: '/dashboard', subtitle: 'Overview of quoted revenue, renewals, and pending payments.' },
    { label: 'Clients', icon: 'pi pi-users', route: '/clients', subtitle: 'Manage client records, projects, billing schedules, and payment history.' },
    { label: 'Services', icon: 'pi pi-briefcase', route: '/services', subtitle: 'Configure service catalog categories and billing cycles.' },
    { label: 'Projects', icon: 'pi pi-folder', route: '/projects', subtitle: 'Track client projects, assigned staff, and payment progress.' },
    { label: 'Staff', icon: 'pi pi-id-card', route: '/staff', subtitle: 'Manage team members, roles, and project assignees.' },
    { label: 'Billing & Renewals', icon: 'pi pi-receipt', route: '/billings', subtitle: 'Monitor client balances, invoices, and upcoming renewals.' },
    { label: 'Notifications & Reminders', icon: 'pi pi-bell', route: '/notifications', subtitle: 'Web App and Email admin payment & renewal alerts.' },
    { label: 'Activity Log', icon: 'pi pi-history', route: '/activity-log', subtitle: 'Complete audit trail of CRM, billing, auth, and alert events.' },
  ];

  sidebarItems: MenuItem[] = [];

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const searchBox = this.elRef.nativeElement.querySelector('.global-search-wrap');
    if (searchBox && !searchBox.contains(event.target as Node)) {
      this.searchFocused = false;
    }
  }

  get activeEntry(): NavEntry {
    return (
      this.navEntries.find((n) => this.activeRoute.startsWith(n.route)) ||
      this.navEntries[0]
    );
  }

  get userInitials(): string {
    const name = (this.currentUser?.name || 'Admin').trim();
    const parts = name.split(/\s+/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  }

  get matchingClients(): any[] {
    const q = this.searchQuery.trim().toLowerCase();
    if (!q) return [];
    return this.allClientsCache
      .filter((c) =>
        [c.name, c.company_name, c.phone, c.email].some((v) =>
          (v || '').toString().toLowerCase().includes(q)
        )
      )
      .slice(0, 6);
  }

  get matchingProjects(): any[] {
    const q = this.searchQuery.trim().toLowerCase();
    if (!q) return [];
    return this.allProjectsCache
      .filter((p) =>
        [p.project_name, p.client?.name, p.service?.name].some((v) =>
          (v || '').toString().toLowerCase().includes(q)
        )
      )
      .slice(0, 5);
  }

  get showSearchDropdown(): boolean {
    return this.searchFocused && this.searchQuery.trim().length > 0;
  }

  ngOnInit(): void {
    this.activeRoute = this.router.url || '/dashboard';
    this.buildSidebarMenu();

    this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe((e) => {
        this.activeRoute = e.urlAfterRedirects || e.url;
        this.mobileDrawerOpen = false;
        this.buildSidebarMenu();
        this.cdr.markForCheck();
      });

    this.auth.currentUser$.subscribe((u) => {
      this.currentUser = u;
      this.cdr.markForCheck();
    });

    this.auth.refreshMe().subscribe();
    this.loadNotifications();
    this.refreshSearchIndex();
  }

  refreshSearchIndex(): void {
    this.api.getClients().subscribe({
      next: (res) => {
        this.allClientsCache = Array.isArray(res) ? res : [];
        this.cdr.markForCheck();
      },
      error: () => {},
    });
    this.api.getProjects().subscribe({
      next: (res: any) => {
        this.allProjectsCache = Array.isArray(res) ? res : (res?.data || []);
        this.cdr.markForCheck();
      },
      error: () => {},
    });
  }

  toggleSidebar(): void {
    this.sidebarCollapsed = !this.sidebarCollapsed;
  }

  buildSidebarMenu(): void {
    this.sidebarItems = this.navEntries.map((entry) => ({
      label: entry.label,
      icon: entry.icon,
      title: entry.label,
      styleClass: this.activeRoute.startsWith(entry.route) ? 'active-nav' : '',
      command: () => {
        this.mobileDrawerOpen = false;
        this.router.navigate([entry.route]);
      },
    }));
  }

  navigate(route: string): void {
    this.mobileDrawerOpen = false;
    this.router.navigate([route]);
  }

  onSearchFocus(): void {
    this.searchFocused = true;
    this.refreshSearchIndex();
  }

  onSearchChange(val: string): void {
    this.searchQuery = val;
    this.searchFocused = true;
    this.searchService.setQuery(val);
  }

  clearSearch(): void {
    this.searchQuery = '';
    this.searchFocused = false;
    this.searchService.clear();
  }

  onGlobalSearchEnter(): void {
    const q = this.searchQuery.trim();
    if (!q) return;
    this.searchFocused = false;
    this.searchService.setQuery(q);
    if (this.activeRoute.startsWith('/dashboard') || this.activeRoute.startsWith('/notifications')) {
      this.router.navigate(['/clients'], { queryParams: { q } });
    }
  }

  selectSearchClient(c: any): void {
    this.searchFocused = false;
    this.searchQuery = c.name;
    this.searchService.setQuery(c.name);
    this.router.navigate(['/clients'], { queryParams: { q: c.name, clientId: c.id } });
  }

  selectSearchProject(p: any): void {
    this.searchFocused = false;
    this.searchQuery = p.project_name || '';
    this.searchService.setQuery(p.project_name || '');
    this.router.navigate(['/projects'], { queryParams: { q: p.project_name || '' } });
  }

  loadNotifications(): void {
    this.api.getNotifications(8).subscribe({
      next: (res) => {
        this.unreadCount = res?.unread_count || 0;
        this.recentNotifications = res?.notifications || [];
        this.cdr.markForCheck();
      },
      error: () => {},
    });
  }

  markNotifRead(id: number): void {
    this.api.markNotificationRead(id).subscribe({
      next: () => this.loadNotifications(),
    });
  }

  openProfileModal(): void {
    this.profileError = '';
    this.profileSuccess = '';
    this.profileWarning = '';
    const u = this.currentUser;
    this.profileForm = {
      name: u?.name || '',
      email: u?.email || '',
      phone: (u?.phone || '').replace(/^\+91\s*/, ''),
      email_notifications_enabled: u?.email_notifications_enabled ?? true,
    };
    this.showProfileModal = true;
  }

  saveProfile(): void {
    this.profileError = '';
    this.profileSuccess = '';
    this.profileWarning = '';
    const name = this.profileForm.name.trim();
    const email = this.profileForm.email.trim();
    const digits = this.profileForm.phone.replace(/\D/g, '').slice(0, 10);

    if (!name) {
      this.profileError = 'Admin name is required.';
      return;
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      this.profileError = 'Please enter a valid email address.';
      return;
    }
    if (digits && !/^[6-9]\d{9}$/.test(digits)) {
      this.profileError = 'Enter a valid 10-digit Indian mobile number starting with 6-9.';
      return;
    }

    this.isSavingProfile = true;
    this.auth
      .updateProfile({
        name,
        email,
        phone: digits ? `+91${digits}` : null,
        email_notifications_enabled: this.profileForm.email_notifications_enabled,
      })
      .subscribe({
        next: (res) => {
          this.isSavingProfile = false;
          this.profileSuccess = res.message || 'Profile saved successfully.';
          this.messageService.add({ severity: 'success', summary: 'Updated', detail: 'Admin profile & notification channels saved.' });
          this.cdr.markForCheck();
        },
        error: (err) => {
          this.isSavingProfile = false;
          this.profileError = err?.error?.message || 'Could not update profile.';
          this.cdr.markForCheck();
        },
      });
  }

  sendTestAlert(): void {
    this.isTestingAlerts = true;
    this.profileError = '';
    this.profileSuccess = '';
    this.profileWarning = '';
    this.auth.testNotifications().subscribe({
      next: (res: any) => {
        this.isTestingAlerts = false;
        const warnings: string[] = res?.warnings || [];
        if (warnings.length) {
          this.profileWarning = warnings.join(' • ');
          this.profileSuccess = 'Web App alert delivered. See configuration note below for Email.';
          this.messageService.add({ severity: 'warn', summary: 'Partial Delivery', detail: warnings[0], life: 6000 });
        } else {
          this.profileSuccess = res?.message || 'Test alert delivered via Web App and Email!';
          this.messageService.add({ severity: 'success', summary: 'Test Sent', detail: 'Delivered via Web App and Email.' });
        }
        this.loadNotifications();
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.isTestingAlerts = false;
        this.profileError = err?.error?.message || 'Failed to send test alert.';
        this.cdr.markForCheck();
      },
    });
  }

  logout(): void {
    this.auth.logout();
  }
}
