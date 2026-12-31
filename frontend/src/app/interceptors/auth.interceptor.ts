import { HttpInterceptorFn, HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { AuthService } from '../services/auth.service';

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const token = auth.token;

  const isLoginReq = req.url.includes('/auth/login') || req.url.endsWith('/login') || req.url.includes('/client/register');

  const authReq =
    token && !isLoginReq
      ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
      : req;

  return next(authReq).pipe(
    catchError((err: HttpErrorResponse) => {
      if (err.status === 401 && !isLoginReq) {
        const redirectUrl = auth.getLoginRouteForRole(auth.currentUser?.role);
        auth.clearSession();
        const onLoginPage =
          router.url.startsWith('/login') ||
          router.url.startsWith('/admin/login') ||
          router.url.startsWith('/staff/login') ||
          router.url.startsWith('/client/login');
        if (!onLoginPage) {
          router.navigate([redirectUrl]);
        }
      }
      return throwError(() => err);
    })
  );
};
