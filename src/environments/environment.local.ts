import { AppEnvironment } from './environment.model';

/**
 * Integración LOCAL real: Angular → API Go → PostgreSQL. Sin mocks ni autenticación simulada (el build tampoco incluye los mocks:
 * no sustituye `mock-wiring.ts`). La API se alcanza por rutas relativas `/api/...` (proxy de `ng serve`, ver `proxy.conf.json`),
 * es decir, bajo el mismo origen, como en producción detrás de NGINX.
 */
export const environment: AppEnvironment = {
  production: false,
  demoMode: false,
  dataSource: 'http',
  mockAuth: false,
  apiBaseUrl: '',
};
