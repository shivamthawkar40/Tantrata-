import { Routes } from '@angular/router';
import { authGuard } from './guards/auth.guard';
import { clientGuard } from './guards/client.guard';
import { permissionGuard } from './guards/permission.guard';
import { ShellComponent } from './modules/shell/shell.component';

export const routes: Routes = [
  {
    path: 'admin/login',
    loadComponent: () =>
      import('./modules/login/login.component').then((m) => m.LoginComponent),
    data: { portal: 'admin' },
  },
  {
    path: 'staff/login',
    loadComponent: () =>
      import('./modules/login/login.component').then((m) => m.LoginComponent),
    data: { portal: 'staff' },
  },
  {
    path: 'client/login',
    loadComponent: () =>
      import('./modules/login/login.component').then((m) => m.LoginComponent),
    data: { portal: 'client' },
  },
  {
    path: 'login',
    redirectTo: 'client/login',
    pathMatch: 'full',
  },
  {
    path: 'client-dashboard',
    loadComponent: () =>
      import('./modules/client-portal/client-portal.component').then((m) => m.ClientPortalComponent),
    canActivate: [clientGuard],
  },
  {
    path: 'client-portal',
    redirectTo: 'client-dashboard',
    pathMatch: 'full',
  },
  {
    path: '',
    component: ShellComponent,
    canActivate: [authGuard],
    children: [
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
      {
        path: 'dashboard',
        loadComponent: () =>
          import('./modules/dashboard/dashboard.component').then((m) => m.DashboardComponent),
        canActivate: [permissionGuard],
        data: { module: 'dashboard' },
      },
      {
        path: 'clients',
        loadComponent: () =>
          import('./modules/clients/clients.component').then((m) => m.ClientsComponent),
        canActivate: [permissionGuard],
        data: { module: 'clients' },
      },
      {
        path: 'services',
        loadComponent: () =>
          import('./modules/services/services.component').then((m) => m.ServicesComponent),
        canActivate: [permissionGuard],
        data: { module: 'services' },
      },
      {
        path: 'projects',
        loadComponent: () =>
          import('./modules/projects/projects.component').then((m) => m.ProjectsComponent),
        canActivate: [permissionGuard],
        data: { module: 'projects' },
      },
      {
        path: 'staff',
        loadComponent: () =>
          import('./modules/staff/staff.component').then((m) => m.StaffComponent),
        canActivate: [permissionGuard],
        data: { module: 'staff' },
      },
      {
        path: 'billings',
        loadComponent: () =>
          import('./modules/billings/billings.component').then((m) => m.BillingsComponent),
        canActivate: [permissionGuard],
        data: { module: 'billings' },
      },
      {
        path: 'notifications',
        loadComponent: () =>
          import('./modules/notifications/notifications.component').then((m) => m.NotificationsComponent),
        canActivate: [permissionGuard],
        data: { module: 'notifications' },
      },
      {
        path: 'leads',
        loadComponent: () =>
          import('./modules/lead-generation/lead-generation.component').then((m) => m.LeadGenerationComponent),
        canActivate: [permissionGuard],
        data: { module: 'leads' },
      },
      {
        path: 'activity-log',
        loadComponent: () =>
          import('./modules/activity-log/activity-log.component').then((m) => m.ActivityLogComponent),
        canActivate: [permissionGuard],
        data: { module: 'activity-log' },
      },
    ],
  },
  { path: '**', redirectTo: 'dashboard' },
];
