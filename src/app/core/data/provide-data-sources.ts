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
    throw new Error('Repositorios HTTP aún no implementados: este build no incluye repositorios simulados.');
  };
}

/**
 * Registra los repositorios según `environment.dataSource`.
 * Para conectar el backend: sustituir el `throw` de `mock` por la implementación HTTP de cada token.
 * Las pantallas nunca importan una implementación concreta, solo los tokens. Todas las implementaciones mock
 * comparten una única `MockDatabase`.
 */
export function provideDataSources(): EnvironmentProviders {
  const providers: Provider[] = [
    { provide: TERM_REPOSITORY, useFactory: mock('terms') },
    { provide: GROUP_REPOSITORY, useFactory: mock('groups') },
    { provide: SCHEDULE_REPOSITORY, useFactory: mock('schedules') },
    { provide: CATALOG_REPOSITORY, useFactory: mock('catalog') },
    { provide: DIRECTORY_REPOSITORY, useFactory: mock('directory') },
    { provide: ANALYTICS_REPOSITORY, useFactory: mock('analytics') },
    { provide: ATTENDANCE_REPOSITORY, useFactory: mock('attendance') },
    { provide: GRADES_REPOSITORY, useFactory: mock('grades') },
    { provide: JUSTIFICATION_REPOSITORY, useFactory: mock('justifications') },
    { provide: TUTORING_REPOSITORY, useFactory: mock('tutoring') },
    { provide: STUDENT_ATTENDANCE_REPOSITORY, useFactory: mock('studentAttendance') },
  ];
  // Herramientas DEMO (check-in simulado y NFC; sin endpoint): solo se registran si el build incluye los mocks. En una ejecución
  // real el token no existe y las pantallas ocultan esas herramientas (`inject(..., { optional: true })`).
  if (MOCK_WIRING.enabled) providers.push({ provide: ATTENDANCE_DEMO_TOOLS, useFactory: mock('attendanceDemo') });
  return makeEnvironmentProviders(providers);
}
