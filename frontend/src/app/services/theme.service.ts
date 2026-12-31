import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';

export type AppTheme = 'light' | 'dark';

@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly storageKey = 'tantrata-theme';
  private readonly themeSubject: BehaviorSubject<AppTheme>;
  readonly theme$;

  constructor() {
    const initial = this.readInitialTheme();
    this.themeSubject = new BehaviorSubject<AppTheme>(initial);
    this.theme$ = this.themeSubject.asObservable();
    this.applyTheme(initial);
  }

  get currentTheme(): AppTheme {
    return this.themeSubject.value;
  }

  get isDark(): boolean {
    return this.themeSubject.value === 'dark';
  }

  toggle(): AppTheme {
    const next: AppTheme = this.isDark ? 'light' : 'dark';
    this.setTheme(next);
    return next;
  }

  setTheme(theme: AppTheme): void {
    this.themeSubject.next(theme);
    this.applyTheme(theme);
    try {
      localStorage.setItem(this.storageKey, theme);
    } catch {
      // Ignore storage errors (private mode / restricted devices)
    }
  }

  private readInitialTheme(): AppTheme {
    try {
      const saved = localStorage.getItem(this.storageKey);
      if (saved === 'dark' || saved === 'light') {
        return saved;
      }
    } catch {
      // Ignore storage errors
    }
    return 'light';
  }

  private applyTheme(theme: AppTheme): void {
    if (typeof document === 'undefined') return;
    const isDark = theme === 'dark';
    const root = document.documentElement;
    root.setAttribute('data-theme', theme);
    root.classList.toggle('dark-theme', isDark);
    root.style.colorScheme = theme;
    if (document.body) {
      document.body.setAttribute('data-theme', theme);
      document.body.classList.toggle('dark-theme', isDark);
      document.body.style.colorScheme = theme;
    } else {
      document.addEventListener('DOMContentLoaded', () => {
        document.body?.setAttribute('data-theme', this.currentTheme);
        document.body?.classList.toggle('dark-theme', this.isDark);
        if (document.body) document.body.style.colorScheme = this.currentTheme;
      }, { once: true });
    }
  }
}
