import type { AuthApi, DemoAccountHint } from '../auth/auth.api';

/** Tipos comunes de `mock-wiring.ts` (producción) y `mock-wiring.enabled.ts` (development/demo). Este archivo NO se sustituye por fileReplacements. */
export type MockRepositoryKey =
  | 'terms' | 'groups' | 'schedules' | 'catalog' | 'directory' | 'analytics' | 'attendance' | 'attendanceDemo'
  | 'grades' | 'justifications' | 'tutoring' | 'studentAttendance';

export interface MockWiring {
  readonly enabled: boolean;
  /** Autenticación simulada (solo con `environment.mockAuth`). */
  readonly createAuthApi: (() => AuthApi) | null;
  /** Cuentas de ayuda del login (credenciales FICTICIAS). */
  readonly accountHints: readonly DemoAccountHint[];
  /** Cargadores diferidos de las implementaciones mock de cada repositorio. */
  readonly repositories: Readonly<Partial<Record<MockRepositoryKey, () => Promise<new () => object>>>>;
}
