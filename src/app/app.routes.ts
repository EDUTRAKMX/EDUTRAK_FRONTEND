import { Routes } from '@angular/router';
import {
  authChildGuard,
  authGuard,
  guestGuard,
  homeRedirectGuard,
  passwordChangeGuard,
  roleChildGuard,
  roleGuard,
  securityRedirectGuard,
} from './core/auth/auth.guards';
import { UI_ROLES, UiRole } from './core/auth/role.model';
import { ROLE_NAVIGATION, navPathsFor } from './core/navigation/nav.config';
import { DIRECTOR_ROUTES } from './features/director/director.routes';
import { PROFESSOR_ROUTES } from './features/professor/professor.routes';
import { STUDENT_ROUTES } from './features/student/student.routes';
import { TUTOR_ROUTES } from './features/tutor/tutor.routes';

/**
 * Rutas por rol bajo el shell. Los destinos del menú sin pantalla (hoy solo 4 del Director) cargan un aviso explícito de «aún no disponible». Las fases 3 a 6 sustituyen cada `loadComponent`
 * por la pantalla real. Fase 2: cada shell exige sesión activa (`authGuard`) y el rol de la ruta (`roleGuard`).
 */
/** Pantalla de seguridad de la cuenta, compartida por los 4 roles (dentro de su shell). */
const SECURITY_ROUTE: Routes[number] = {
  path: 'seguridad',
  title: 'Seguridad de la cuenta · EDUTRAK',
  loadComponent: () => import('./features/security/security.page').then((m) => m.SecurityPage),
};

function roleRoutes(role: UiRole): Routes {
  const { basePath } = ROLE_NAVIGATION[role];
  // Rutas reales ya implementadas para el rol (Fases 3, 4 y 5: Director, Profesor y Tutor); el resto de destinos del menú sigue con marcador.
  const real: Routes = role === 'director' ? DIRECTOR_ROUTES : role === 'profesor' ? PROFESSOR_ROUTES : role === 'tutor' ? TUTOR_ROUTES : role === 'alumno' ? STUDENT_ROUTES : [];
  // «Seguridad» existe para todos los roles (autoservicio de la propia cuenta).
  const own: Routes = [SECURITY_ROUTE, ...real];
  const realPaths = new Set(own.map((r) => r.path));
  return [
    {
      path: basePath.slice(1),
      data: { role },
      canActivate: [authGuard, roleGuard],
      canActivateChild: [authChildGuard, roleChildGuard],
      loadComponent: () => import('./layouts/shell/shell.layout').then((m) => m.ShellLayout),
      children: [
        { path: '', pathMatch: 'full', redirectTo: 'inicio' },
        ...own,
        ...navPathsFor(role)
          .filter((entry) => !realPaths.has(entry.path))
          .map((entry) => ({
            path: entry.path,
            title: `${entry.label} · EDUTRAK`,
            data: { title: entry.label },
            loadComponent: () => import('./features/demo/placeholder.page').then((m) => m.PlaceholderPage),
          })),
      ],
    },
  ];
}

export const routes: Routes = [
  // La raíz y las rutas desconocidas llevan al inicio del rol de la sesión, o al login si no hay sesión.
  { path: '', pathMatch: 'full', canActivate: [homeRedirectGuard], children: [] },
  {
    path: 'login',
    title: 'Iniciar sesión · EDUTRAK',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/identity/login/login.page').then((m) => m.LoginPage),
  },
  {
    path: 'recuperar-contrasena',
    title: 'Recuperar contraseña · EDUTRAK',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/identity/recovery/recovery.page').then((m) => m.RecoveryPage),
  },
  { path: 'seguridad', canActivate: [securityRedirectGuard], children: [] },
  {
    path: 'cambiar-contrasena',
    title: 'Cambiar contraseña · EDUTRAK',
    canActivate: [passwordChangeGuard],
    loadComponent: () =>
      import('./features/identity/change-password/change-password.page').then((m) => m.ChangePasswordPage),
  },
  {
    path: 'acceso-denegado',
    title: 'Acceso denegado · EDUTRAK',
    loadComponent: () => import('./features/identity/access-denied/access-denied.page').then((m) => m.AccessDeniedPage),
  },
  ...UI_ROLES.flatMap(roleRoutes),
  { path: '**', canActivate: [homeRedirectGuard], children: [] },
];
