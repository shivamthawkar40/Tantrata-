import { Component, OnInit, inject, ChangeDetectorRef } from '@angular/core';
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
  value: number;
  displayValue: string;
  heightPct: number;
}

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, TableModule, TagModule, DdmmyyyyPipe, InrPipe],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss',
})
export class DashboardComponent implements OnInit {
  private api = inject(ApiService);
  private cdr = inject(ChangeDetectorRef);

  dashboard: any = null;
  pendingPayments: any[] = [];
  allBillings: any[] = [];
  collectionPercent = 0;
  revenueChartBars: ChartBar[] = [];
  isLoading = true;

  ngOnInit(): void {
    this.load();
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
        this.cdr.markForCheck();
      },
      error: () => {
        this.api.getDashboard().subscribe({
          next: (res) => {
            this.dashboard = res || {};
            this.recomputeMetrics();
            this.isLoading = false;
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

  private recomputeMetrics(): void {
    const quoted = Number(this.dashboard?.total_quoted || 0);
    const collected = Number(this.dashboard?.total_collected || 0);
    this.collectionPercent = quoted <= 0 ? 0 : Math.min(100, Math.round((collected / quoted) * 100));

    const pending = Number(this.dashboard?.total_payable ?? this.dashboard?.pending_amount ?? 0);
    const billsCount = Number(this.dashboard?.pending_bills_count ?? this.pendingPayments.length ?? 0);
    const billsAmount = Number(this.dashboard?.pending_amount ?? pending);

    const raw: Array<{ key: ChartBar['key']; label: string; value: number; displayValue: string }> = [
      {
        key: 'quoted',
        label: 'Quoted',
        value: quoted,
        displayValue: '₹' + quoted.toLocaleString('en-IN', { maximumFractionDigits: 0 }),
      },
      {
        key: 'paid',
        label: 'Paid',
        value: collected,
        displayValue: '₹' + collected.toLocaleString('en-IN', { maximumFractionDigits: 0 }),
      },
      {
        key: 'pending',
        label: 'Pending',
        value: pending,
        displayValue: '₹' + pending.toLocaleString('en-IN', { maximumFractionDigits: 0 }),
      },
      {
        key: 'bills',
        label: `Bills (${billsCount})`,
        value: billsAmount > 0 ? billsAmount : billsCount * 1000,
        displayValue: billsCount > 0 ? `${billsCount} Open` : '0 Open',
      },
    ];

    const maxVal = Math.max(...raw.map((e) => e.value), 1);
    this.revenueChartBars = raw.map((e) => ({
      ...e,
      heightPct: e.value <= 0 ? 6 : Math.max(14, Math.round((e.value / maxVal) * 100)),
    }));
  }
}
