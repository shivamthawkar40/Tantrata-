import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';

export const permissionGuard: CanActivateFn = (route) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  if (!auth.isAuthenticated) {
    return router.createUrlTree(['/login']);
  }

  if (auth.isClient) {
    return router.createUrlTree(['/client-dashboard']);
  }

  const requiredModule = route.data?.['module'] as string | undefined;
  if (!requiredModule || auth.canAccess(requiredModule)) {
    return true;
  }

  const fallback = auth.getDefaultRoute();
  if (fallback === '/login') {
    return router.createUrlTree(['/login']);
  }
  return router.createUrlTree([fallback]);
};
