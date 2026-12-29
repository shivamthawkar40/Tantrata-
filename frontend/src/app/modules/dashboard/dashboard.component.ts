import { Component, OnInit, OnDestroy, HostListener, inject, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { forkJoin } from 'rxjs';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { ApiService } from '../../services/api.service';
import { DdmmyyyyPipe } from '../../shared/date-format';
import { InrPipe } from '../../shared/currency-format';

interface ChartBar {
  key: 'quoted' | 'paid' | 'pending' | 'bills';
  label: string;
  fullTitle: string;
  value: number;
  displayValue: string;
  exactValue: string;
  pctBadge: string;
  metaDetail: string;
  heightPct: number;
  delayMs: number;
}

interface AxisTick {
  label: string;
  pct: number;
}

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, TableModule, TagModule, DdmmyyyyPipe, InrPipe],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss',
})
export class DashboardComponent implements OnInit, OnDestroy {
  private api = inject(ApiService);
  private cdr = inject(ChangeDetectorRef);
  private animTimer: any = null;

  dashboard: any = null;
  pendingPayments: any[] = [];
  allBillings: any[] = [];
  collectionPercent = 0;
  revenueChartBars: ChartBar[] = [];
  yAxisTicks: AxisTick[] = [];
  activeBarKey: ChartBar['key'] | null = null;
  chartAnimated = false;
  isLoading = true;

  ngOnInit(): void {
    this.load();
  }

  ngOnDestroy(): void {
    if (this.animTimer) {
      clearTimeout(this.animTimer);
      this.animTimer = null;
    }
  }

  @HostListener('document:click')
  onDocumentClick(): void {
    if (this.activeBarKey !== null) {
      this.activeBarKey = null;
      this.cdr.markForCheck();
    }
  }

  setActiveBar(key: ChartBar['key'] | null): void {
    this.activeBarKey = key;
  }

  toggleBarTooltip(key: ChartBar['key'], event: Event): void {
    event.stopPropagation();
    this.activeBarKey = this.activeBarKey === key ? null : key;
  }

  load(): void {
    this.isLoading = true;
    forkJoin({
      dash: this.api.getDashboard(),
      billings: this.api.getBillings(),
    }).subscribe({
      next: ({ dash, billings }: any) => {
        this.dashboard = dash || {};
        this.allBillings = Array.isArray(billings) ? billings : (billings?.data || []);
        this.pendingPayments = this.allBillings
          .filter((b: any) => ['pending', 'partial', 'overdue'].includes((b.status || '').toLowerCase()))
          .slice(0, 8);
        this.recomputeMetrics();
        this.isLoading = false;
        this.triggerChartAnimation();
        this.cdr.markForCheck();
      },
      error: () => {
        this.api.getDashboard().subscribe({
          next: (res) => {
            this.dashboard = res || {};
            this.recomputeMetrics();
            this.isLoading = false;
            this.triggerChartAnimation();
            this.cdr.markForCheck();
          },
          error: () => {
            this.isLoading = false;
            this.cdr.markForCheck();
          },
        });
      },
    });
  }

  trackByBarKey(_index: number, bar: ChartBar): string {
    return bar.key;
  }

  trackByTick(_index: number, tick: AxisTick): number {
    return tick.pct;
  }

  private triggerChartAnimation(): void {
    this.chartAnimated = false;
    if (this.animTimer) clearTimeout(this.animTimer);
    this.animTimer = setTimeout(() => {
      this.chartAnimated = true;
      this.cdr.markForCheck();
    }, 60);
  }

  private formatExactINR(val: number): string {
    return '₹' + Number(val || 0).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  private formatAxisCompact(val: number): string {
    if (val <= 0) return '₹0';
    if (val >= 10000000) return `₹${(val / 10000000).toFixed(val % 10000000 === 0 ? 0 : 1)}Cr`;
    if (val >= 100000) return `₹${(val / 100000).toFixed(val % 100000 === 0 ? 0 : 1)}L`;
    if (val >= 1000) return `₹${Math.round(val / 1000)}k`;
    return `₹${Math.round(val)}`;
  }

  private recomputeMetrics(): void {
    const quoted = Number(this.dashboard?.total_quoted || 0);
    const collected = Number(this.dashboard?.total_collected || 0);
    this.collectionPercent = quoted <= 0 ? 0 : Math.min(100, Math.round((collected / quoted) * 100));

    const pending = Number(this.dashboard?.total_payable ?? this.dashboard?.pending_amount ?? 0);
    const billsCount = Number(this.dashboard?.pending_bills_count ?? this.pendingPayments.length ?? 0);
    const overdueCount = Number(this.dashboard?.overdue_bills_count ?? 0);
    const billsAmount = Number(this.dashboard?.pending_amount ?? pending);

    const paidPct = quoted > 0 ? Math.round((collected / quoted) * 100) : 0;
    const pendingPct = quoted > 0 ? Math.round((pending / quoted) * 100) : 0;
    const billsValue = billsAmount > 0 ? billsAmount : billsCount * 1000;

    const raw: Omit<ChartBar, 'heightPct' | 'delayMs'>[] = [
      {
        key: 'quoted',
        label: 'Quoted',
        fullTitle: 'Total Quoted',
        value: quoted,
        displayValue: '₹' + quoted.toLocaleString('en-IN', { maximumFractionDigits: 0 }),
        exactValue: this.formatExactINR(quoted),
        pctBadge: quoted > 0 ? '100% Baseline' : '0%',
        metaDetail: 'Total value across active projects',
      },
      {
        key: 'paid',
        label: 'Paid',
        fullTitle: 'Collected / Paid',
        value: collected,
        displayValue: '₹' + collected.toLocaleString('en-IN', { maximumFractionDigits: 0 }),
        exactValue: this.formatExactINR(collected),
        pctBadge: `${paidPct}% of Quoted`,
        metaDetail: collected > 0 ? 'Payments received to date' : 'No payments collected yet',
      },
      {
        key: 'pending',
        label: 'Pending',
        fullTitle: 'Pending Balance',
        value: pending,
        displayValue: '₹' + pending.toLocaleString('en-IN', { maximumFractionDigits: 0 }),
        exactValue: this.formatExactINR(pending),
        pctBadge: `${pendingPct}% of Quoted`,
        metaDetail: pending > 0 ? 'Outstanding balance to collect' : 'All balances settled',
      },
      {
        key: 'bills',
        label: `Bills (${billsCount})`,
        fullTitle: 'Open Bills',
        value: billsValue,
        displayValue: billsCount > 0 ? `${billsCount} Open` : '0 Open',
        exactValue: billsAmount > 0 ? this.formatExactINR(billsAmount) : `${billsCount} Open Bills`,
        pctBadge: overdueCount > 0 ? `${overdueCount} Due` : `${billsCount} Open`,
        metaDetail: billsCount > 0
          ? `${billsCount} unpaid/due bill${billsCount === 1 ? '' : 's'}${overdueCount > 0 ? ` (${overdueCount} overdue)` : ''}`
          : 'No open invoices right now',
      },
    ];

    const rawMax = Math.max(...raw.map((e) => e.value), 1);
    const niceMax = rawMax <= 1 ? 1000 : Math.ceil(rawMax / Math.pow(10, Math.floor(Math.log10(rawMax)))) * Math.pow(10, Math.floor(Math.log10(rawMax)));

    this.yAxisTicks = [100, 75, 50, 25, 0].map((pct) => ({
      pct,
      label: this.formatAxisCompact((niceMax * pct) / 100),
    }));

    this.revenueChartBars = raw.map((e, idx) => ({
      ...e,
      heightPct: e.value <= 0 ? 4 : Math.max(10, Math.min(100, Math.round((e.value / niceMax) * 100))),
      delayMs: idx * 70,
    }));
  }
}
