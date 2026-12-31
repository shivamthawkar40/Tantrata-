import { Component, OnInit, OnDestroy, inject, ChangeDetectorRef, HostListener, ElementRef, NgZone } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, NavigationEnd, RouterOutlet, RouterLink, RouterLinkActive } from '@angular/router';
import { Subscription, filter } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { InputMaskModule } from 'primeng/inputmask';
import { BadgeModule } from 'primeng/badge';
import { PopoverModule } from 'primeng/popover';
import { DialogModule } from 'primeng/dialog';
import { TooltipModule } from 'primeng/tooltip';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ApiService } from '../../services/api.service';
import { AuthService, AuthUser } from '../../services/auth.service';
import { SearchService } from '../../services/search.service';
import { PageActionService } from '../../services/page-action.service';
import { ThemeService } from '../../services/theme.service';
import { DdmmyyyyTimePipe } from '../../shared/date-format';
import {
  capitalizeFirst,
  extractIndianPhoneDigits,
  formatPhoneForMask,
  normalizeEmail,
  validateStrictEmail,
} from '../../shared/validation';
import { CapitalizeFirstDirective } from '../../shared/capitalize-first.directive';

interface NavEntry {
  module: string;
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
    RouterLink,
    RouterLinkActive,
    ButtonModule,
    InputTextModule,
    InputMaskModule,
    BadgeModule,
    PopoverModule,
    DialogModule,
    TooltipModule,
    DdmmyyyyTimePipe,
    CapitalizeFirstDirective,
  ],
  templateUrl: './shell.component.html',
  styleUrl: './shell.component.scss',
})
export class ShellComponent implements OnInit, OnDestroy {
  private api = inject(ApiService);
  private auth = inject(AuthService);
  private searchService = inject(SearchService);
  private pageActionService = inject(PageActionService);
  themeService = inject(ThemeService);
  private router = inject(Router);
  private cdr = inject(ChangeDetectorRef);
  private messageService = inject(MessageService);
  private confirmationService = inject(ConfirmationService);
  private elRef = inject(ElementRef);
  private ngZone = inject(NgZone);
  private subs = new Subscription();
  private resizeListener?: () => void;
  private resizeTimer: ReturnType<typeof setTimeout> | null = null;
  private lastSearchIndexFetch = 0;
  private isRefreshingSearch = false;

  sidebarCollapsed = false;
  mobileExpanded = false;
  mobileMoreOpen = false;
  mobileSearchOpen = false;
  isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
  showRailTooltips = false;
  searchQuery = '';
  searchFocused = false;
  allClientsCache: any[] = [];
  allProjectsCache: any[] = [];
  matchingClients: any[] = [];
  matchingProjects: any[] = [];

  unreadCount = 0;
  recentNotifications: any[] = [];
  canViewNotifications = false;
  confirmDeleteNotifId: number | null = null;
  pressingNotifId: number | null = null;
  isDeletingNotif = false;
  private longPressTimer: ReturnType<typeof setTimeout> | null = null;
  private longPressTriggered = false;
  private pressStartX = 0;
  private pressStartY = 0;
  private readonly longPressDurationMs = 600;
  private knownUnreadIds = new Set<number>();
  private previousUnreadCount = 0;
  private hasLoadedNotificationsOnce = false;
  private pollTimer?: ReturnType<typeof setInterval>;
  private audioCtx: AudioContext | null = null;
  currentUser: AuthUser | null = null;
  userInitials = 'AD';
  activeRoute = '/dashboard';
  activeEntry: NavEntry;
  showShellAddService = false;
  visibleNavEntries: NavEntry[] = [];
  visibleMobileBottomTabs: Array<{ module: string; label: string; icon: string; route: string }> = [];
  visibleMobileMoreEntries: Array<{ module: string; label: string; icon: string; route: string }> = [];

  // Admin Profile Modal
  showProfileModal = false;
  isSavingProfile = false;
  profileError = '';
  profileNameError = '';
  profileSuccess = '';
  profileWarning = '';
  profileForm = {
    name: '',
    email: '',
    phone: '',
    email_notifications_enabled: true,
  };

  readonly navEntries: NavEntry[] = [
    { module: 'dashboard', label: 'Dashboard', icon: 'pi pi-home', route: '/dashboard', subtitle: 'Overview of quoted revenue, renewals, and pending payments.' },
    { module: 'clients', label: 'Clients', icon: 'pi pi-users', route: '/clients', subtitle: 'Manage client records, projects, billing schedules, and payment history.' },
    { module: 'services', label: 'Services', icon: 'pi pi-briefcase', route: '/services', subtitle: 'Configure service catalog categories and billing cycles.' },
    { module: 'projects', label: 'Projects', icon: 'pi pi-folder', route: '/projects', subtitle: 'Track client projects, assigned staff, and payment progress.' },
    { module: 'staff', label: 'Staff', icon: 'pi pi-id-card', route: '/staff', subtitle: 'Manage team members, roles, and project assignees.' },
    { module: 'billings', label: 'Billing & Renewals', icon: 'pi pi-receipt', route: '/billings', subtitle: 'Monitor client balances, invoices, and upcoming renewals.' },
    { module: 'notifications', label: 'Notifications & Reminders', icon: 'pi pi-bell', route: '/notifications', subtitle: 'Schedule reminders, alerts, and review sent email history.' },
    { module: 'leads', label: 'Lead Generation', icon: 'pi pi-user-plus', route: '/leads', subtitle: 'Track prospective leads, follow-ups, and convert into clients.' },
    { module: 'activity-log', label: 'Activity Log', icon: 'pi pi-history', route: '/activity-log', subtitle: 'Audit trail of CRM, billing, auth, and alert events.' },
  ];

  readonly mobileBottomTabs = [
    { module: 'dashboard', label: 'Dashboard', icon: 'pi pi-home', route: '/dashboard' },
    { module: 'clients', label: 'Clients', icon: 'pi pi-users', route: '/clients' },
    { module: 'projects', label: 'Projects', icon: 'pi pi-folder', route: '/projects' },
    { module: 'billings', label: 'Billing', icon: 'pi pi-receipt', route: '/billings' },
  ];

  readonly mobileMoreEntries = [
    { module: 'services', label: 'Services', icon: 'pi pi-briefcase', route: '/services' },
    { module: 'staff', label: 'Staff', icon: 'pi pi-id-card', route: '/staff' },
    { module: 'notifications', label: 'Notifications & Reminders', icon: 'pi pi-bell', route: '/notifications' },
    { module: 'leads', label: 'Lead Generation', icon: 'pi pi-user-plus', route: '/leads' },
    { module: 'activity-log', label: 'Activity Log', icon: 'pi pi-history', route: '/activity-log' },
  ];

  constructor() {
    this.activeEntry = this.navEntries[0];
    this.updateVisibleMenus();
    this.updateRailTooltips();
  }

  private updateVisibleMenus(): void {
    this.visibleNavEntries = this.navEntries.filter((e) => this.auth.canAccess(e.module));
    this.visibleMobileBottomTabs = this.mobileBottomTabs.filter((e) => this.auth.canAccess(e.module));
    this.visibleMobileMoreEntries = this.mobileMoreEntries.filter((e) => this.auth.canAccess(e.module));
    this.updateShellAddServiceState();
    const allowed = this.auth.canAccess('notifications');
    this.canViewNotifications = allowed;
    if (!allowed) {
      this.stopNotificationPolling();
      this.unreadCount = 0;
      this.previousUnreadCount = 0;
      this.recentNotifications = [];
      this.knownUnreadIds.clear();
      this.hasLoadedNotificationsOnce = false;
    }
  }

  private startNotificationPolling(): void {
    if (!this.canViewNotifications || this.pollTimer) {
      return;
    }
    this.loadNotifications();
    this.pollTimer = setInterval(() => {
      if (this.canViewNotifications) {
        this.loadNotifications();
      } else {
        this.stopNotificationPolling();
      }
    }, 30000);
  }

  private stopNotificationPolling(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = undefined;
    }
  }

  private bindResizeOutsideZone(): void {
    if (typeof window === 'undefined') return;
    this.ngZone.runOutsideAngular(() => {
      const handler = () => {
        if (this.resizeTimer) return;
        this.resizeTimer = setTimeout(() => {
          this.resizeTimer = null;
          const nextMobile = window.innerWidth < 768;
          if (nextMobile !== this.isMobile) {
            this.ngZone.run(() => {
              this.isMobile = nextMobile;
              if (!nextMobile) {
                this.setMobileDrawer(false);
                this.mobileMoreOpen = false;
                this.mobileSearchOpen = false;
              }
              this.updateRailTooltips();
              this.cdr.markForCheck();
            });
          }
        }, 150);
      };
      window.addEventListener('resize', handler, { passive: true });
      this.resizeListener = () => window.removeEventListener('resize', handler);
    });
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    this.unlockAudio();
    if (!this.searchFocused) return;
    const searchBox = this.elRef.nativeElement.querySelector('.global-search-wrap');
    if (searchBox && !searchBox.contains(event.target as Node)) {
      this.searchFocused = false;
      this.cdr.markForCheck();
    }
  }

  private unlockAudio(): void {
    if (typeof window === 'undefined') return;
    try {
      const AudioCtor = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtor) return;
      if (!this.audioCtx) {
        this.audioCtx = new AudioCtor();
      }
      if (this.audioCtx.state === 'suspended') {
        this.audioCtx.resume().catch(() => {});
      }
    } catch {
      // Ignore audio errors on restricted devices
    }
  }

  private playNotificationChime(): void {
    try {
      if (!this.audioCtx || this.audioCtx.state !== 'running') {
        return;
      }
      const now = this.audioCtx.currentTime;
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, now);
      osc.frequency.exponentialRampToValueAtTime(1174.66, now + 0.12);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.14, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      osc.connect(gain);
      gain.connect(this.audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.38);
    } catch {
      // Gracefully ignore browser autoplay blocks
    }
  }

  private updateActiveEntry(): void {
    this.activeEntry =
      this.navEntries.find((n) => this.activeRoute.startsWith(n.route)) ||
      this.navEntries[0];
    this.updateShellAddServiceState();
  }

  private updateShellAddServiceState(): void {
    this.showShellAddService =
      this.activeEntry?.route === '/services' && this.auth.canAdd('services');
  }

  triggerAddService(): void {
    this.pageActionService.triggerAddService();
  }

  private updateRailTooltips(): void {
    this.showRailTooltips = !this.mobileExpanded && (this.sidebarCollapsed || this.isMobile);
  }

  private updateUserInitials(): void {
    const name = (this.currentUser?.name || 'Admin').trim();
    const parts = name.split(/\s+/);
    if (parts.length >= 2) {
      this.userInitials = (parts[0][0] + parts[1][0]).toUpperCase();
    } else {
      this.userInitials = name.slice(0, 2).toUpperCase();
    }
  }

  private updateSearchMatches(): void {
    const q = this.searchQuery.trim().toLowerCase();
    if (!q) {
      this.matchingClients = [];
      this.matchingProjects = [];
      return;
    }
    this.matchingClients = this.allClientsCache
      .filter((c) =>
        [c.name, c.company_name, c.phone, c.email].some((v) =>
          (v || '').toString().toLowerCase().includes(q)
        )
      )
      .slice(0, 6);
    this.matchingProjects = this.allProjectsCache
      .filter((p) =>
        [p.project_name, p.client?.name, p.service?.name].some((v) =>
          (v || '').toString().toLowerCase().includes(q)
        )
      )
      .slice(0, 5);
  }

  get badgeCount(): number {
    return this.unreadCount;
  }

  get showSearchDropdown(): boolean {
    return this.searchFocused && this.searchQuery.trim().length > 0;
  }

  trackByRoute(_index: number, item: { route: string }): string {
    return item.route;
  }

  trackById(_index: number, item: any): any {
    return item?.id ?? _index;
  }

  ngOnInit(): void {
    this.activeRoute = this.router.url || '/dashboard';
    this.updateActiveEntry();
    this.updateRailTooltips();
    this.bindResizeOutsideZone();

    this.subs.add(
      this.router.events
        .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
        .subscribe((e) => {
          this.activeRoute = e.urlAfterRedirects || e.url;
          this.setMobileDrawer(false);
          this.mobileMoreOpen = false;
          this.updateActiveEntry();
          this.updateRailTooltips();
          this.cdr.markForCheck();
        })
    );

    this.subs.add(
      this.auth.currentUser$.subscribe((u) => {
        const prevId = this.currentUser?.id ?? null;
        const nextId = u?.id ?? null;
        this.currentUser = u;
        if (prevId !== nextId) {
          this.allClientsCache = [];
          this.allProjectsCache = [];
          this.matchingClients = [];
          this.matchingProjects = [];
          this.lastSearchIndexFetch = 0;
        }
        this.updateUserInitials();
        this.updateVisibleMenus();
        if (this.canViewNotifications) {
          this.startNotificationPolling();
        }
        this.cdr.markForCheck();
      })
    );

    if (!this.auth.currentUser) {
      this.auth.refreshMe().subscribe();
    }
    if (this.canViewNotifications) {
      this.startNotificationPolling();
    }
    this.refreshSearchIndex(true);
    this.subs.add(
      this.api.notificationsChanged$.subscribe(() => {
        if (this.canViewNotifications) {
          this.loadNotifications();
        }
      })
    );
  }

  ngOnDestroy(): void {
    this.setMobileDrawer(false);
    this.cancelNotifPress();
    this.subs.unsubscribe();
    this.stopNotificationPolling();
    if (this.resizeTimer) clearTimeout(this.resizeTimer);
    this.resizeListener?.();
  }

  refreshSearchIndex(force = false): void {
    const canClients = this.auth.canAccess('clients');
    const canProjects = this.auth.canAccess('projects');
    if (!canClients && !canProjects) {
      return;
    }
    const now = Date.now();
    if (!force && (this.isRefreshingSearch || (this.lastSearchIndexFetch > 0 && now - this.lastSearchIndexFetch < 60000))) {
      return;
    }
    this.isRefreshingSearch = true;
    this.lastSearchIndexFetch = now;
    if (canClients) {
      this.api.getClients().subscribe({
        next: (res) => {
          this.allClientsCache = Array.isArray(res) ? res : [];
          this.updateSearchMatches();
          this.isRefreshingSearch = false;
          this.cdr.markForCheck();
        },
        error: () => {
          this.isRefreshingSearch = false;
        },
      });
    } else {
      this.isRefreshingSearch = false;
    }
    if (canProjects) {
      this.api.getProjects().subscribe({
        next: (res: any) => {
          this.allProjectsCache = Array.isArray(res) ? res : (res?.data || []);
          this.updateSearchMatches();
          this.cdr.markForCheck();
        },
        error: () => {},
      });
    }
  }

  setMobileDrawer(open: boolean): void {
    this.mobileExpanded = open;
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('drawer-open', open);
      document.body.classList.toggle('drawer-open', open);
    }
    this.updateRailTooltips();
  }

  toggleSidebar(): void {
    if (this.isMobile) {
      this.setMobileDrawer(!this.mobileExpanded);
    } else {
      this.sidebarCollapsed = !this.sidebarCollapsed;
      this.updateRailTooltips();
    }
  }

  private cleanRoutePath(url: string): string {
    return (url || '/dashboard').split('?')[0].split('#')[0] || '/dashboard';
  }

  isRouteActive(route: string): boolean {
    const clean = this.cleanRoutePath(this.activeRoute);
    return clean === route || (route === '/dashboard' && clean === '/');
  }

  isMoreRouteActive(): boolean {
    const clean = this.cleanRoutePath(this.activeRoute);
    return this.visibleMobileMoreEntries.some((m) => clean === m.route);
  }

  onBottomNavTap(route: string): void {
    this.activeRoute = route;
    this.setMobileDrawer(false);
    this.mobileMoreOpen = false;
    this.mobileSearchOpen = false;
    this.updateActiveEntry();
  }

  toggleMobileMore(): void {
    this.mobileMoreOpen = !this.mobileMoreOpen;
    if (this.mobileMoreOpen) {
      this.mobileSearchOpen = false;
    }
  }

  closeMobileMore(): void {
    this.mobileMoreOpen = false;
  }

  toggleMobileSearch(): void {
    this.mobileSearchOpen = !this.mobileSearchOpen;
    if (this.mobileSearchOpen) {
      this.mobileMoreOpen = false;
      this.refreshSearchIndex(false);
      setTimeout(() => {
        const input = this.elRef.nativeElement.querySelector('.top-search') as HTMLInputElement | null;
        input?.focus();
      }, 60);
    } else {
      this.searchFocused = false;
    }
  }

  navigate(route: string): void {
    this.activeRoute = route;
    this.setMobileDrawer(false);
    this.mobileMoreOpen = false;
    this.mobileSearchOpen = false;
    this.updateActiveEntry();
    this.updateRailTooltips();
    this.router.navigate([route]);
  }

  onSearchFocus(): void {
    this.searchFocused = true;
    this.refreshSearchIndex(false);
  }

  onSearchChange(val: string): void {
    this.searchQuery = val;
    this.searchFocused = true;
    this.updateSearchMatches();
    this.searchService.setQuery(val);
  }

  clearSearch(): void {
    this.searchQuery = '';
    this.searchFocused = false;
    this.matchingClients = [];
    this.matchingProjects = [];
    this.searchService.clear();
  }

  onGlobalSearchEnter(): void {
    const q = this.searchQuery.trim();
    if (!q) return;
    this.searchFocused = false;
    this.searchService.setQuery(q);
    if (this.activeRoute.startsWith('/dashboard') || this.activeRoute.startsWith('/notifications')) {
      this.router.navigate(['/clients']);
    }
  }

  selectSearchClient(c: any): void {
    this.searchFocused = false;
    this.searchQuery = c.name;
    this.searchService.setQuery(c.name);
    this.router.navigate(['/clients'], { queryParams: { clientId: c.id } });
  }

  selectSearchProject(p: any): void {
    this.searchFocused = false;
    this.searchQuery = p.project_name || '';
    this.searchService.setQuery(p.project_name || '');
    this.router.navigate(['/projects']);
  }

  loadNotifications(): void {
    if (!this.canViewNotifications || !this.auth.isAuthenticated) {
      this.stopNotificationPolling();
      this.unreadCount = 0;
      return;
    }
    this.api.getNotifications(10).subscribe({
      next: (res) => {
        const unread = Number(res?.unread_count || 0);
        const list = res?.notifications || [];
        const currentUnreadItems = list.filter((n: any) => !n.read_at);
        const currentIds = new Set<number>(currentUnreadItems.map((n: any) => Number(n.id)));
        const nextUnreadCount = unread > 0 ? unread : currentUnreadItems.length;

        if (this.hasLoadedNotificationsOnce) {
          let hasNew = nextUnreadCount > this.previousUnreadCount;
          if (!hasNew) {
            for (const id of currentIds) {
              if (!this.knownUnreadIds.has(id)) {
                hasNew = true;
                break;
              }
            }
          }
          if (hasNew) {
            this.playNotificationChime();
          }
        } else {
          this.hasLoadedNotificationsOnce = true;
        }

        this.knownUnreadIds = currentIds;
        this.previousUnreadCount = nextUnreadCount;
        this.unreadCount = nextUnreadCount;
        this.recentNotifications = list;
        this.cdr.markForCheck();
      },
      error: (err) => {
        if (err?.status === 403 || err?.status === 401) {
          this.stopNotificationPolling();
          this.unreadCount = 0;
          this.recentNotifications = [];
          this.cdr.markForCheck();
        }
      },
    });
  }

  onNotifPressStart(n: any, event: MouseEvent | TouchEvent): void {
    if (!n?.id) return;
    if ('button' in event && event.button !== 0) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest?.('.notif-del-confirm')) return;

    this.cancelNotifPress();
    this.longPressTriggered = false;
    this.pressingNotifId = Number(n.id);

    if ('touches' in event && event.touches.length > 0) {
      this.pressStartX = event.touches[0].clientX;
      this.pressStartY = event.touches[0].clientY;
    } else if ('clientX' in event) {
      this.pressStartX = event.clientX;
      this.pressStartY = event.clientY;
    }

    const targetId = Number(n.id);
    this.longPressTimer = setTimeout(() => {
      this.longPressTimer = null;
      this.longPressTriggered = true;
      this.pressingNotifId = null;
      this.confirmDeleteNotifId = targetId;
      try {
        (navigator as any)?.vibrate?.(25);
      } catch {
        // Ignore unsupported vibration
      }
      this.cdr.markForCheck();
    }, this.longPressDurationMs);
  }

  onNotifTouchMove(event: TouchEvent): void {
    if (!this.longPressTimer || !event.touches.length) return;
    const dx = Math.abs(event.touches[0].clientX - this.pressStartX);
    const dy = Math.abs(event.touches[0].clientY - this.pressStartY);
    if (dx > 10 || dy > 10) {
      this.cancelNotifPress();
    }
  }

  onNotifPressEnd(): void {
    this.cancelNotifPress();
  }

  private cancelNotifPress(): void {
    if (this.longPressTimer) {
      clearTimeout(this.longPressTimer);
      this.longPressTimer = null;
    }
    if (this.pressingNotifId !== null) {
      this.pressingNotifId = null;
      this.cdr.markForCheck();
    }
  }

  onNotifClick(n: any, popover: any, event?: Event): void {
    if (this.longPressTriggered) {
      this.longPressTriggered = false;
      event?.preventDefault();
      event?.stopPropagation();
      return;
    }
    if (this.confirmDeleteNotifId === Number(n?.id)) {
      event?.stopPropagation();
      return;
    }
    this.confirmDeleteNotifId = null;
    this.openNotificationTarget(n, popover);
  }

  cancelDeleteNotification(): void {
    this.cancelNotifPress();
    this.longPressTriggered = false;
    this.confirmDeleteNotifId = null;
    this.cdr.markForCheck();
  }

  confirmDeleteNotification(n: any): void {
    if (!n?.id || this.isDeletingNotif) return;
    this.isDeletingNotif = true;
    const targetId = Number(n.id);
    const wasUnread = !n.read_at;
    this.api.deleteNotification(targetId).subscribe({
      next: (res: any) => {
        this.recentNotifications = this.recentNotifications.filter((item) => Number(item.id) !== targetId);
        if (typeof res?.unread_count === 'number') {
          this.unreadCount = res.unread_count;
          this.previousUnreadCount = res.unread_count;
        } else if (wasUnread) {
          this.unreadCount = Math.max(0, this.unreadCount - 1);
          this.previousUnreadCount = this.unreadCount;
        }
        this.knownUnreadIds.delete(targetId);
        this.confirmDeleteNotifId = null;
        this.isDeletingNotif = false;
        this.messageService.add({
          severity: 'info',
          summary: 'Deleted',
          detail: 'Notification removed.',
          life: 2500,
        });
        this.cdr.markForCheck();
      },
      error: (err: any) => {
        this.isDeletingNotif = false;
        this.messageService.add({
          severity: 'error',
          summary: 'Delete Failed',
          detail: err?.error?.message || 'Could not delete notification.',
        });
        this.cdr.markForCheck();
      },
    });
  }

  markNotifRead(id: number): void {
    this.api.markNotificationRead(id).subscribe({
      next: () => this.loadNotifications(),
    });
  }

  openNotificationTarget(n: any, popover: any): void {
    popover?.hide?.();
    if (n?.id && !n.read_at) {
      this.api.markNotificationRead(n.id).subscribe({
        next: () => this.loadNotifications(),
      });
    }

    const clientId = n?.client_id ?? n?.client?.id ?? n?.reminder?.client_id ?? n?.reminder?.client?.id;
    const relType = String(n?.reminder?.related_type || '');
    const relId = n?.reminder?.related_id ?? null;

    if (clientId) {
      const queryParams: any = { clientId };
      if (relType.includes('Project') && relId) {
        queryParams.tab = 'projects';
        queryParams.projectId = relId;
      } else if (relType.includes('Billing')) {
        queryParams.tab = 'billing';
        if (n?.reminder?.related?.project_id) {
          queryParams.projectId = n.reminder.related.project_id;
        }
      } else {
        queryParams.tab = 'projects';
      }
      this.router.navigate(['/clients'], { queryParams });
      return;
    }

    if (relType.includes('Project')) {
      this.router.navigate(['/projects']);
      return;
    }

    this.router.navigate(['/notifications']);
  }

  openProfileModal(): void {
    this.profileError = '';
    this.profileNameError = '';
    this.profileSuccess = '';
    this.profileWarning = '';
    const u = this.currentUser;
    this.profileForm = {
      name: u?.name || '',
      email: u?.email || '',
      phone: formatPhoneForMask(u?.phone),
      email_notifications_enabled: u?.email_notifications_enabled ?? true,
    };
    this.showProfileModal = true;
  }

  saveProfile(): void {
    this.profileError = '';
    this.profileNameError = '';
    this.profileSuccess = '';
    this.profileWarning = '';
    const name = capitalizeFirst(this.profileForm.name.trim());
    this.profileForm.name = name;
    const email = normalizeEmail(this.profileForm.email);
    this.profileForm.email = email;
    const digits = extractIndianPhoneDigits(this.profileForm.phone);

    if (!name) {
      this.profileNameError = 'Admin name is required.';
      this.profileError = 'Admin name is required.';
      return;
    }
    const profileEmailErr = validateStrictEmail(email, true);
    if (profileEmailErr) {
      this.profileError = profileEmailErr;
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
        next: () => {
          this.isSavingProfile = false;
          this.showProfileModal = false;
          this.messageService.add({ severity: 'success', summary: 'Updated', detail: 'Admin profile saved.' });
          this.cdr.markForCheck();
        },
        error: (err) => {
          this.isSavingProfile = false;
          this.profileError = err?.error?.message || 'Could not update profile.';
          this.cdr.markForCheck();
        },
      });
  }

  get isDarkTheme(): boolean {
    return this.themeService.isDark;
  }

  toggleTheme(): void {
    this.themeService.toggle();
    this.cdr.markForCheck();
  }

  logout(): void {
    this.confirmationService.confirm({
      header: 'Confirm Logout',
      message: 'Are you sure you want to log out?',
      icon: 'pi pi-sign-out',
      acceptLabel: 'Yes, Logout',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'p-button-danger',
      rejectButtonStyleClass: 'p-button-outlined p-button-secondary',
      defaultFocus: 'none',
      accept: () => {
        this.auth.logout();
      },
    });
  }
}
