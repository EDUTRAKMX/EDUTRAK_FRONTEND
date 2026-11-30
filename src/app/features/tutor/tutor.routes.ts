import { Routes } from '@angular/router';

/**
 * Rutas reales del módulo Tutor (Fase 5), hijas del shell `/tutor`. Heredan `authGuard`/`roleGuard`: solo el rol
 * `tutor` entra; el alcance por grupo lo simulan los repositorios mock (en producción lo decide el backend).
 */
export const TUTOR_ROUTES: Routes = [
  {
    path: 'inicio',
    title: 'Inicio · EDUTRAK',
    loadComponent: () => import('./home/tutor-home.page').then((m) => m.TutorHomePage),
  },
  {
    path: 'alumnos',
    title: 'Mis alumnos · EDUTRAK',
    pathMatch: 'full',
    loadComponent: () => import('./students/tutor-students.page').then((m) => m.TutorStudentsPage),
  },
  {
    path: 'alumnos/:studentId',
    title: 'Detalle del alumno · EDUTRAK',
    loadComponent: () => import('./students/tutor-student-detail.page').then((m) => m.TutorStudentDetailPage),
  },
  {
    path: 'seguimientos',
    title: 'Seguimientos · EDUTRAK',
    loadComponent: () => import('./followups/tutor-followups.page').then((m) => m.TutorFollowupsPage),
  },
  {
    path: 'alertas',
    title: 'Alertas · EDUTRAK',
    pathMatch: 'full',
    loadComponent: () => import('./alerts/tutor-alerts.page').then((m) => m.TutorAlertsPage),
  },
  {
    path: 'alertas/:alertId',
    title: 'Detalle de alerta · EDUTRAK',
    loadComponent: () => import('./alerts/tutor-alert-detail.page').then((m) => m.TutorAlertDetailPage),
  },
  {
    path: 'estadisticas',
    title: 'Estadísticas · EDUTRAK',
    loadComponent: () => import('./stats/tutor-stats.page').then((m) => m.TutorStatsPage),
  },
  {
    path: 'justificantes',
    title: 'Justificantes · EDUTRAK',
    loadComponent: () => import('./justifications/tutor-justifications.page').then((m) => m.TutorJustificationsPage),
  },
];
