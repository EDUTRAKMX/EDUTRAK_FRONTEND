# EDUTRAK — Plan técnico de integración HTTP (frontend ↔ backend Go)

> **ACTUALIZACIÓN (integración completa):** este plan es **histórico**. La infraestructura HTTP, la autenticación por cookie y los 11 repositorios HTTP están implementados y verificados con el backend real. Vigente: `API_CONTRACT_MATRIX.md`, `FULL_INTEGRATION_REPORT.md` y `LOCAL_SETUP.md`.


> Fase 7 (hardening). **Es un plan: no se implementó ninguna solicitud HTTP.** Requiere autorización antes de comenzar. Referencias: `docs/BACKEND_CONTRACT_GAP_ANALYSIS.md`, `EDUTRAK BACK/docs/FRONTEND_INTEGRATION.md` y `api/openapi.yaml`.

## 1. Estado de partida (verificado en esta fase)
- Cada pantalla depende de un `InjectionToken` de repositorio (`core/data/*.repository.ts`) y de `AUTH_API`; ninguna importa un mock.
- `provideDataSources()` y `provideAuth()` ya centralizan el cableado. Un build `production` **no contiene mocks, semilla ni credenciales demo** (`core/mock/mock-wiring.ts` es un stub; `development`/`demo` lo sustituyen por `mock-wiring.enabled.ts` con `fileReplacements`). En production resolver un repositorio lanza un error explícito; nunca hay datos simulados de respaldo.
- `provideHttpClient(withFetch())` ya está registrado sin uso.
- `APP_ENV.apiBaseUrl` existe (vacío en production).

## 2. Arquitectura propuesta

```
core/http/
  api-client.ts            // envoltura mínima de HttpClient: base URL, JSON, errores → ApiError
  auth.interceptor.ts      // añade Authorization: Bearer <access> (solo a apiBaseUrl)
  refresh.interceptor.ts   // 401 → UNA renovación compartida → reintento seguro (solo lecturas)
  error.mapper.ts          // {error:{code,message,request_id}} → ApiError (ya existe el tipo)
  dto/                     // tipos de transporte (snake_case del backend) por módulo
  mappers/                 // DTO → modelos del frontend (cuando difieran)
core/http-data/            // implementaciones HTTP de cada repositorio (HttpTermRepository, …)
```
- **Sustitución de mocks:** en `provide-data-sources.ts`, el `throw` de `mock()` se reemplaza por la clase HTTP del token cuando `environment.dataSource === 'http'`. Los mocks siguen disponibles solo en `development`/`demo` (cableado por `mock-wiring.enabled.ts`).
- **Configuración:** `environment.apiBaseUrl` por entorno (producción por variable de despliegue o archivo de configuración servido en tiempo de arranque, **sin credenciales**).
- **DTO y mapeadores:** los modelos actuales ya siguen los nombres del OpenAPI (`student_id`, `followup_date`…); los mapeadores solo hacen falta donde el frontend añade campos de UI (`Justification.student`, `TutoringStudent`) o compone respuestas.

## 3. Autenticación (primer hito)
1. `HttpAuthApi` implementa `AuthApi`: `login` → `POST /api/auth/login`, `me` → `GET /api/auth/me`, `logout`, `changePassword`, `refresh`.
2. **Tokens:** el *access token* solo en memoria (señal de `SessionStore`); **nunca** en `localStorage` ni `sessionStorage`. El *refresh token* debe tratarse según lo que defina el backend: lo seguro es una cookie `HttpOnly; Secure; SameSite` (si el backend la emite, `withCredentials: true` y CORS con `Access-Control-Allow-Credentials` y origen explícito). **Decisión pendiente con el backend:** hoy el contrato devuelve el refresh en el cuerpo; guardarlo en almacenamiento web es inseguro y no se propone. Si no se cambia, mantenerlo solo en memoria y aceptar el cierre de sesión al recargar, o implementar la cookie en el backend.
3. **Restauración al recargar:** con cookie `HttpOnly`, un `refresh` al arrancar (`provideAppInitializer`) reemplaza a la «pista de sesión» demo (`DemoSessionPersistence`, que desaparece de production).
4. **Interceptor de renovación:** ante 401 con token expirado, una única solicitud de `refresh` compartida (`shareReplay`) para todas las llamadas concurrentes; si falla → cierre de sesión local y redirección a `/login?motivo=expirada`. Un 403 *no* renueva ni cierra sesión (autorización por relación): se informa al usuario y se recarga la lista (ver `FRONTEND_INTEGRATION.md` §6).
5. **Reintentos:** solo para lecturas idempotentes tras la renovación. **Nunca** reintentar automáticamente POST/PATCH/PUT (calificaciones, asistencia, justificantes, seguimientos) para no duplicar escrituras.
6. `must_change_password` → el guard existente redirige a `/cambiar-contrasena`; el backend responde `403 password_change_required` a las demás rutas.

## 4. Orden incremental de implementación

| # | Hito | Contenido | Dependencias | Bloqueos (ver gap analysis) |
|---|---|---|---|---|
| 0 | Base | `ApiClient`, interceptores, mapeo de errores, configuración por entorno | — | CORS y política de refresh |
| 1 | Identity | `HttpAuthApi`, sesión en memoria, guards | 0 | Decisión del refresh token |
| 2 | Periodo/Academic de lectura | Términos (**D-12**), grupos, asignaciones, horarios, catálogo | 1 | D-12 (periodo en el shell) |
| 3 | Director (gestión) | Crear/activar/cerrar periodos, grupos, tutor, inscripciones, franjas | 2 | D-05 (listado de usuarios) |
| 4 | Profesor | Asistencia (sesiones, QR, manual, cierre), calificaciones | 2 | — |
| 5 | Alumno | Historial, calificaciones, check-in, solicitud (multipart) y evidencia | 4 | D-23 (red institucional en pruebas) |
| 6 | Justificantes de punta a punta | Decisiones de tutor/profesor, descarga privada de evidencia | 5 | — |
| 7 | Tutor y Analytics | Tutoring, alertas, recálculo, estadísticas | 4, 6 | D-14…D-18 |
| 8 | Hardening de integración | Pruebas de integración, auditoría de errores y de seguridad | todos | — |

Cada hito = una rama y un PR independientes (`feat/http-identity`, `feat/http-academic-read`, `feat/http-director`, `feat/http-professor`, `feat/http-student`, `feat/http-tutor`), cada uno con su batería de pruebas contra el backend en un entorno de pruebas.

## 5. Reglas transversales
- **Errores:** `ApiError(status, code, message)` ya existe; el mapeador reutiliza los mismos códigos que hoy emulan los mocks (`grade_exists`, `justification_finalized`, `qr_expired`…). Los textos de usuario ya viven en los modelos (`*_ERROR_TEXT`).
- **Paginación:** solo seguimientos y alertas (`limit` ≤ 200). El frontend ya usa `listAllAlerts`; para seguimientos paginar con `offset`.
- **Multipart:** `POST /api/justifications` con `FormData`: primero `attendance_record_id` y `reason`, después hasta 5 archivos `evidence` (PDF/JPG/PNG ≤ 10 MiB). No fijar `Content-Type` (el navegador agrega el boundary). Validar tipo/tamaño en el cliente solo como ayuda; decide el backend (415/413/422).
- **Descarga de evidencia:** `fetch` con `Authorization`, `blob()`, `URL.createObjectURL` y **liberar** con `revokeObjectURL`; nunca `<a href>` ni `<img src>`. No guardar el blob en almacenamiento persistente.
- **Check-in QR:** `POST /attendance/sessions/{id}/check-in` con `{token}`; el cliente nunca envía IP, estado ni hora. Se reemplaza el pegado manual por un lector de cámara (`BarcodeDetector` o librería) en una fase aparte; se maneja `network_not_allowed` con un mensaje específico.
- **Consistencia tras mutaciones:** recargar la fuente (patrón actual `loadable().reload()`); evitar actualizaciones optimistas en operaciones con reglas de servidor (aprobar, cerrar, recalcular).
- **Prevención de duplicados:** los formularios ya deshabilitan el envío mientras `busy`; se mantiene y se añade cancelación (`takeUntilDestroyed`/`AbortSignal`) al salir de la pantalla. Timeouts por solicitud (p. ej. 15 s lecturas, 30 s multipart).
- **Cambios de relación en vivo:** tolerar 403/404 en pantallas que antes funcionaban y refrescar (los componentes ya muestran estados de «sin acceso»).
- **Estados de carga, vacío y error:** ya existen en todas las pantallas; añadir distinción «sin conexión» y reintento.

## 6. Cambios requeridos fuera de Angular (Go)
Listado de usuarios para DIRECTOR (D-05); periodo activo accesible a todos los roles (D-12); decisión sobre cookie `HttpOnly` para el refresh; (opcionales) acuse/resolución de alertas, severidad, edición de horarios, campos de seguimiento, número legible de solicitud, endpoint masivo de asistencia. Ninguno se asume resuelto.

## 7. Pruebas de integración y criterios de aceptación
- Reutilizar los guiones Playwright de `scripts/e2e/` (ver `docs/FRONTEND_VALIDATION_REPORT.md`) contra un backend de pruebas: mismos escenarios A–H, ahora con datos reales; las comprobaciones que dependen del mock (semilla fija) se parametrizan.
- Pruebas de contrato: validar respuestas reales contra `openapi.yaml` (esquema) en CI.
- **Aceptación por hito:** (1) sin llamadas a mocks en `production`; (2) 401/403/409/422 manejados con mensajes claros; (3) sin tokens ni evidencias en almacenamiento persistente; (4) regresión de las suites anteriores en verde con el backend; (5) sin aumentos del presupuesto de bundle.

## 8. Estrategia de sustitución de mocks
1. Mantener `mock-wiring.enabled.ts` solo en `development`/`demo` (siguen siendo útiles para diseño y pruebas sin backend).
2. En cada hito, registrar el repositorio HTTP para `environment.dataSource === 'http'`.
3. Retirar los repositorios mock de un módulo solo cuando su equivalente HTTP esté probado y no haya dependencias cruzadas (p. ej. Analytics del Director usa los mismos hechos que Tutor).
4. Las herramientas DEMO (check-in simulado, NFC, pegado de QR) permanecen aisladas y desaparecen de `production` por construcción.
