import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';

export const clientGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);

  if (!auth.isAuthenticated) {
    return router.createUrlTree(['/client/login']);
  }

  if (auth.isClient) {
    return true;
  }

  const fallback = auth.getDefaultRoute();
  return router.createUrlTree([fallback === '/client-dashboard' ? '/dashboard' : fallback]);
};
