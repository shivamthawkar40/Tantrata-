import { Routes } from '@angular/router';
import { authGuard } from './guards/auth.guard';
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
      { path: 'dashboard', component: DashboardComponent },
      { path: 'clients', component: ClientsComponent },
      { path: 'services', component: ServicesComponent },
      { path: 'projects', component: ProjectsComponent },
      { path: 'staff', component: StaffComponent },
      { path: 'billings', component: BillingsComponent },
      { path: 'notifications', component: NotificationsComponent },
      { path: 'activity-log', component: ActivityLogComponent },
    ],
  },
  { path: '**', redirectTo: 'dashboard' },
];
