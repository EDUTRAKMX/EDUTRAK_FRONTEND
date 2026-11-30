import { DemoAccountHint } from '../auth/auth.api';
import { MOCK_ACCOUNTS } from './fixtures/users.fixture';
import { MockAuthApi } from './mock-auth.api';
import type { MockWiring } from './mock-wiring.types';

/**
 * CONEXIÓN DE LOS MOCKS (versión development/demo). Sustituye a `mock-wiring.ts` en esos builds mediante fileReplacements.
 * Los repositorios se importan de forma diferida (la semilla y los mocks quedan fuera del bundle inicial).
 */
export const MOCK_WIRING: MockWiring = {
  enabled: true,
  createAuthApi: () => new MockAuthApi(),
  accountHints: MOCK_ACCOUNTS.map(
    (a): DemoAccountHint => ({
      label: a.label,
      institutionalNumber: a.user.institutional_number,
      password: a.password,
      note: a.user.must_change_password ? 'Exige cambiar la contraseña al entrar' : undefined,
    }),
  ),
  repositories: {
    terms: () => import('./mock-term.repository').then((m) => m.MockTermRepository),
    groups: () => import('./mock-group.repository').then((m) => m.MockGroupRepository),
    schedules: () => import('./mock-schedule.repository').then((m) => m.MockScheduleRepository),
    catalog: () => import('./mock-catalog-directory.repositories').then((m) => m.MockCatalogRepository),
    directory: () => import('./mock-catalog-directory.repositories').then((m) => m.MockDirectoryRepository),
    analytics: () => import('./mock-analytics.repository').then((m) => m.MockAnalyticsRepository),
    attendance: () => import('./mock-attendance.repository').then((m) => m.MockAttendanceRepository),
    // Herramientas DEMO (check-in simulado y NFC): no existen en el contrato HTTP.
    attendanceDemo: () => import('./mock-attendance.repository').then((m) => m.MockAttendanceRepository),
    grades: () => import('./mock-grades.repository').then((m) => m.MockGradesRepository),
    justifications: () => import('./mock-justification.repository').then((m) => m.MockJustificationRepository),
    tutoring: () => import('./mock-tutoring.repository').then((m) => m.MockTutoringRepository),
    studentAttendance: () => import('./mock-student-attendance.repository').then((m) => m.MockStudentAttendanceRepository),
  },
};
