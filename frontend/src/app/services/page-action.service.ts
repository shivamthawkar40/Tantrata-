import { Injectable } from '@angular/core';
import { Subject } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class PageActionService {
  private readonly addServiceSubject = new Subject<void>();
  readonly addService$ = this.addServiceSubject.asObservable();

  triggerAddService(): void {
    this.addServiceSubject.next();
  }
}
