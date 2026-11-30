import type { MockWiring } from './mock-wiring.types';

/**
 * CONEXIÓN DE LOS MOCKS (versión de PRODUCCIÓN: desactivada).
 *
 * Este archivo es el que se compila por defecto (build `production`). No importa ningún mock, semilla ni credencial demo, de modo
 * que el artefacto de producción no los contiene. Los builds `development` y `demo` lo SUSTITUYEN (fileReplacements de angular.json)
 * por `mock-wiring.enabled.ts`, que expone la misma interfaz con los mocks reales. Ambos archivos deben mantener la misma firma.
 */
export const MOCK_WIRING: MockWiring = { enabled: false, createAuthApi: null, accountHints: [], repositories: {} };
