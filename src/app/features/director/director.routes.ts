import { Routes } from '@angular/router';

/**
 * Rutas reales del módulo Director (Fase 3), hijas del shell `/director`.
 * Asignaciones de tutores, Analytics y Alertas (sin frames en Figma) son extensiones del sistema de diseño actual con datos reales.
 * Auditoría sigue como «no disponible»: el backend no tiene lectura de auditoría ni una política que la autorice al Director. Todas heredan `authGuard`/`roleGuard` del shell.
 */
export const DIRECTOR_ROUTES: Routes = [
  {
    path: 'inicio',
    title: 'Inicio · EDUTRAK',
    loadComponent: () => import('./home/director-home.page').then((m) => m.DirectorHomePage),
  },
  {
    path: 'asignaciones-tutores',
    title: 'Asignaciones de tutores · EDUTRAK',
    loadComponent: () => import('./tutor-assignments/tutor-assignments.page').then((m) => m.TutorAssignmentsPage),
  },
  {
    path: 'analytics',
    title: 'Analytics · EDUTRAK',
    loadComponent: () => import('./analytics/director-analytics.page').then((m) => m.DirectorAnalyticsPage),
  },
  {
    path: 'alertas',
    title: 'Alertas · EDUTRAK',
    loadComponent: () => import('./alerts/director-alerts.page').then((m) => m.DirectorAlertsPage),
  },
  {
    path: 'periodos',
    title: 'Periodos académicos · EDUTRAK',
    loadComponent: () => import('./periods/periods.page').then((m) => m.PeriodsPage),
  },
  {
    path: 'horarios',
    title: 'Horarios · EDUTRAK',
    pathMatch: 'full',
    loadComponent: () => import('./schedules/schedules.page').then((m) => m.SchedulesPage),
  },
  {
    path: 'horarios/:groupId',
    title: 'Horario del grupo · EDUTRAK',
    loadComponent: () => import('./schedules/group-schedule.page').then((m) => m.GroupSchedulePage),
  },
  {
    path: 'grupos',
    title: 'Grupos · EDUTRAK',
    pathMatch: 'full',
    loadComponent: () => import('./groups/groups.page').then((m) => m.GroupsPage),
  },
  {
    path: 'grupos/:groupId',
    title: 'Detalle del grupo · EDUTRAK',
    loadComponent: () => import('./groups/group-detail.page').then((m) => m.GroupDetailPage),
    children: [
      { path: '', pathMatch: 'full', loadComponent: () => import('./groups/group-summary.page').then((m) => m.GroupSummaryPage) },
      { path: 'alumnos', loadComponent: () => import('./groups/group-students.page').then((m) => m.GroupStudentsPage) },
      // Sin frame en Figma: se resuelven con el sistema de diseño actual y solo con datos reales del detalle del grupo.
      ...['materias', 'profesores', 'asistencia', 'calificaciones', 'alertas'].map((tab) => ({
        path: tab,
        data: { tab },
        loadComponent: () => import('./groups/group-tab.page').then((m) => m.GroupTabPage),
      })),
    ],
  },
];
