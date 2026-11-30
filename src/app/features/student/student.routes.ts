import { Routes } from '@angular/router';

/**
 * Rutas reales del módulo Alumno (Fase 6), hijas del shell `/alumno`. Heredan `authGuard`/`roleGuard`: solo el rol `alumno`
 * entra; el alcance (solo información propia) lo simulan los repositorios mock (en producción lo decide el backend).
 */
export const STUDENT_ROUTES: Routes = [
  { path: 'inicio', title: 'Inicio · EDUTRAK', loadComponent: () => import('./home/student-home.page').then((m) => m.StudentHomePage) },
  { path: 'horario', title: 'Horario · EDUTRAK', loadComponent: () => import('./schedule/student-schedule.page').then((m) => m.StudentSchedulePage) },
  { path: 'calificaciones', title: 'Mis calificaciones · EDUTRAK', loadComponent: () => import('./grades/student-grades.page').then((m) => m.StudentGradesPage) },
  { path: 'asistencia', title: 'Mi asistencia · EDUTRAK', loadComponent: () => import('./attendance/student-attendance.page').then((m) => m.StudentAttendancePage) },
  { path: 'justificantes', title: 'Justificantes · EDUTRAK', loadComponent: () => import('./justifications/student-justifications.page').then((m) => m.StudentJustificationsPage) },
];
