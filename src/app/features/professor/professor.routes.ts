import { Routes } from '@angular/router';

/**
 * Rutas reales del módulo Profesor (Fase 4), hijas del shell `/profesor`. Heredan `authGuard`/`roleGuard`.
 * Los destinos del menú que aún no tienen pantalla conservan el marcador de la Fase 1.
 */
export const PROFESSOR_ROUTES: Routes = [
  {
    path: 'inicio',
    title: 'Inicio · EDUTRAK',
    loadComponent: () => import('./home/professor-home.page').then((m) => m.ProfessorHomePage),
  },
  {
    path: 'grupos',
    title: 'Mis grupos y materias · EDUTRAK',
    loadComponent: () => import('./groups/professor-groups.page').then((m) => m.ProfessorGroupsPage),
  },
  {
    path: 'asistencia',
    title: 'Asistencia · EDUTRAK',
    pathMatch: 'full',
    loadComponent: () => import('./attendance/attendance-select.page').then((m) => m.AttendanceSelectPage),
  },
  {
    path: 'asistencia/:sessionId',
    title: 'Asistencia activa · EDUTRAK',
    loadComponent: () => import('./attendance/attendance-active.page').then((m) => m.AttendanceActivePage),
  },
  {
    path: 'calificaciones',
    title: 'Calificaciones · EDUTRAK',
    pathMatch: 'full',
    loadComponent: () => import('./grades/grades-list.page').then((m) => m.GradesListPage),
  },
  {
    path: 'calificaciones/:assignmentId',
    title: 'Calificaciones de la materia · EDUTRAK',
    loadComponent: () => import('./grades/grades-detail.page').then((m) => m.GradesDetailPage),
  },
  {
    path: 'justificantes',
    title: 'Justificantes · EDUTRAK',
    loadComponent: () => import('./justifications/justifications.page').then((m) => m.JustificationsPage),
  },
  {
    path: 'horario',
    title: 'Horario · EDUTRAK',
    loadComponent: () => import('./schedule/professor-schedule.page').then((m) => m.ProfessorSchedulePage),
  },
];
