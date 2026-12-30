import { Component, OnInit, OnDestroy, inject, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { MessageService } from 'primeng/api';
import { ApiService } from '../../services/api.service';
import { AuthService } from '../../services/auth.service';
import { DdmmyyyyPipe } from '../../shared/date-format';
import { InrPipe } from '../../shared/currency-format';

interface OrbitItem {
  id: string;
  label: string;
  shortDays: string;
  projectName: string;
  clientName: string;
  serviceName: string;
  dueDate: string;
  days: number;
  amount: number;
  projectId: number | null;
  clientId: number | null;
  orbitPathId: string;
  durationSec: number;
  beginSec: number;
  color: string;
  pillLeft: number;
  pillTop: number;
}

interface ConstellationRow {
  id: number;
  name: string;
  initials: string;
  primaryProject: string | null;
  projectsCount: number;
  dueAmount: number;
  nodeColor: string;
}

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, DdmmyyyyPipe, InrPipe],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss',
})
export class DashboardComponent implements OnInit, OnDestroy {
  private api = inject(ApiService);
  private router = inject(Router);
  private messageService = inject(MessageService);
  private cdr = inject(ChangeDetectorRef);
  auth = inject(AuthService);

  private animTimer: any = null;
  private highlightTimer: any = null;
  private countRafId: number | null = null;
  private loadSub?: Subscription;

  dashboard: any = null;
  isLoading = true;
  loadError = '';
  velocityAnimated = false;
  waveHover = false;

  hoveredOrbit: OrbitItem | null = null;
  highlightedRenewalId: string | null = null;

  // Raw real database figures
  totalQuoted = 0;
  totalCollected = 0;
  totalPending = 0;
  openBillsCount = 0;
  overdueCount = 0;
  totalClients = 0;
  activeServicesCount = 0;
  paidPct = 0;
  pendingPct = 0;
  openBillsBarPct = 0;

  // Animated count-up display values
  displayQuoted = 0;
  displayCollected = 0;
  displayPending = 0;
  displayOpenBills = 0;

  upcomingRenewals: any[] = [];
  totalRenewalsCount = 0;
  pendingInvoices: any[] = [];
  totalPendingInvoicesCount = 0;

  orbitItems: OrbitItem[] = [];
  constellationRows: ConstellationRow[] = [];
  remindingInvoiceId: string | null = null;

  readonly ringCircumference = 2 * Math.PI * 12;

  ngOnInit(): void {
    this.load();
  }

  ngOnDestroy(): void {
    this.loadSub?.unsubscribe();
    if (this.animTimer) clearTimeout(this.animTimer);
    if (this.highlightTimer) clearTimeout(this.highlightTimer);
    if (this.countRafId !== null) cancelAnimationFrame(this.countRafId);
  }

  load(force = false): void {
    this.loadSub?.unsubscribe();
    this.isLoading = true;
    this.loadError = '';
    this.loadSub = this.api.getDashboard(force).subscribe({
      next: (res: any) => {
        this.dashboard = res && typeof res === 'object' ? res : {};
        this.loadError = '';
        this.computeLiveState();
        this.isLoading = false;
        this.triggerAnimations();
        this.cdr.markForCheck();
      },
      error: (err: any) => {
        this.isLoading = false;
        if (!this.dashboard) {
          this.loadError = err?.error?.message || 'Could not reach the backend API. Please check your connection and try again.';
        }
        this.cdr.markForCheck();
      },
    });
  }

  trackById(_index: number, item: any): any {
    return item?.id ?? _index;
  }

  goToClients(
    clientId?: number | null,
    projectId?: number | null,
    tab: 'details' | 'projects' | 'billing' = 'billing'
  ): void {
    const queryParams: any = {};
    if (clientId) {
      queryParams.clientId = clientId;
      queryParams.tab = tab;
    }
    if (projectId) {
      queryParams.projectId = projectId;
    }
    this.router.navigate(['/clients'], { queryParams });
  }

  goToBillings(): void {
    this.router.navigate(['/billings']);
  }

  onOrbitClick(item: OrbitItem, event: Event): void {
    event.stopPropagation();
    const el = document.getElementById(`renewal-card-${item.id}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      this.highlightedRenewalId = item.id;
      if (this.highlightTimer) clearTimeout(this.highlightTimer);
      this.highlightTimer = setTimeout(() => {
        this.highlightedRenewalId = null;
        this.cdr.markForCheck();
      }, 2000);
      return;
    }
    this.goToClients(item.clientId, item.projectId, 'projects');
  }

  pauseOrbit(svg: Element | null | undefined): void {
    const el = svg as SVGSVGElement | null;
    if (typeof el?.pauseAnimations === 'function') {
      el.pauseAnimations();
    }
  }

  resumeOrbit(svg: Element | null | undefined): void {
    const el = svg as SVGSVGElement | null;
    if (typeof el?.unpauseAnimations === 'function') {
      el.unpauseAnimations();
    }
  }

  sendQuickRemind(inv: any, event: Event): void {
    event.stopPropagation();
    if (this.remindingInvoiceId) return;
    if (!inv?.client_id || !inv?.project_id) {
      this.goToClients(inv?.client_id, inv?.project_id, 'billing');
      return;
    }
    if (!inv?.client?.email) {
      this.messageService.add({
        severity: 'warn',
        summary: 'No Client Email',
        detail: `No email saved for ${inv.client?.name || 'this client'}. Opening client billing...`,
      });
      this.goToClients(inv.client_id, inv.project_id, 'billing');
      return;
    }
    this.remindingInvoiceId = inv.id;
    this.api
      .sendProjectEmail({
        client_id: Number(inv.client_id),
        project_id: Number(inv.project_id),
        due_amount: Number(inv.remaining_amount ?? inv.amount ?? 0),
        due_label: 'Payment Reminder',
      })
      .subscribe({
        next: (res: any) => {
          this.remindingInvoiceId = null;
          this.messageService.add({
            severity: 'success',
            summary: 'Reminder Sent',
            detail: res?.message || `Reminder sent to ${inv.client.email}.`,
          });
          this.cdr.markForCheck();
        },
        error: (err: any) => {
          this.remindingInvoiceId = null;
          this.messageService.add({
            severity: 'error',
            summary: 'Email Error',
            detail: err?.error?.message || 'Could not send reminder email.',
          });
          this.cdr.markForCheck();
        },
      });
  }

  getCountdownDays(item: any): number {
    if (typeof item?.days_until === 'number') return Math.max(0, item.days_until);
    if (!item?.renewal_date) return 0;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const rd = new Date(String(item.renewal_date).slice(0, 10) + 'T00:00:00');
    return Math.max(0, Math.round((rd.getTime() - today.getTime()) / 86400000));
  }

  getInvoiceStatusLabel(inv: any): string {
    const raw = (inv?.status || '').toLowerCase();
    if (inv?.is_overdue || raw === 'overdue' || raw === 'due') return 'Overdue';
    if (raw === 'partial') return 'Partial';
    if (inv?.due_date) {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const due = new Date(String(inv.due_date).slice(0, 10) + 'T00:00:00');
      const diff = Math.round((due.getTime() - today.getTime()) / 86400000);
      if (diff >= 0 && diff <= 30) return `Due in ${diff}d`;
    }
    return inv?.status || 'Pending';
  }

  getInvoiceUrgencyClass(inv: any): string {
    const lbl = this.getInvoiceStatusLabel(inv).toLowerCase();
    if (lbl === 'overdue') return 'urg-danger';
    if (lbl.startsWith('due in')) return 'urg-sky';
    if (lbl === 'partial') return 'urg-partial';
    return 'urg-teal';
  }

  private triggerAnimations(): void {
    const reduced =
      typeof window !== 'undefined' &&
      (window.innerWidth < 768 ||
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

    if (reduced) {
      this.velocityAnimated = true;
      this.displayQuoted = this.totalQuoted;
      this.displayCollected = this.totalCollected;
      this.displayPending = this.totalPending;
      this.displayOpenBills = this.openBillsCount;
      return;
    }

    this.velocityAnimated = false;
    if (this.animTimer) clearTimeout(this.animTimer);
    this.animTimer = setTimeout(() => {
      this.velocityAnimated = true;
      this.cdr.markForCheck();
    }, 80);

    if (this.countRafId !== null) cancelAnimationFrame(this.countRafId);
    const startTime = performance.now();
    const duration = 650;
    const step = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      this.displayQuoted = Math.round(this.totalQuoted * eased * 100) / 100;
      this.displayCollected = Math.round(this.totalCollected * eased * 100) / 100;
      this.displayPending = Math.round(this.totalPending * eased * 100) / 100;
      this.displayOpenBills = Math.round(this.openBillsCount * eased);
      this.cdr.markForCheck();
      if (t < 1) {
        this.countRafId = requestAnimationFrame(step);
      } else {
        this.displayQuoted = this.totalQuoted;
        this.displayCollected = this.totalCollected;
        this.displayPending = this.totalPending;
        this.displayOpenBills = this.openBillsCount;
        this.countRafId = null;
        this.cdr.markForCheck();
      }
    };
    this.countRafId = requestAnimationFrame(step);
  }

  private computeLiveState(): void {
    const d = this.dashboard || {};
    this.totalQuoted = Number(d.total_quoted || 0);
    this.totalCollected = Number(d.total_collected ?? d.total_paid ?? 0);
    this.totalPending = Number(
      d.total_payable ?? d.pending_amount ?? Math.max(0, this.totalQuoted - this.totalCollected)
    );
    this.openBillsCount = Number(d.pending_bills_count ?? d.open_bills_count ?? 0);
    this.overdueCount = Number(d.overdue_bills_count || 0);
    this.totalClients = Number(d.total_clients || 0);
    this.activeServicesCount = Number(d.active_services_count || 0);

    if (this.totalQuoted > 0) {
      this.paidPct = Math.min(100, Math.round((this.totalCollected / this.totalQuoted) * 100));
      this.pendingPct = Math.min(100 - this.paidPct, Math.round((this.totalPending / this.totalQuoted) * 100));
      this.openBillsBarPct = this.openBillsCount > 0 ? Math.max(0, 100 - this.paidPct - this.pendingPct) : 0;
    } else {
      this.paidPct = 0;
      this.pendingPct = 0;
      this.openBillsBarPct = 0;
    }

    const allRenewals = Array.isArray(d.upcoming_renewals) ? d.upcoming_renewals : [];
    const allInvoices = Array.isArray(d.pending_invoices) ? d.pending_invoices : [];

    this.totalRenewalsCount = allRenewals.length;
    this.totalPendingInvoicesCount = allInvoices.length;
    // Strictly show up to 3 recent items in each bottom card
    this.upcomingRenewals = allRenewals.slice(0, 3);
    this.pendingInvoices = allInvoices.slice(0, 3);

    // 3 tilted concentric elliptical SVG orbits with staggered 8s-16s linear speeds
    const orbitDefs = [
      { pathId: 'orbitPathInner', duration: 9, color: '#14B8A6', left: 18, top: 28 },
      { pathId: 'orbitPathMid', duration: 12, color: '#38BDF8', left: 82, top: 24 },
      { pathId: 'orbitPathOuter', duration: 16, color: '#6366F1', left: 76, top: 80 },
    ];
    this.orbitItems = allRenewals.slice(0, 3).map((r: any, idx: number) => {
      const def = orbitDefs[idx % orbitDefs.length];
      const days = this.getCountdownDays(r);
      const rawName = String(r.domain_or_project || r.service_name || 'Renewal');
      const shortName = rawName.length > 10 ? rawName.slice(0, 9) + '…' : rawName;
      return {
        id: String(r.id || idx),
        label: shortName,
        shortDays: `${days}d`,
        projectName: rawName,
        clientName: r.client?.name || 'Client',
        serviceName: r.service_name || 'Service',
        dueDate: r.renewal_date || '',
        days,
        amount: Number(r.total_cost ?? r.amount ?? 0),
        projectId: r.project_id ?? null,
        clientId: r.client_id ?? r.client?.id ?? null,
        orbitPathId: def.pathId,
        durationSec: def.duration,
        beginSec: idx * 1.4,
        color: days <= 7 ? '#F97316' : def.color,
        pillLeft: def.left,
        pillTop: def.top,
      };
    });

    // Client Constellation rows (2 sleek rows with glowing node dots)
    const rawClients = Array.isArray(d.client_nodes) ? d.client_nodes.slice(0, 2) : [];
    const nodeColors = ['#2DA9A9', '#818CF8'];
    this.constellationRows = rawClients.map((c: any, idx: number) => ({
      id: Number(c.id),
      name: String(c.name || 'Client'),
      initials: String(c.initials || 'CL'),
      primaryProject: c.primary_project || null,
      projectsCount: Number(c.projects_count || 0),
      dueAmount: Number(c.due_amount || 0),
      nodeColor: Number(c.due_amount || 0) > 0 ? '#F97316' : nodeColors[idx % nodeColors.length],
    }));
  }
}
