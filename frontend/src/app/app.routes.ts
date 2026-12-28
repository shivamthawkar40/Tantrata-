import { Routes } from '@angular/router';
import { authGuard } from './guards/auth.guard';
import { permissionGuard } from './guards/permission.guard';
import { LoginComponent } from './modules/login/login.component';
import { ShellComponent } from './modules/shell/shell.component';
import { DashboardComponent } from './modules/dashboard/dashboard.component';
import { ClientsComponent } from './modules/clients/clients.component';
import { ServicesComponent } from './modules/services/services.component';
import { ProjectsComponent } from './modules/projects/projects.component';
import { StaffComponent } from './modules/staff/staff.component';
import { BillingsComponent } from './modules/billings/billings.component';
import { NotificationsComponent } from './modules/notifications/notifications.component';
import { ActivityLogComponent } from './modules/activity-log/activity-log.component';

export const routes: Routes = [
  { path: 'login', component: LoginComponent },
  {
    path: '',
    component: ShellComponent,
    canActivate: [authGuard],
    children: [
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
      { path: 'dashboard', component: DashboardComponent, canActivate: [permissionGuard], data: { module: 'dashboard' } },
      { path: 'clients', component: ClientsComponent, canActivate: [permissionGuard], data: { module: 'clients' } },
      { path: 'services', component: ServicesComponent, canActivate: [permissionGuard], data: { module: 'services' } },
      { path: 'projects', component: ProjectsComponent, canActivate: [permissionGuard], data: { module: 'projects' } },
      { path: 'staff', component: StaffComponent, canActivate: [permissionGuard], data: { module: 'staff' } },
      { path: 'billings', component: BillingsComponent, canActivate: [permissionGuard], data: { module: 'billings' } },
      { path: 'notifications', component: NotificationsComponent, canActivate: [permissionGuard], data: { module: 'notifications' } },
      { path: 'activity-log', component: ActivityLogComponent, canActivate: [permissionGuard], data: { module: 'activity-log' } },
    ],
  },
  { path: '**', redirectTo: 'dashboard' },
];
