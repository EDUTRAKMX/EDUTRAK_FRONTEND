import { EnvironmentProviders, Injector, Provider, inject, makeEnvironmentProviders } from '@angular/core';
import { APP_ENV } from '../config/app-config';
import { MOCK_WIRING } from '../mock/mock-wiring';
import type { MockRepositoryKey } from '../mock/mock-wiring.types';
import { ANALYTICS_REPOSITORY } from './analytics.repository';
import { ATTENDANCE_DEMO_TOOLS, ATTENDANCE_REPOSITORY } from './attendance.repository';
import { CATALOG_REPOSITORY } from './catalog.repository';
import { DIRECTORY_REPOSITORY } from './directory.repository';
import { GRADES_REPOSITORY } from './grades.repository';
import { GROUP_REPOSITORY } from './group.repository';
import { JUSTIFICATION_REPOSITORY } from './justification.repository';
import { lazyRepository } from './lazy-repository';
import { SCHEDULE_REPOSITORY } from './schedule.repository';
import { STUDENT_ATTENDANCE_REPOSITORY } from './student-attendance.repository';
import { TERM_REPOSITORY } from './term.repository';
import { TUTORING_REPOSITORY } from './tutoring.repository';

/**
 * Crea la implementación mock (importada de forma diferida) si `dataSource` es `mock` Y el build incluye los mocks
 * (`MOCK_WIRING`, ver `core/mock/mock-wiring.ts`); en cualquier otro caso falla con un mensaje explícito. Nunca se sustituye un
 * error por datos simulados. En `production` los mocks ni siquiera forman parte del artefacto.
 */
function mock<T extends object>(key: MockRepositoryKey): () => T {
  return () => {
    const injector = inject(Injector);
    const load = MOCK_WIRING.repositories[key];
    if (inject(APP_ENV).dataSource === 'mock' && load) return lazyRepository(injector, load as () => Promise<new () => T>);
    throw new Error('Este build no incluye repositorios simulados: configura dataSource=http.');
  };
}

/**
 * Repositorio REAL (API Go + PostgreSQL), importado de forma diferida. Con `dataSource: 'http'` es la ÚNICA fuente: una respuesta
 * fallida se propaga como `ApiError`; jamás se sustituye por datos simulados.
 */
function http<T extends object>(load: () => Promise<new () => T>): () => T {
  return () => lazyRepository(inject(Injector), load);
}

/** Elige la implementación según `environment.dataSource`. */
function source<T extends object>(key: MockRepositoryKey, load: () => Promise<new () => T>): () => T {
  return () => (inject(APP_ENV).dataSource === 'http' ? http(load)() : mock<T>(key)());
}

/**
 * Registra los repositorios según `environment.dataSource` (`http` = API Go real; `mock` = demostración).
 * Las pantallas nunca importan una implementación concreta, solo los tokens. Todas las implementaciones mock
 * comparten una única `MockDatabase`.
 */
export function provideDataSources(): EnvironmentProviders {
  const providers: Provider[] = [
    { provide: TERM_REPOSITORY, useFactory: source('terms', () => import('../http/repositories/academic.http').then((m) => m.HttpTermRepository)) },
    { provide: GROUP_REPOSITORY, useFactory: source('groups', () => import('../http/repositories/academic.http').then((m) => m.HttpGroupRepository)) },
    { provide: SCHEDULE_REPOSITORY, useFactory: source('schedules', () => import('../http/repositories/academic.http').then((m) => m.HttpScheduleRepository)) },
    { provide: CATALOG_REPOSITORY, useFactory: source('catalog', () => import('../http/repositories/academic.http').then((m) => m.HttpCatalogRepository)) },
    { provide: DIRECTORY_REPOSITORY, useFactory: source('directory', () => import('../http/repositories/academic.http').then((m) => m.HttpDirectoryRepository)) },
    { provide: ANALYTICS_REPOSITORY, useFactory: source('analytics', () => import('../http/repositories/tutoring-analytics.http').then((m) => m.HttpAnalyticsRepository)) },
    { provide: ATTENDANCE_REPOSITORY, useFactory: source('attendance', () => import('../http/repositories/attendance.http').then((m) => m.HttpAttendanceRepository)) },
    { provide: GRADES_REPOSITORY, useFactory: source('grades', () => import('../http/repositories/grades.http').then((m) => m.HttpGradesRepository)) },
    { provide: JUSTIFICATION_REPOSITORY, useFactory: source('justifications', () => import('../http/repositories/justifications.http').then((m) => m.HttpJustificationRepository)) },
    { provide: TUTORING_REPOSITORY, useFactory: source('tutoring', () => import('../http/repositories/tutoring-analytics.http').then((m) => m.HttpTutoringRepository)) },
    { provide: STUDENT_ATTENDANCE_REPOSITORY, useFactory: source('studentAttendance', () => import('../http/repositories/attendance.http').then((m) => m.HttpStudentAttendanceRepository)) },
  ];
  // Herramientas DEMO (check-in simulado y NFC; sin endpoint): solo se registran si el build incluye los mocks. En una ejecución
  // real el token no existe y las pantallas ocultan esas herramientas (`inject(..., { optional: true })`).
  if (MOCK_WIRING.enabled) providers.push({ provide: ATTENDANCE_DEMO_TOOLS, useFactory: mock('attendanceDemo') });
  return makeEnvironmentProviders(providers);
}
