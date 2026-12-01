# Integración completa Angular ↔ Go ↔ PostgreSQL — informe

> Ramas: frontend `feat/frontend-full-integration` (base `365ffb2`), backend `feat/backend-full-integration` (base `ebe4d6d`, con las Fases 8 y 9.1). Sin operaciones de escritura en Git por parte de Claude. Evidencia detallada: `REAL_INTEGRATION_TEST_REPORT.md`; contratos: `API_CONTRACT_MATRIX.md`; arranque: `LOCAL_SETUP.md`; producción: `PRODUCTION_DEPLOYMENT_REQUIREMENTS.md`; seguimiento: `FULL_INTEGRATION_PROGRESS.md`.

## 1. Estado general
Los cuatro roles trabajan con la **misma base PostgreSQL** a través de la API Go desde Angular, en Chromium real con HTTPS local. Autenticación con cookie `HttpOnly`, access token en memoria, restauración tras recargar, logout, múltiples pestañas, CSRF, QR con cámara (simulada), evidencias privadas, seguimientos, alertas y persistencia tras reiniciar API y base. **Backend: sin cambios de código Go** (solo scripts locales de integración): no se encontró ningún defecto ni contrato faltante que lo exigiera.

| Clasificación | Contenido |
|---|---|
| **Implementado y verificado (navegador real + PostgreSQL)** | login/refresh/logout/me/cambio obligatorio; los 4 roles; periodos (con varios activos), grupos, asignaciones, horarios; calificaciones; asistencia manual y por QR con cámara simulada y negativos (token, red, tolerancia); justificantes Alumno→Tutor→Profesor con PDF real y descarga autorizada; seguimientos append-only; alertas y analytics; persistencia; autorización negativa |
| **Implementado, no verificado físicamente** | escáner QR con teléfono real (solo cámara simulada de Chromium); cookie `Secure` con dominio y TLS de producción |
| **Pendiente por limitación del entorno** | validación con navegadores distintos de Chromium; carga/rendimiento; GitHub Actions sobre estos cambios |
| **Pendiente por decisión institucional** | promedio, estado y «al corriente» (hoy «—» en modo real); umbrales de alertas del MVP; evidencia obligatoria; colores con contraste insuficiente (Figma) |
| **Fuera del alcance** | NFC; interfaz de ADMIN; despliegue en AWS; cambios de infraestructura |

## 2. Arquitectura final (frontend)
- `core/http/`: `ApiClient` (URL base, parámetros, timeout, errores → `ApiError`, multipart, blobs), `api.interceptor.ts` (solo `/api/` del origen configurado: Bearer, o `X-EduTrak-Client` + credenciales en login/refresh/logout; ante 401 **una** renovación coordinada y **un** reintento; nunca reintenta errores de red), `HttpAuthApi` (`AuthApi` real), `error-mapper`, contextos (`COOKIE_AUTH_REQUEST`, `NO_SESSION_RETRY`, `RETRIED_AFTER_REFRESH`) y `repositories/*.http.ts` (11 repositorios, cargados de forma diferida).
- `core/auth/auth.service.ts`: un refresh en vuelo por pestaña, Web Locks entre pestañas (con respaldo: reintento único con espera aleatoria), `BroadcastChannel` sin tokens, **contador de generación** que descarta respuestas tardías tras logout/login, temporizador de renovación y de expiración absoluta (`session_expires_at`), logout que limpia el estado local **antes** de avisar al servidor y, si no hay conexión, informa sin restaurar la sesión.
- `provideDataSources()`: `source()` elige `http` o `mock` por `environment.dataSource`; en `http` una respuesta fallida se propaga, **nunca** se sustituye por datos simulados. `provideAuth()` igual (`HttpAuthApi` cuando `mockAuth: false`).
- Entornos: `production` (http, sin mocks), `development` y `demo` (mocks), **`local`** (integración real; build sin mocks, `proxy.conf.json`, `npm run start:local` con HTTPS).
- Escáner QR: `shared/components/qr-scanner` (`getUserMedia`, `BarcodeDetector` nativo o jsQR con import diferido, detiene todos los `MediaStreamTrack` al cerrar/cambiar de ruta/ocultar la pestaña, errores de permiso/sin cámara/en uso/sin soporte).

## 3. Dependencias nuevas
| Paquete | Uso | Licencia | Justificación |
|---|---|---|---|
| `jsqr@1.4.0` (producción) | decodificar QR cuando el navegador no tiene `BarcodeDetector` | Apache-2.0 | sin dependencias, pura JS, publicada en 2025, cargada de forma diferida (`import('jsqr')`); alternativas descartadas: `qr-scanner` (sin versión desde 2022), `@zxing/browser` (5.8 MB) |
| `@axe-core/playwright@4.11.0` (desarrollo) | accesibilidad automatizada | MPL-2.0 | solo pruebas |
Sin actualizaciones masivas. `npm audit`: 0 vulnerabilidades.

## 4. Tamaño del bundle (initial)
| | Antes (Fase 7) | Después |
|---|---|---|
| Producción, inicial sin comprimir | 367.90 kB | **380.24 kB** (+12.34 kB: infraestructura HTTP, `AuthService`, interceptor, `HttpAuthApi`) |
| Producción, transferencia estimada | — | 97.56 kB |
| Demo, inicial | — | 386.00 kB |
Presupuesto de advertencia: 600 kB (sin cambios). jsQR y los repositorios HTTP son chunks diferidos. El artefacto de producción **no** contiene `MockDatabase`, `MockAuthApi`, cuentas ni contraseñas demo, semillas ni `mock-access` (verificado con búsqueda de literales; el build demo sí los contiene, como control).

## 5. Pruebas
Frontend: Vitest 24/24 · demo e2e 1084/1084 · integración real 186 comprobaciones aprobadas (25 + 21 + 95 + 18 + 8 + 19) + 19 pantallas con hallazgos de contraste (ver informe de pruebas). Backend: sin cambios de Go; ver §6 y el informe de validación del backend (Fase 9.1) para la línea base (999 pruebas).

## 6. Backend
Sin cambios de código Go ni migraciones nuevas (13 migraciones, incluida la 0013). Añadido: `scripts/integration/` (entorno local reproducible). Resultado de la validación final en la sección «Validación del backend» al final de este documento.

## 7. Discrepancias D-01…D-26 y nuevas
Las resueltas por el backend en las Fases 8 y 9.1 (D-05 directorio, D-12 periodos, autenticación) están **consumidas** en `academic.http.ts`/`HttpAuthApi`. Las decisiones institucionales pendientes (D-02, D-09, D-13, D-15, D-16, D-18, D-19, D-26) **no** se implementaron y no bloquean. Nuevas de esta integración: D-J1, D-T1, D-A1, D-N1, D-E1, D-I1, D-Q1 (ver `API_CONTRACT_MATRIX.md`). **No se declara que todas estén resueltas.**

## 8. Pantallas y alcance funcional
Director, Profesor, Tutor y Alumno: todas las pantallas existentes cargan con datos reales (25 recorridas) y las operaciones de escritura existentes se ejercitaron (UI o API según el escenario). **Implementado en esta etapa sin frame en Figma (sistema de diseño actual, solo datos reales):** las cinco pestañas del detalle de grupo del Director —Materias, Profesores, Asistencia, Calificaciones y Alertas— (`features/director/groups/group-tab.page.ts`; verificadas en el escenario H). **Cierre (etapa final):** «Asignaciones de tutores», «Analytics» y «Alertas» del Director **ya están implementados** con datos reales (sistema de diseño actual, sin frames de Figma; extensiones coherentes de las pantallas de Grupos/Tutor). «Auditoría» **NO se implementa** (ver §11). Análisis para la siguiente etapa: **Analytics y Alertas del Director sí tienen contrato** (`GET /api/analytics/overview|groups/{id}|alerts`) y componentes reutilizables, por lo que son implementables; «Asignaciones de tutores» tiene contrato (`PUT /api/academic/groups/{id}/tutor`, ya usado en la pantalla de grupos) pero no hay vista agregada diseñada; **«Auditoría» no tiene endpoint de lectura** en el backend (solo escritura interna de eventos) y requiere un contrato nuevo. El ADMIN no tiene interfaz. Los indicadores sin definición institucional se muestran «—» en modo real.

## 9. Riesgos y limitaciones
Ver `REAL_INTEGRATION_TEST_REPORT.md` §4, §7, §8 y `PRODUCTION_DEPLOYMENT_REQUIREMENTS.md`. Los más relevantes: la infraestructura actual no tiene HTTPS ni mismo origen y no define `AUTH_ALLOWED_ORIGINS` (la API de producción no arrancaría); contraste de color de los tokens de Figma; escáner sin prueba en teléfono físico; el limitador de login es por nodo.

## 10. Validación del backend (sin cambios de Go)
Ejecutada con PostgreSQL 16 desechable (contenedor propio, base `edutrak_test`): `go vet ./...` exit 0 · `go build ./...` exit 0 · `go test ./... -count=1 -coverprofile` **exit 0** (27 paquetes `ok`, 0 fallos; cobertura de sentencias **45.27 %**, 2659/5874, idéntica a la Fase 9.1) · `go test ./... -race` **exit 1 únicamente por el bloqueo de Windows** del ejecutable de `internal/justifications/application` (`open …pplication.test.exe: El proceso no tiene acceso al archivo porque está siendo utilizado`; los otros 26 paquetes `ok`, sin `DATA RACE`); ese paquete ejecutado aparte con `-race`: **43 pruebas, exit 0** · `git diff --check` exit 0 · migraciones (0001–0013) aplicadas por `scripts/integration/api.sh` y `seed`/`seed demo` ejecutados sobre la base de integración. No se afirma que GitHub Actions o Linux CI hayan pasado.

## 11. Cierre definitivo (etapa final)
**Destinos del Director:** Asignaciones de tutores ✔ · Analytics ✔ · Alertas ✔ · Auditoría ✘ (marcador «Aún no disponible»).
**Auditoría — decisión pendiente (no se inventó nada):** `internal/audit` solo registra eventos (`audit_logs`, puerto `Recorder`; sin endpoints de lectura) y ningún requisito autoriza al Director a leerlos. Para implementarla se necesita decidir: qué eventos puede ver el Director, qué campos (el `detail` puede contener identificadores y datos personales), filtros, paginación, retención y política de PII. Con esa decisión basta un `GET /api/audit/events` paginado de solo lectura (arquitectura hexagonal, OpenAPI, pruebas de autorización) y una pantalla.
**Contratos:** ninguno nuevo ni modificado; backend sin cambios de Go.
**Rotación del QR:** al recibir 409 `session_closed` (o 403/404) del backend la rotación se detiene, se informa «La sesión de asistencia ya fue cerrada» y se recarga el estado; un fallo de red NO se confunde con un cierre (aviso «sin conexión», reintento con espera 2→15 s y recuperación automática); al destruir la pantalla se limpian temporizador y petición. Verificado en navegador real (escenario N).
**Justificantes (D-J1):** sin N+1; detalle bajo demanda (ver `API_CONTRACT_MATRIX.md`).
**Varios periodos activos:** el backend los permite y el frontend no impone uno. Pantallas de Alumno (inicio/horario/asistencia) y Horario incluyen **todos** los periodos activos (etiqueta «N periodos activos»); Profesor ya los consideraba. «Más reciente» es solo el valor por defecto de presentación (`getActive`, filtros del Director, periodo por defecto de Analytics/Alertas). Las escrituras usan siempre el periodo del grupo/asignación (el backend responde 409 `term_closed` si está cerrado).
**Interceptor:** una escritura (POST/PATCH/PUT/DELETE) con 401 solo se reintenta si trae `WWW-Authenticate: Bearer` (lo emite únicamente el middleware de autenticación, que rechaza **antes** de ejecutar el caso de uso). Lecturas: un reintento. Errores de red/timeout y 403: nunca. Respuestas tardías tras logout/login se descartan por generación (prueba nueva). El canal entre pestañas no transporta tokens; no hay almacenamiento web de tokens.
**Accesibilidad:** nueva variante semántica `--color-primary-strong #027a61` (5.30:1 sobre blanco y 4.98:1 sobre canvas; texto blanco sobre ella 5.30:1) para texto verde pequeño y botones con texto blanco (antes `#029a7b`, 3.55:1); `--color-period-fg` `#208a63`→`#1a6b4c` (3.71→5.56:1); se eliminó `opacity-80` en el texto de las franjas de horario. El verde de marca original se conserva en rellenos grandes, bordes e iconos. Resultado axe: ver `REAL_INTEGRATION_TEST_REPORT.md` §7. axe **no** acredita WCAG completo.
**Windows:** `scripts/integration/*.ps1` (backend) y guardas contra producción; ver `LOCAL_SETUP.md`.
