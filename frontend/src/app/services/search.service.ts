import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class SearchService {
  private querySubject = new BehaviorSubject<string>('');
  readonly query$ = this.querySubject.asObservable();

  get query(): string {
    return this.querySubject.value;
  }

  setQuery(q: string): void {
    this.querySubject.next(q || '');
  }

  clear(): void {
    this.querySubject.next('');
  }
}
