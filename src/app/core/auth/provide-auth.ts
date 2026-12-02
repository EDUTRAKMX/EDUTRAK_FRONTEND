import { EnvironmentProviders, Injector, inject, makeEnvironmentProviders } from '@angular/core';
import { APP_ENV } from '../config/app-config';
import { HttpAuthApi } from '../http/http-auth.api';
import { HttpSecurityApi } from '../http/http-security.api';
import { SECURITY_API } from '../security/security.api';
import { UnavailableSecurityApi } from '../security/unavailable-security.api';
import { MOCK_WIRING } from '../mock/mock-wiring';
import { AUTH_API, DEMO_ACCOUNT_HINTS } from './auth.api';
import { DemoSessionPersistence, NoSessionPersistence, SESSION_PERSISTENCE } from './session-persistence';

/**
 * Registro de la autenticación según `environment.mockAuth`.
 *  - mockAuth = true  (development / demo): API simulada, pista de sesión en sessionStorage y cuentas de ayuda en el login.
 *  - mockAuth = false (modo real / production): `HttpAuthApi` (cookie HttpOnly), sin persistencia ni cuentas de ayuda.
 */
export function provideAuth(): EnvironmentProviders {
  return makeEnvironmentProviders([
    {
      provide: AUTH_API,
      useFactory: () => {
        const env = inject(APP_ENV);
        if (env.mockAuth) {
          if (MOCK_WIRING.createAuthApi) return MOCK_WIRING.createAuthApi();
          throw new Error('Este build no incluye la autenticación simulada.');
        }
        // Modo real: autenticación contra la API Go. Nunca se sustituye por la simulada.
        return inject(Injector).get(HttpAuthApi);
      },
    },
    HttpAuthApi,
    HttpSecurityApi,
    {
      // Con `mockAuth` la seguridad avanzada se declara no disponible; en modo real siempre es la API Go.
      provide: SECURITY_API,
      useFactory: () => (inject(APP_ENV).mockAuth ? new UnavailableSecurityApi() : inject(Injector).get(HttpSecurityApi)),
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
