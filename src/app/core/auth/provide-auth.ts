import { EnvironmentProviders, inject, makeEnvironmentProviders } from '@angular/core';
import { APP_ENV } from '../config/app-config';
import { MOCK_WIRING } from '../mock/mock-wiring';
import { AUTH_API, DEMO_ACCOUNT_HINTS } from './auth.api';
import { DemoSessionPersistence, NoSessionPersistence, SESSION_PERSISTENCE } from './session-persistence';

/**
 * Registro de la autenticación según `environment.mockAuth`.
 *  - mockAuth = true  (development / demo): API simulada, pista de sesión en sessionStorage y cuentas de ayuda en el login.
 *  - mockAuth = false (production): sin persistencia ni cuentas de ayuda. La API HTTP aún no existe, así que
 *    resolverla falla con un mensaje explícito. Para conectar el backend, sustituir ese `throw` por `HttpAuthApi`.
 */
export function provideAuth(): EnvironmentProviders {
  return makeEnvironmentProviders([
    {
      provide: AUTH_API,
      useFactory: () => {
        const env = inject(APP_ENV);
        if (env.mockAuth && MOCK_WIRING.createAuthApi) return MOCK_WIRING.createAuthApi();
        throw new Error('Autenticación HTTP aún no implementada: este build no incluye la autenticación simulada.');
      },
    },
    {
      provide: SESSION_PERSISTENCE,
      useFactory: () => (inject(APP_ENV).mockAuth ? new DemoSessionPersistence() : new NoSessionPersistence()),
    },
    {
      provide: DEMO_ACCOUNT_HINTS,
      useFactory: () => (inject(APP_ENV).mockAuth ? MOCK_WIRING.accountHints : []),
    },
  ]);
}
