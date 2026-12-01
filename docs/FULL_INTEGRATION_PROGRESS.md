# Integración completa Angular ↔ Go ↔ PostgreSQL — progreso

> Ramas: frontend `feat/frontend-full-integration` (base `365ffb2`), backend `feat/backend-full-integration` (base `ebe4d6d`, incluye Fases 8 y 9.1).
> Sin operaciones de escritura en Git por parte de Claude. Este archivo permite retomar sin repetir bloques.

## Punto de continuación
**Integración terminada** (bloques 1–12) y **cierre definitivo** ejecutado (Asignaciones de tutores, Analytics, Alertas; QR; justificantes; periodos; interceptor; contraste; Windows). Auditoría sigue pendiente de decisión (ver `FULL_INTEGRATION_REPORT.md` §11). Estado final y resultados: `FULL_INTEGRATION_REPORT.md` y `REAL_INTEGRATION_TEST_REPORT.md`. Pendiente solo: las operaciones de Git del usuario y los puntos «no implementado / pendiente» del informe (destinos del Director sin pantalla, contraste de color de Figma, prueba con teléfono físico, producción).

## Hallazgos de la auditoría inicial (no repetir)
- El frontend ya está preparado: modelos `snake_case` idénticos al contrato (`shared/models`), repositorios como `InjectionToken` en `core/data/*.repository.ts`, `provideDataSources()` con `mock()` que lanza si `dataSource !== 'mock'`, `provideAuth()` igual, entornos `production` (http, sin mock), `development` y `demo` (mock con `fileReplacements` de `mock-wiring.enabled.ts`).
- `AuthResult`/`Session`/`AuthApi.refresh(refreshToken)` aún usan el refresh token en memoria (contrato anterior a la Fase 9.1): hay que migrarlos a cookie HttpOnly (`session_expires_at`).
- Piezas solo-mock a tratar explícitamente en modo real: `ATTENDANCE_DEMO_TOOLS` (opcional; ya se oculta), `AnalyticsRepository.uncontracted*` (HTTP devuelve `null`s), evidencias de justificantes (`EvidenceDraft` solo metadatos) y descarga demo `.txt`, `check-in-dialog` pega el contenido del QR (sin cámara), `DirectoryRepository` (ahora `GET /api/users`).
- Backend: 76 operaciones; rutas en `api/openapi.yaml`.

## Bloques
| # | Bloque | Estado |
|---|---|---|
| 1 | Auditoría inicial y entorno local | ☑ (`scripts/integration/` en el backend, `LOCAL_SETUP.md`) |
| 2 | Infraestructura HTTP | ☑ |
| 3 | Autenticación y sesiones | ☑ (escenario I 21/21 + vitest) |
| 4 | Repositorios académicos | ☑ (11 repos HTTP; matriz de contratos) |
| 5 | Director | ☑ salvo 4 destinos sin pantalla (ver informe); pestañas de grupo ☑ |
| 6 | Profesor y asistencia | ☑ (B, D, QR) |
| 7 | Alumno y QR | ☑ (cámara simulada; teléfono físico pendiente) |
| 8 | Justificantes y evidencias | ☑ (E, F) |
| 9 | Tutor y Analytics | ☑ (G, H) |
| 10 | Discrepancias | ☑ nuevas D-J1, D-T1, D-A1, D-N1, D-E1, D-I1, D-Q1; institucionales pendientes |
| 11 | Seguridad y pruebas integrales | ☑ (K, L, J, regresiones) |
| 12 | Documentación y entrega | ☑ |

## Cierre definitivo — bloques
| # | Bloque | Estado |
|---|---|---|
| C1 | Asignaciones de tutores / Analytics / Alertas (reales) | ☑ escenario M |
| C2 | Auditoría | ✘ decisión pendiente |
| C3 | Rotación del QR con cierre externo | ☑ escenario N |
| C4 | Justificantes sin N+1 | ☑ vitest + escenarios E/F |
| C5 | Varios periodos activos | ☑ |
| C6 | Interceptor / concurrencia | ☑ vitest |
| C7 | Contraste | ☑ tokens + axe |
| C8 | Windows (.ps1, guardas) | ☑ |
| C9 | Regresión final y documentación | ver informe de pruebas |
