import { Routes } from '@angular/router';
import { LoginComponent } from './pages/login/login';
import { AuthGuard } from './guards/auth-guard';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () => import('./pages/home/home').then((m) => m.Home),
  },
  {
    path: 'cars',
    loadComponent: () => import('./pages/cars/cars').then((m) => m.Cars),
  },
  {
    path: 'login',
    component: LoginComponent,
  },
  {
    path: 'ljubljana-venice-to-thailand',
    loadComponent: () => import('./pages/ljubljana-venice-to-thailand-component/ljubljana-venice-to-thailand-component').then(m => m.LjubljanaVeniceToThailandComponent),
  },
  {
    path: 'tank-radio',
    loadComponent: () => import('./pages/tank-radio/tank-radio').then((m) => m.TankRadioComponent),
  },
  {
    // Old "Socket example" URL, kept so existing links still work
    path: 'pilot-tower-sockets',
    redirectTo: 'tank-radio',
  },
  {
    path: 'profile',
    loadComponent: () => import('./pages/profile/profile').then((m) => m.Profile),
    canActivate: [AuthGuard],
  },
  {
    path: 'register',
    loadComponent: () => import('./pages/register/register').then((m) => m.RegisterComponent),
  },
  {
    path: 'todos',
    loadComponent: () => import('./pages/todos-component/todos-component').then((m) => m.TodosComponent),
    canActivate: [AuthGuard],
  },
  {
    path: 'todos-modern',
    loadComponent: () => import('./pages/todos-modern/todos-modern').then((m) => m.TodosModernComponent),
    canActivate: [AuthGuard],
  },
  {
    path: '**',
    loadComponent: () => import('./pages/not-found/not-found').then(m => m.NotFoundComponent),
  },
];
