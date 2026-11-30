# EDUTRAK — Informe de validación del frontend (Fase 7)

> Todas las ejecuciones con `NG_CLI_ANALYTICS=false`. Servidor de pruebas: `ng serve` (build **development**, con mocks) en `http://localhost:4200`; reloj de las suites fijado en lunes 2026-11-23 16:40 (el QR usa reloj instalado + `runFor`). **Las suites Playwright son verificaciones funcionales en navegador real: no son pruebas unitarias ni miden cobertura de código.** Reproducción: `npm start` en una terminal y `npm run e2e:auth|director|professor|tutor|student|hardening` en otra (guiones en `scripts/e2e/`; salidas e imágenes en `.design-reference/phase7/e2e/`, ignorado por Git). Requisito: `npx playwright install chromium`.

## 1. Comandos y resultados

| Comando | Código | Resultado |
|---|---:|---|
| `npm run build` (inicio de la fase, sin cambios) | 0 | Initial total 579.64 kB |
| `npm run build` (final) | 0 | Initial total **367.90 kB** (main 326.65 kB + CSS 41.2 kB), transferencia 94.20 kB; sin advertencias |
| `npx ng build -c demo` (final) | 0 | Initial total **376.34 kB**; sin advertencias |
| `npx ng test --watch=false` (final) | 0 | 2 archivos, **11/11 pruebas** (2 existentes de `app.spec.ts` + 9 de la especificación de integridad de la semilla añadida en esta fase) |
| `npm audit --json` / `npm audit --omit=dev --json` | 0 / 0 | 0 vulnerabilidades (info 0, low 0, moderate 0, high 0, critical 0) |
| `npm ls --all` | 0 | sin paquetes inválidos, extraños ni faltantes |
| `npm run audit:imports` (`scripts/audit-imports.mjs`) | 0 | 179 archivos, 0 ciclos, 0 huérfanos, 6 `any` (todos `$any($event.target)` en plantillas) |
| Lint | — | no está configurado en el proyecto (no se ejecutó) |

Los builds se ejecutaron de forma **secuencial** y con el servidor detenido; `ng test` incluye el build de pruebas.

## 2. Regresiones por rol (después de los cambios de la fase)

| Suite | Referencia Fase 6 | Resultado Fase 7 | Notas |
|---|---:|---:|---|
| Autenticación (`scripts/e2e/auth.mjs`) | 191 | **191/191** | |
| Director (`director.mjs`) | 155 | **155/155** | La primera ejecución dio 154/155: la suite esperaba el texto «Pantalla pendiente» del marcador; el texto cambió **intencionalmente** (H-05) y se actualizó la expectativa a «Aún no disponible». Otra ejecución intermedia dio 144/155 por un reinicio del servidor de desarrollo provocado al editar `package.json` durante la corrida (no es un defecto). Además, el escenario «periodos móvil» falló de forma intermitente: el selector `[role=dialog]` coincidía con el diálogo del menú móvil, que está cerrado (`inert`, fuera de pantalla) pero Playwright lo considera visible; se corrigió el **selector** a `[role=dialog]:not([inert]):visible` (no la expectativa). |
| Profesor (`professor.mjs`) | 208 | **208/208** | |
| Tutor (`tutor.mjs`) | 257 | **257/257** | En una corrida, la primera comprobación falló por temporización (900 ms); el escenario repetido dio 18/18 y se añadió una espera explícita al selector (corrección de temporización, no de expectativa). |
| Alumno (`student.mjs`) | 235 | **235/235** | Incluye los escenarios A–H |
| **Total** | **1046** | **1046/1046** | Mismo número: no se añadieron ni quitaron comprobaciones en las suites existentes |
| Regresión de defectos de la fase (`hardening.mjs`, nuevo) | — | **38/38** | |

Consola: 0 errores/advertencias en todas las suites. Se recuerda que `student.mjs` contiene dos escenarios de QR con reloj instalado (B1 y B2).

> Reejecución final tras el último cambio (`styles.css`: `@source not`): ver §8.

## 3. Escenarios entre roles (misma `MockDatabase`, sin recargar entre roles)

| Escenario | Resultado | Dónde |
|---|---|---|
| A — Calificaciones | ✔ Profesor captura → Alumno → Tutor → Director (NA +27) | `student.mjs` «escenario A» |
| B — QR | ✔ B1 (rotación, retardo decidido por el servidor, duplicado, token anterior, cierre) y B2 (otro grupo, vencido, presente) | «escenario B1/B2» |
| C — Asistencia manual | ✔ Alumno, Tutor y Director observan la falta | «escenario C» |
| D — Justificante aprobado | ✔ ABSENT → JUSTIFIED tras Tutor + Profesor; Alumno, Tutor y Director lo reflejan | «escenarios D, E y F» |
| E — Rechazo del Tutor | ✔ no avanza; falta permanece ABSENT | idem |
| F — Rechazo del Profesor | ✔ Alumno ve el rechazo con comentario; falta permanece ABSENT | idem |
| G — Horarios | ✔ franja nueva del Director visible en Profesor y Alumno; traslape → 409 | «escenario G» |
| H — Alertas | ✔ las alertas persistidas no cambian hasta recalcular (45 → 45 → 46); el Alumno no ve alertas ni seguimientos | «escenario H» |

## 4. Responsive (nueve anchos: 320, 375, 390, 430, 440, 768, 1024, 1440, 1920)
Cada suite recorre sus pantallas, diálogos y bottom sheets en los nueve anchos y verifica `scrollWidth ≤ clientWidth` del documento (desbordamiento de página). Resultado: **sin desbordamientos** en Autenticación, Director, Profesor, Tutor y Alumno (todas las comprobaciones «sin desborde … @ancho» en verde). Las regiones internas con desplazamiento horizontal intencional (por ejemplo, las pestañas del detalle del alumno) no cuentan como desbordamiento. Prioridades de Figma: 1440 px Desktop, 440 px Director/Profesor Mobile, 390 px Tutor/Alumno Mobile — incluidos.

## 5. Accesibilidad
Verificado de forma programática en las suites: foco que entra en diálogos y sheets, cierre con Escape, `aria-invalid`/`aria-describedby` en formularios, `aria-sort` y nombres accesibles en filas y acciones, `role=img` con lista de datos en gráficas, estados con texto e icono (asistencia, justificantes, alertas), pestañas con `role=tab`/`aria-selected`, tabulación del login. **No se ejecutó una herramienta automatizada de accesibilidad** (no existe en el proyecto y no se añadió una dependencia), ni se midieron contraste, tamaño de objetivos táctiles ni `prefers-reduced-motion`; por tanto **no se declara cumplimiento de WCAG 2.2 AA**. Pendiente recomendado: `@axe-core/playwright` (desarrollo) en la fase de pruebas.

## 6. Seguridad
`hardening.mjs` (38 comprobaciones): para los cuatro roles, `localStorage` vacío y `sessionStorage` solo con la pista demo (sin contraseñas ni tokens); el cierre de sesión vacía ambos; la URL protegida tras cerrar sesión redirige a login; `returnUrl` externo (`https://…`, `//host`, `javascript:`) y de otro rol se ignora; los 4 marcadores del Director muestran «Pronto» y el aviso; los iconos se dibujan en 21 pantallas; el artefacto de producción no contiene credenciales demo, semilla, `MockDatabase` ni nombres de la semilla. Las suites de los roles contienen las pruebas negativas de autorización (rutas de otros roles, identificadores en URL, repositorios, QR en grupo ajeno, decisiones de justificantes fuera de alcance). La autenticación mock **no equivale** a las medidas del backend.

## 7. Comparación de rendimiento (mismas configuraciones de build)

| Build | Antes (579.64 kB) | Después |
|---|---:|---:|
| production — Initial total | 579.64 kB | **367.90 kB** (−211.74 kB, −36.5 %) |
| production — main | 538.01 kB | 326.65 kB |
| production — transferencia estimada | 98.25 kB | 94.20 kB (−4.1 %) |
| demo — Initial total | 579.64 kB (mismo contenido) | 376.34 kB |
Historial de la métrica: Fase 2 463.23 → F3 534.95 → F4 560.11 → F5 567.58 → F6 579.64 → **F7 367.90 kB**. La transferencia comprimida baja poco porque las plantillas duplicadas de los iconos comprimían muy bien; la mejora real es de análisis/ejecución del JavaScript inicial. El presupuesto (600 kB de aviso) no se modificó.

## 8. Reejecución final
Tras el último cambio de código (`src/styles.css`, exclusión de `scripts/` y `docs/` del escaneo de Tailwind) se repitieron: `hardening.mjs` **38/38** (con el artefacto de producción recién generado; si `dist/` contiene el build demo, las 3 comprobaciones del artefacto fallan por diseño), `director.mjs` **155/155**, el escenario «rutas del tutor» **18/18** y los escenarios `responsive` del Alumno **90/90**. Las suites de Autenticación (191), Profesor (208), Tutor completa (257) y Alumno completa (235) se ejecutaron antes de ese último cambio y no se repitieron completas después: la CSS solo perdió una regla inválida. La CSS solo perdió una regla inválida generada por error (`.[role=dialog]:visible:is(role=dialog)`), que además producía una advertencia de compilación.

## 9. Limitaciones de reproducción
- Los guiones requieren el servidor de desarrollo y Chromium; no están integrados en CI (no hay workflow de frontend en el repositorio: se recomienda un job de `build` + `test` + `audit` y un job E2E que arranque `ng serve` y ejecute los guiones; sin AWS ni despliegue).
- Las suites usan los datos de la semilla (fechas de nov–dic 2026) y el reloj fijo; contra un backend real hay que parametrizarlas.
- Algunas comprobaciones consultan repositorios mediante las APIs de depuración de Angular (`window.ng`, solo desarrollo).
- El escenario B depende de `clock.install` (tiempo simulado); no ejercita temporizadores reales del navegador.
- Las 1046 comprobaciones previas **sí** existen como guiones reproducibles (los de las fases 2–6 estaban en una carpeta temporal y se versionaron ahora en `scripts/e2e/` con rutas relativas); lo único temporal fueron los scripts de exploración y captura.

## 10. Casos de prueba unitaria pendientes (coordinar con el responsable de testing)
`MockStudentAttendanceRepository.checkIn` (errores en orden, PRESENT/LATE por reloj), `MockJustificationRepository.create/tutorDecision/teacherDecision`, `evaluateGroup/reconcileAlerts` (idempotencia), `composeNote/parseNote`, `parseScore/categoryOfScore`, `listAllAlerts`, `MockActor.canSeeGroup/canSeeAssignment`, `estadoOf/averageOf`, validación de evidencia del diálogo, guards y `sanitizeReturnUrl`, `mock-wiring` por build.

## 11. Verificación de cierre (estado final del código)
Ejecutada sobre el estado final (incluye el encabezado de licencia del generador de iconos). Todas con `NG_CLI_ANALYTICS=false`; las suites contra `ng serve` (development) y los builds de forma secuencial con el servidor detenido.

| Verificación | Resultado |
|---|---|
| Autenticación `scripts/e2e/auth.mjs` | **191/191**, consola 0 |
| Director `director.mjs` | **155/155**, consola 0 |
| Profesor `professor.mjs` | **208/208**, consola 0 |
| Tutor `tutor.mjs` | **257/257**, consola 0 |
| Alumno `student.mjs` (incluye escenarios A–H) | **235/235**, consola 0 |
| Hardening `hardening.mjs` | **38/38**, consola 0 (artefacto de producción recién generado) |
| `npm run audit:imports` | 178 archivos, 0 ciclos, 0 huérfanos, 6 `any` (plantillas) |
| `npm run build` | exit 0 · Initial total **367.90 kB** (main 326.65 kB) · sin advertencias |
| `npx ng build -c demo` | exit 0 · Initial total **376.34 kB** · sin advertencias |
| `npx ng test --watch=false` | exit 0 · 2 archivos · **11/11** pruebas |
| Artefacto de producción (`dist/`) | 0 chunks con credenciales demo, `MockDatabase`/`mulberry32`/`qrTokens`, nombres de la semilla ni `MockAuthApi`/repositorios mock; sin mapas de código |
| `git diff --check` | sin errores de espacios (solo el aviso LF→CRLF de `package.json`, configuración de fin de línea del equipo) |
| Reproducibilidad del generador de iconos | dos ejecuciones consecutivas producen el mismo archivo (SHA-256 idéntico) con `@lucide/angular` 1.79.0 |

**Scripts de `scripts/e2e/`:** sin rutas absolutas, sin referencias a la carpeta del usuario ni a archivos privados; usan `createRequire(import.meta.url)` y `import.meta.dirname`. Solo escriben salidas en `.design-reference/phase7/e2e/` (ignorada por Git, se crea sola). Requieren `npm start` y Chromium de Playwright (devDependency ya instalada).

**Pruebas de integridad de la semilla:** viven en un archivo propio (`src/app/core/mock/fixtures/academic.seed.spec.ts`, 9 pruebas), separado de `src/app/app.spec.ts` (2 pruebas existentes). No sustituyen la suite del responsable de testing; **hay que coordinarlas con Ernesto** (conservarlas, moverlas o adaptarlas a su estructura).

**Licencias:** `@lucide/angular` es ISC (© Lucide Icons and Contributors) e incluye iconos derivados de Feather (MIT, © Cole Bemis); varios de los usados (check, chevron-*, x, plus, search, info, clock, download, lock, key, moon…) están en esa lista. El generador copia el texto íntegro de `node_modules/@lucide/angular/LICENSE` al encabezado de `shared/icons/lucide-icons.ts`; además el build de producción conserva `3rdpartylicenses.txt` con el aviso del paquete.

