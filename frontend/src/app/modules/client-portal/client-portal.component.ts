import { Component, OnInit, OnDestroy, inject, ChangeDetectorRef, ViewChild, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Subscription, finalize } from 'rxjs';
import { MessageService } from 'primeng/api';
import { ToastModule } from 'primeng/toast';
import { AuthService } from '../../services/auth.service';
import { ThemeService } from '../../services/theme.service';
import { ClientPortalService } from '../../services/client-portal.service';
import { InrPipe, formatINR } from '../../shared/currency-format';
import { DdmmyyyyPipe, DdmmyyyyTimePipe } from '../../shared/date-format';
import { buildWhatsAppUrl } from '../../shared/whatsapp';

export type PortalTab = 'dashboard' | 'projects' | 'invoices' | 'renewals' | 'notifications' | 'support';

interface ChatMsg {
  sender: 'bot' | 'user';
  text: string;
  time: string;
  suggestions?: string[];
}

@Component({
  selector: 'app-client-portal',
  standalone: true,
  imports: [CommonModule, FormsModule, ToastModule, InrPipe, DdmmyyyyPipe, DdmmyyyyTimePipe],
  templateUrl: './client-portal.component.html',
  styleUrl: './client-portal.component.scss',
})
export class ClientPortalComponent implements OnInit, OnDestroy {
  private portalApi = inject(ClientPortalService);
  private messageService = inject(MessageService);
  private router = inject(Router);
  private cdr = inject(ChangeDetectorRef);
  auth = inject(AuthService);
  themeService = inject(ThemeService);

  @ViewChild('chatScroll') chatScrollRef?: ElementRef<HTMLDivElement>;

  activeTab: PortalTab = 'dashboard';
  dashboardSubTab: 'overview' | 'invoices' | 'history' = 'overview';
  renewalSubTab: 'upcoming' | 'history' = 'upcoming';
  invoiceStatusFilter: 'all' | 'paid' | 'partial' | 'unpaid' = 'all';

  searchQuery = '';
  isLoading = true;
  showLogoutModal = false;
  showAccountModal = false;
  showPayModal = false;
  showProjectDrawer = false;
  showMobileMore = false;

  // Data
  clientProfile: any = null;
  kpis: any = {
    total_quoted: 0,
    paid_collected: 0,
    current_due: 0,
    paid_pct: 0,
    active_projects_count: 0,
    unread_notifications: 0,
  };
  nextDue: any = null;
  companyUpiId = 'tantrata@upi';
  chartSeries: any[] = [];
  radarNodes: any[] = [];
  selectedRadarNode: any = null;
  activeProjects: any[] = [];
  pendingInvoices: any[] = [];
  recentPayments: any[] = [];

  allProjects: any[] = [];
  selectedProject: any = null;
  isLoadingProject = false;

  invoices: any[] = [];
  invoiceSummary = { all: 0, paid: 0, partial: 0, unpaid: 0 };

  upcomingRenewals: any[] = [];
  renewalHistory: any[] = [];

  notifications: any[] = [];
  unreadCount = 0;

  supportInfo: any = {
    admin_name: 'Tantrata Admin',
    email: 'shivamthawkar67@gmail.com',
    phone: '+91 98765 43210',
    office_hours: 'Mon – Sat, 10:00 AM – 7:00 PM IST',
    company_name: 'Tantrata Solution Pvt. Ltd.',
    company_upi_id: 'tantrata@upi',
  };
  inquiryForm = { subject: '', message: '' };
  isSubmittingInquiry = false;

  // Pay Modal
  payTarget: { project_name: string; invoice_ref: string; amount: number; upi_id: string } | null = null;
  upiCopied = false;

  // Chatbot
  chatInput = '';
  isChatTyping = false;
  chatMessages: ChatMsg[] = [
    {
      sender: 'bot',
      text: "Hello! I'm your **Tantrata Portal Assistant**. Ask me about your pending dues, upcoming renewals, active projects, or invoice PDFs.",
      time: this.currentTimeLabel(),
      suggestions: ['My Due Amount', 'Next Renewal', 'Active Projects', 'Contact Support'],
    },
  ];

  // SVG Chart Geometry
  paidLinePath = '';
  dueLinePath = '';
  paidAreaPath = '';
  dueAreaPath = '';
  chartPoints: Array<{ x: number; yPaid: number; yDue: number; label: string; paid: number; due: number }> = [];
  hoveredChartIdx: number | null = null;

  private subs = new Subscription();

  readonly navItems: Array<{ id: PortalTab; label: string; icon: string }> = [
    { id: 'dashboard', label: 'Dashboard', icon: 'pi pi-home' },
    { id: 'projects', label: 'My Projects', icon: 'pi pi-folder' },
    { id: 'invoices', label: 'Invoices & Payments', icon: 'pi pi-file-pdf' },
    { id: 'renewals', label: 'Renewals', icon: 'pi pi-refresh' },
    { id: 'notifications', label: 'Notifications', icon: 'pi pi-bell' },
    { id: 'support', label: 'Support', icon: 'pi pi-comments' },
  ];

  get isDark(): boolean {
    return this.themeService.currentTheme === 'dark';
  }

  get clientDisplayName(): string {
    return this.clientProfile?.name || this.auth.currentUser?.client_name || this.auth.currentUser?.name || 'Client';
  }

  get clientInitials(): string {
    const parts = this.clientDisplayName.trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return 'CL';
    return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : (parts[0][1] || ''))).toUpperCase();
  }

  get filteredProjects(): any[] {
    const q = this.searchQuery.trim().toLowerCase();
    if (!q) return this.allProjects;
    return this.allProjects.filter((p) =>
      [p.project_name, p.service_name, p.invoice_ref, p.payment_status, p.frequency_label]
        .some((v) => String(v || '').toLowerCase().includes(q))
    );
  }

  get filteredInvoices(): any[] {
    const q = this.searchQuery.trim().toLowerCase();
    return this.invoices.filter((inv) => {
      if (this.invoiceStatusFilter !== 'all' && inv.status_key !== this.invoiceStatusFilter) {
        return false;
      }
      if (!q) return true;
      return [inv.invoice_ref, inv.project_name, inv.service_name, inv.status]
        .some((v) => String(v || '').toLowerCase().includes(q));
    });
  }

  get filteredUpcomingRenewals(): any[] {
    const q = this.searchQuery.trim().toLowerCase();
    if (!q) return this.upcomingRenewals;
    return this.upcomingRenewals.filter((r) =>
      [r.project_name, r.service_name, r.invoice_ref].some((v) => String(v || '').toLowerCase().includes(q))
    );
  }

  ngOnInit(): void {
    this.loadDashboard();
    this.loadProjects();
    this.loadInvoices();
    this.loadRenewals();
    this.loadNotifications();
    this.loadSupportInfo();

    this.subs.add(
      this.portalApi.notificationsChanged$.subscribe(() => {
        this.loadNotifications();
      })
    );
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
  }

  trackById(_idx: number, item: any): any {
    return item?.id ?? item?.project_id ?? item?.invoice_ref ?? _idx;
  }

  toggleTheme(): void {
    this.themeService.toggle();
    this.cdr.markForCheck();
  }

  setTab(tab: PortalTab): void {
    this.activeTab = tab;
    this.showMobileMore = false;
    this.selectedRadarNode = null;
    if (tab === 'notifications') {
      this.loadNotifications();
    } else if (tab === 'invoices') {
      this.loadInvoices();
    } else if (tab === 'renewals') {
      this.loadRenewals();
    } else if (tab === 'projects') {
      this.loadProjects();
    } else if (tab === 'dashboard') {
      this.loadDashboard();
    }
    this.cdr.markForCheck();
  }

  loadDashboard(): void {
    this.isLoading = true;
    this.portalApi
      .getDashboard()
      .pipe(finalize(() => { this.isLoading = false; this.cdr.markForCheck(); }))
      .subscribe({
        next: (res) => {
          this.clientProfile = res?.client || null;
          this.kpis = res?.kpis || this.kpis;
          this.unreadCount = Number(this.kpis?.unread_notifications || 0);
          this.nextDue = res?.next_due || null;
          this.companyUpiId = res?.company_upi_id || 'tantrata@upi';
          this.chartSeries = Array.isArray(res?.chart_series) ? res.chart_series : [];
          this.radarNodes = Array.isArray(res?.radar_nodes) ? res.radar_nodes : [];
          this.activeProjects = Array.isArray(res?.active_projects) ? res.active_projects : [];
          this.pendingInvoices = Array.isArray(res?.pending_invoices) ? res.pending_invoices : [];
          this.recentPayments = Array.isArray(res?.recent_payments) ? res.recent_payments : [];
          this.buildSplineChart();
          this.cdr.markForCheck();
        },
        error: () => {
          this.messageService.add({ severity: 'error', summary: 'Error', detail: 'Could not load dashboard.' });
        },
      });
  }

  loadProjects(): void {
    this.portalApi.getProjects().subscribe({
      next: (res) => {
        this.allProjects = Array.isArray(res) ? res : [];
        this.cdr.markForCheck();
      },
      error: () => {},
    });
  }

  loadInvoices(): void {
    this.portalApi.getInvoices('all').subscribe({
      next: (res) => {
        this.invoices = Array.isArray(res?.invoices) ? res.invoices : [];
        this.invoiceSummary = res?.summary || { all: 0, paid: 0, partial: 0, unpaid: 0 };
        if (res?.company_upi_id) this.companyUpiId = res.company_upi_id;
        this.cdr.markForCheck();
      },
      error: () => {},
    });
  }

  loadRenewals(): void {
    this.portalApi.getRenewals().subscribe({
      next: (res) => {
        this.upcomingRenewals = Array.isArray(res?.upcoming) ? res.upcoming : [];
        this.renewalHistory = Array.isArray(res?.history) ? res.history : [];
        this.cdr.markForCheck();
      },
      error: () => {},
    });
  }

  loadNotifications(): void {
    this.portalApi.getNotifications().subscribe({
      next: (res) => {
        this.notifications = Array.isArray(res?.notifications) ? res.notifications : [];
        this.unreadCount = Number(res?.unread_count || 0);
        this.cdr.markForCheck();
      },
      error: () => {},
    });
  }

  loadSupportInfo(): void {
    this.portalApi.getSupportInfo().subscribe({
      next: (res) => {
        if (res) {
          this.supportInfo = { ...this.supportInfo, ...res };
          if (res.company_upi_id) this.companyUpiId = res.company_upi_id;
        }
        this.cdr.markForCheck();
      },
      error: () => {},
    });
  }

  openProjectDetail(projectOrId: any): void {
    const id = typeof projectOrId === 'number' ? projectOrId : (projectOrId?.id ?? projectOrId?.project_id);
    if (!id) return;
    this.showProjectDrawer = true;
    this.isLoadingProject = true;
    if (typeof projectOrId === 'object' && projectOrId?.project_name) {
      this.selectedProject = projectOrId;
    }
    this.portalApi
      .getProjectDetail(Number(id))
      .pipe(finalize(() => { this.isLoadingProject = false; this.cdr.markForCheck(); }))
      .subscribe({
        next: (full) => {
          this.selectedProject = full;
          this.cdr.markForCheck();
        },
        error: () => {
          this.messageService.add({ severity: 'error', summary: 'Not Found', detail: 'Could not load project details.' });
        },
      });
  }

  closeProjectDrawer(): void {
    this.showProjectDrawer = false;
  }

  openPayModal(item: any): void {
    const amount = Number(item?.amount ?? item?.remaining ?? item?.due ?? 0);
    if (amount <= 0) return;
    this.payTarget = {
      project_name: item?.project_name || 'Project Payment',
      invoice_ref: item?.invoice_ref || (item?.project_id ? `INV-${String(item.project_id).padStart(4, '0')}` : 'INV'),
      amount,
      upi_id: this.companyUpiId || 'tantrata@upi',
    };
    this.upiCopied = false;
    this.showPayModal = true;
    this.cdr.markForCheck();
  }

  copyUpi(): void {
    const upi = this.payTarget?.upi_id || this.companyUpiId;
    if (!upi) return;
    navigator.clipboard?.writeText(upi).then(
      () => {
        this.upiCopied = true;
        this.messageService.add({ severity: 'success', summary: 'Copied', detail: `UPI ID ${upi} copied.` });
        this.cdr.markForCheck();
        setTimeout(() => { this.upiCopied = false; this.cdr.markForCheck(); }, 2500);
      },
      () => {
        this.messageService.add({ severity: 'info', summary: 'UPI ID', detail: upi });
      }
    );
  }

  openInvoicePdf(projectId: number, download = false): void {
    if (!projectId) return;
    this.portalApi.getInvoicePdfBlob(projectId, download).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        if (download) {
          const a = document.createElement('a');
          a.href = url;
          a.download = `Tantrata_INV-${String(projectId).padStart(4, '0')}.pdf`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 4000);
        } else {
          window.open(url, '_blank', 'noopener,noreferrer');
          setTimeout(() => URL.revokeObjectURL(url), 30000);
        }
      },
      error: () => {
        this.messageService.add({ severity: 'error', summary: 'PDF Error', detail: 'Could not open invoice PDF.' });
      },
    });
  }

  markNotifRead(n: any): void {
    if (!n?.id || n.read_at) return;
    this.portalApi.markNotificationRead(n.id).subscribe({
      next: (res) => {
        n.read_at = new Date().toISOString();
        this.unreadCount = Number(res?.unread_count ?? Math.max(0, this.unreadCount - 1));
        this.cdr.markForCheck();
      },
    });
  }

  markAllNotifsRead(): void {
    this.portalApi.markAllNotificationsRead().subscribe({
      next: () => {
        this.notifications = this.notifications.map((n) => ({ ...n, read_at: n.read_at || new Date().toISOString() }));
        this.unreadCount = 0;
        this.messageService.add({ severity: 'success', summary: 'Done', detail: 'All notifications marked as read.' });
        this.cdr.markForCheck();
      },
    });
  }

  onNotificationClick(n: any): void {
    this.markNotifRead(n);
    if (n?.related_project_id) {
      this.activeTab = 'projects';
      this.openProjectDetail(n.related_project_id);
    } else if (String(n?.category || '').toLowerCase().includes('billing') || String(n?.category || '').toLowerCase().includes('payment')) {
      this.setTab('invoices');
    }
  }

  openSupportWhatsApp(): void {
    const phone = this.supportInfo?.phone || '';
    const msg = `Hello Tantrata Support, I am ${this.clientDisplayName} contacting you from the Client Portal.`;
    const url = buildWhatsAppUrl(phone, msg);
    if (url) {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  }

  submitInquiry(): void {
    const subject = this.inquiryForm.subject.trim();
    const message = this.inquiryForm.message.trim();
    if (!subject || !message) {
      this.messageService.add({ severity: 'warn', summary: 'Required', detail: 'Please enter both a subject and message.' });
      return;
    }
    if (this.isSubmittingInquiry) return;
    this.isSubmittingInquiry = true;
    this.portalApi
      .submitInquiry({ subject, message })
      .pipe(finalize(() => { this.isSubmittingInquiry = false; this.cdr.markForCheck(); }))
      .subscribe({
        next: (res) => {
          this.inquiryForm = { subject: '', message: '' };
          this.messageService.add({
            severity: 'success',
            summary: `Ticket ${res?.ticket_ref || 'Sent'}`,
            detail: res?.message || 'Your inquiry has been sent to Tantrata Support.',
          });
        },
        error: (err) => {
          this.messageService.add({
            severity: 'error',
            summary: 'Send Failed',
            detail: err?.error?.message || 'Could not send inquiry.',
          });
        },
      });
  }

  sendChat(text?: string): void {
    const msg = (text !== undefined ? text : this.chatInput).trim();
    if (!msg || this.isChatTyping) return;
    this.chatMessages.push({ sender: 'user', text: msg, time: this.currentTimeLabel() });
    this.chatInput = '';
    this.isChatTyping = true;
    this.scrollChatBottom();

    this.portalApi
      .sendChatMessage(msg)
      .pipe(finalize(() => { this.isChatTyping = false; this.scrollChatBottom(); this.cdr.markForCheck(); }))
      .subscribe({
        next: (res) => {
          this.chatMessages.push({
            sender: 'bot',
            text: res?.reply || 'Sorry, I could not generate a response right now.',
            time: this.currentTimeLabel(),
            suggestions: res?.suggestions || [],
          });
          this.cdr.markForCheck();
        },
        error: () => {
          this.chatMessages.push({
            sender: 'bot',
            text: 'Connection issue while reaching support assistant. Please try again in a moment.',
            time: this.currentTimeLabel(),
          });
          this.cdr.markForCheck();
        },
      });
  }

  formatChatHtml(text: string): string {
    const escaped = String(text || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    return escaped
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\n/g, '<br>');
  }

  private scrollChatBottom(): void {
    setTimeout(() => {
      const el = this.chatScrollRef?.nativeElement;
      if (el) el.scrollTop = el.scrollHeight;
    }, 40);
  }

  private currentTimeLabel(): string {
    return new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
  }

  private buildSplineChart(): void {
    const data = this.chartSeries;
    if (!data.length) {
      this.paidLinePath = '';
      this.dueLinePath = '';
      this.paidAreaPath = '';
      this.dueAreaPath = '';
      this.chartPoints = [];
      return;
    }

    const width = 560;
    const height = 175;
    const padX = 28;
    const padTop = 18;
    const padBottom = 26;
    const usableW = width - padX * 2;
    const usableH = height - padTop - padBottom;

    const maxVal = Math.max(
      100,
      ...data.map((d) => Math.max(Number(d.paid || 0), Number(d.due || 0)))
    ) * 1.15;

    const stepX = data.length > 1 ? usableW / (data.length - 1) : 0;
    this.chartPoints = data.map((d, idx) => {
      const x = Math.round((padX + idx * stepX) * 10) / 10;
      const yPaid = Math.round((padTop + usableH - (Number(d.paid || 0) / maxVal) * usableH) * 10) / 10;
      const yDue = Math.round((padTop + usableH - (Number(d.due || 0) / maxVal) * usableH) * 10) / 10;
      return { x, yPaid, yDue, label: d.label, paid: Number(d.paid || 0), due: Number(d.due || 0) };
    });

    const baseLine = height - padBottom;
    this.paidLinePath = this.catmullRom(this.chartPoints.map((p) => [p.x, p.yPaid]));
    this.dueLinePath = this.catmullRom(this.chartPoints.map((p) => [p.x, p.yDue]));
    const firstX = this.chartPoints[0].x;
    const lastX = this.chartPoints[this.chartPoints.length - 1].x;
    this.paidAreaPath = `${this.paidLinePath} L ${lastX} ${baseLine} L ${firstX} ${baseLine} Z`;
    this.dueAreaPath = `${this.dueLinePath} L ${lastX} ${baseLine} L ${firstX} ${baseLine} Z`;
  }

  private catmullRom(pts: Array<[number, number]>): string {
    if (pts.length === 0) return '';
    if (pts.length === 1) return `M ${pts[0][0]} ${pts[0][1]}`;
    let d = `M ${pts[0][0]} ${pts[0][1]}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(i - 1, 0)];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[Math.min(i + 2, pts.length - 1)];
      const cp1x = Math.round((p1[0] + (p2[0] - p0[0]) / 6) * 10) / 10;
      const cp1y = Math.round((p1[1] + (p2[1] - p0[1]) / 6) * 10) / 10;
      const cp2x = Math.round((p2[0] - (p3[0] - p1[0]) / 6) * 10) / 10;
      const cp2y = Math.round((p2[1] - (p3[1] - p1[1]) / 6) * 10) / 10;
      d += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2[0]} ${p2[1]}`;
    }
    return d;
  }

  selectRadarNode(node: any): void {
    this.selectedRadarNode = this.selectedRadarNode?.project_id === node?.project_id ? null : node;
  }

  confirmLogout(): void {
    this.showLogoutModal = false;
    this.auth.logout();
  }

  statusClass(status: string): string {
    const s = String(status || '').toLowerCase();
    if (s.includes('full') || s === 'paid' || s === 'completed') return 'st-paid';
    if (s.includes('partial')) return 'st-partial';
    return 'st-unpaid';
  }

  formatAmount(v: any): string {
    return formatINR(Number(v || 0));
  }
}
