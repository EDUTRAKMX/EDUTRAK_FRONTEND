# EDUTRAK — Informe de hardening del frontend (Fase 7)

> Rama `feat/frontend-hardening` (partió de `origin/master` `bf4fb90`, árbol limpio tras `git restore angular.json`; todas las ejecuciones de Angular CLI con `NG_CLI_ANALYTICS=false`). Alcance: auditoría, corrección, optimización y validación del frontend Angular **sin** integrar el backend. **Nada está commiteado.** Resultados de ejecución en `docs/FRONTEND_VALIDATION_REPORT.md`; brechas con el backend en `docs/BACKEND_CONTRACT_GAP_ANALYSIS.md`; plan de integración en `docs/HTTP_INTEGRATION_PLAN.md`.

## 1. Estado inicial
| Métrica | Valor (medido en esta fase, antes de cambiar código) |
|---|---|
| `npm run build` (production) | exit 0; Initial total **579.64 kB** (main 538.01 kB + CSS 41.63 kB; transferencia 98.25 kB) |
| Presupuesto | aviso 600 kB / error 1 MB (sin tocar) |
| Pruebas unitarias | 2/2 (`app.spec.ts`) |
| Comprobaciones Playwright | referencia de la Fase 6 (mismo commit, ejecutadas en la sesión anterior): 191 + 155 + 208 + 257 + 235 = 1046 |
| `npm audit` / `--omit=dev` | 0 vulnerabilidades |

> La línea base funcional (1046) no se volvió a ejecutar sobre un árbol limpio antes de modificar: el commit era idéntico al validado al cierre de la Fase 6. Se re-ejecutó completa **después** de los cambios (ver informe de validación).

## 2. Metodología
1. Auditoría estática: `scripts/audit-imports.mjs` (ciclos, archivos huérfanos, `any`), análisis del bundle con `browser-stats.json` y mapas de código, revisión de `provide-*`, guards, repositorios y documentación.
2. Auditoría del artefacto de producción: búsqueda de credenciales, semilla y herramientas demo en `dist/`.
3. Auditoría funcional y de seguridad con las suites Playwright existentes (reproducibles en `scripts/e2e/`) más un guion nuevo de regresión de defectos (`scripts/e2e/hardening.mjs`).
4. Contraste con el backend (OpenAPI y código Go) en modo lectura.
5. Prioridades: P0 crítico, P1 alto, P2 medio, P3 bajo.

## 3. Hallazgos
Tipo: **F** corregible en frontend · **M** limitación de los datos mock · **B** discrepancia con el backend · **D** discrepancia con Figma · **I** requisito institucional pendiente · **X** fuera del MVP.

| ID | Mód. | Descripción y evidencia | Ubicación | Impacto | Prio. | Causa | Solución / propuesta | Estado | Validación |
|---|---|---|---|---|---|---|---|---|---|
| H-01 | Entornos | El build `production` **contenía** autenticación simulada, las 5 contraseñas demo (`main`), la semilla/fixtures con nombres y los repositorios mock (chunks diferidos) y las herramientas demo. «No está en el bundle inicial» ≠ «no está en el artefacto». | `core/auth/provide-auth.ts`, `core/data/provide-data-sources.ts` (importaban mocks de forma estática o diferida en todos los builds) | Credenciales de demostración y datos simulados en producción | **P1** (F) | El cableado dependía de `environment.*` en tiempo de ejecución, no de la compilación | `core/mock/mock-wiring.ts` (stub de producción) sustituido en development/demo por `mock-wiring.enabled.ts` mediante `fileReplacements`; los providers solo conocen el cableado. Producción lanza un error explícito y nunca simula datos | ☑ Corregido | `hardening.mjs` §6: 0 chunks con credenciales, semilla o `MockDatabase`; builds demo/production correctos |
| H-02 | Asistencia (Profesor) | `ATTENDANCE_DEMO_TOOLS` se registraba siempre con una fábrica que lanza fuera del mock: `inject(..., {optional:true})` no la atrapa, así que la pantalla de asistencia activa **fallaría en producción** | `provide-data-sources.ts`, `attendance-active.page.ts:281` | Pantalla inutilizable en un build real | **P1** (F) | Provider condicional ausente | Solo se registra si `MOCK_WIRING.enabled`; en producción el token no existe y la pantalla oculta las herramientas | ☑ Corregido | Revisión de código + build production; regresión del Profesor en development |
| H-03 | Rendimiento | ~290 kB (54 %) del chunk principal eran 75 clases de icono de `@lucide/angular`: cada clase repite la plantilla completa (~4 kB) y esbuild coloca el módulo compartido en `main` | `shared/components/icon`, 59 archivos con `@lucide/angular` | Bundle inicial 579.64 kB, cerca del aviso de 600 kB | **P1** (F) | Importar clases de componente que solo se usan como datos de icono | `scripts/generate-icons.mjs` extrae los **datos** de los 67 iconos usados a `shared/icons/lucide-icons.ts` (versionado, `npm run icons:generate`); `LucideDynamicIcon` los renderiza igual. Además `nav.icons.ts` separa los iconos de la configuración de rutas | ☑ Corregido | Initial total 579.64 → **367.90 kB** (−211.7 kB, −36.5 %); iconos verificados en 21 pantallas (`hardening.mjs` §4: ninguno vacío) |
| H-04 | Analytics (mock) | La asistencia del Director/Tutor se calculaba sobre las **últimas 16 sesiones** por asignación, mientras que el resumen del Tutor, el historial del Alumno y el backend usan **todas** las sesiones cerradas: los porcentajes dejarían de coincidir al crecer el historial (con la semilla coincidían por casualidad: 16 sesiones) | `core/mock/facts.ts`, `analytics-calc.ts` | Cifras contradictorias entre roles | **P2** (F/M) | Ventana pensada para deltas usada también para totales | `SubjectEnrollmentFact.all` con todas las sesiones cerradas; `attendanceSummary` suma `all`; las ventanas 8+8 quedan solo para la variación | ☑ Corregido | `hardening.mjs` §5: una sesión nueva suma exactamente 27 registros al Director; la suite del Tutor/Alumno sigue en verde |
| H-05 | Director | Cuatro destinos del menú (Asignaciones de tutores, Analytics, Alertas, Auditoría) abrían un «marcador temporal de la Fase 1» sin señal en el menú | `app.routes.ts`, `placeholder.page.ts`, `nav.config.ts` | Parecían funcionales | **P2** (F) | Marcadores sin tratamiento final | Etiqueta «Pronto» en el sidebar y aviso «Aún no disponible» (sin datos ni acciones) | ☑ Corregido | `hardening.mjs` §3 |
| H-06 | Arquitectura | `features/demo/demo.page.ts` y su rama de ruta eran código muerto (los 4 roles ya tienen `inicio`) | `app.routes.ts` | Mantenimiento | P3 (F) | Quedó de la Fase 1 | Eliminados | ☑ | Build y suites |
| H-07 | Seguridad (mock) | Un alumno/tutor podía leer tablas de calificaciones y asistencia de asignaciones ajenas; el Director-only de grupos solo excluía al docente | `core/mock/mock-actor.ts` y repos | Fuga de alcance **simulada** | P1 (F) | Reglas del mock incompletas | Corregido en la Fase 6 (`canSeeGroup/canSeeAssignment`); verificado de nuevo aquí con las pruebas negativas del Alumno | ☑ | Suite del Alumno (restricciones del repositorio) |
| H-08 | Entornos | Texto de la herramienta QR demo (`Contenido del QR vigente`) permanece en el chunk del Profesor aunque está inactivo | `attendance-active.page.ts` | Solo texto inerte; sin lógica activa ni datos | P3 (F) | Plantilla compilada completa | **Pendiente**: separar el panel demo en un componente cargado con `@defer` solo en builds con mocks | ◐ Pendiente documentado | — |
| H-09 | Backend | `/terms` es solo DIRECTOR pero el topbar de todos los roles llama `getActive()`: con HTTP real el periodo del shell fallaría con 403 | `layouts/shell/topbar`, `TermRepository` | Bloquea la integración | **P1** (B) | Contrato | Exponer el periodo activo a todos los roles (o derivarlo de los grupos) — ver D-12 | ☐ Requiere decisión | Gap analysis |
| H-10 | Backend | No hay listado de usuarios para el Director (`DirectoryRepository` solo mock) | `DirectoryRepository` | Bloquea asignar tutor/docente/alumno con datos reales | **P1** (B) | Contrato | Endpoint de directorio — ver D-05 | ☐ Requiere backend | Gap analysis |
| H-11 | Datos mock | Fechas fijas (sesiones hasta 2026-11-20, seguimientos y revisiones en nov–dic 2026, «hoy» = lunes 2026-11-23 en las pruebas): con el reloj real la demostración deja de ser representativa (clases de hoy, revisiones vencidas, asistencia de «30 días») | `academic.seed.ts` | Demostración envejece | P2 (M) | Semilla reproducible por diseño | Documentado; las suites fijan el reloj. Hacer la semilla relativa a «hoy» cambiaría escenarios reproducibles: decisión pendiente | ☐ Documentado | — |
| H-12 | Reglas | Umbrales de alertas (3 faltas, ventana 5, 20 pp) y la severidad (NA<60, faltas ≥ umbral+2, caída ≥30 pp) son propuestas del MVP / simuladas | `alert-rules.ts`, `alert-presentation.ts` | Pueden confundirse con reglas oficiales | P2 (I) | Pendiente de validación institucional | Rotuladas como simuladas; **no se modificaron** | ☐ Requiere aprobación | — |
| H-13 | Código | 6 usos de `any`, todos `$any($event.target)` en plantillas; ningún ciclo de imports; 0 archivos huérfanos | `audit-imports.mjs` | — | P3 (F) | Idiomático de Angular para eventos DOM | Sin cambios | ☑ Revisado | `npm run audit:imports` |
| H-14 | Código | Suscripciones sin `takeUntilDestroyed` (42 `.subscribe` finitos del mock); `group-schedule.page.ts:270` registra un `onDestroy` vacío | varias | Con HTTP, respuestas tardías podrían escribir señales tras destruir la vista (inofensivo) | P3 (F) | — | Recomendado al integrar (cancelación con `AbortSignal`/`takeUntilDestroyed`); el único `setInterval` (rotación del QR) sí se limpia en `effect.onCleanup` | ☐ Propuesto | — |
| H-15 | Rendimiento | Estadísticas del Tutor, Mis alumnos y dashboard hacen N+1 lecturas por grupo | `tutor-data.service.ts` | Con HTTP real, ver D-14 | P2 (B) | Contrato | Ampliar `GET /tutoring/students` o endpoint de resumen | ☐ Documentado | Gap analysis |
| H-16 | Figma | `201:3411` y `201:3761` (Tutor móvil) nunca se inspeccionaron directamente; en esta fase la extensión de Chrome no estaba conectada | `docs/FIGMA_INVENTORY.md` | Evidencia parcial | P3 (D) | Falló la carga en la Fase 5 y la extensión no respondió en la Fase 7 | Registrado; **no se sustituyó** por evidencia genérica | ☐ Pendiente | — |
| H-17 | Dependencias | `npm audit`: 0 vulnerabilidades (completo y solo producción) | `package.json` | — | — | — | Sin cambios de versión | ☑ | `npm audit --json` |

## 4. Auditoría visual contra Figma
- Matriz de las **79 referencias** (Node ID, rol, pantalla, D/M, implementación, evidencia, método, discrepancias, estado) en `docs/FIGMA_INVENTORY.md` §«Matriz de cobertura». 66 tienen un archivo de captura con su Node ID en `.design-reference/`; 13 se inspeccionaron en sesión (menús móviles, frames vecinos) y no tienen archivo propio.
- **Método:** inspección visual captura Figma ↔ captura de la app; **no** hubo comparación píxel a píxel, y **no se pudo consultar Figma en la Fase 7** (extensión de Chrome desconectada). No se midieron colores/espaciados nuevos.
- Cambio visual intencionado en esta fase: etiqueta «Pronto» en 4 ítems del menú del Director (no existe en Figma; documentada). El cambio de iconos conserva los mismos datos Lucide: se verificó que ningún icono queda vacío y la comparación visual del Inicio del Alumno no muestra diferencias.
- Discrepancias visuales aceptadas y documentadas (no son defectos): escala 0–10, severidad, «Marcar como resuelta», campos de seguimiento, WebP, marcadores del Director, botón «Ver horario» en Seguimientos móvil.
- Pendiente: reinspeccionar directamente `201:3411` y `201:3761` cuando Chrome esté disponible.

## 5. Auditoría funcional por rol (resultado de la validación)
Las suites de los cuatro roles se ejecutaron completas tras los cambios (ver `FRONTEND_VALIDATION_REPORT.md`). Observaciones:
- **Director:** todas las rutas, formularios, diálogos y sheets funcionan; los 4 marcadores quedan señalados (H-05). Las pestañas pendientes del detalle de grupo (Materias, Profesores, Asistencia, Calificaciones, Alertas) siguen sin pantalla: **no tienen frame en Figma**; Asistencia/Calificaciones/Alertas podrían reutilizar `AnalyticsRepository.group()`/`GradesRepository` (existen contrato y datos), Materias/Profesores se derivan de `listAssignments`. Requieren diseño: permanecen pendientes y marcadas en la interfaz del grupo con el texto de aviso.
- **Profesor:** el temporizador de rotación del QR se limpia al salir; sesiones cerradas, duplicados, guardado Desktop/Mobile, 0 frente a «—» y consistencia con `MockDatabase` verificados. NFC sigue siendo demo rotulada (sin contrato).
- **Tutor:** alcance dinámico (el Director asigna un grupo), seguimientos append-only (sin editar/borrar), recálculo idempotente, estadísticas coherentes con listados.
- **Alumno:** solo información propia (pruebas negativas a nivel de repositorio), diferencia faltas/justificadas, solicitudes duplicadas, tipo/cantidad/tamaño de evidencia, comentarios de resolución y actualización a JUSTIFIED.

## 6. Seguridad
- **Autenticación (mock):** access/refresh nunca en `localStorage`; `sessionStorage` solo guarda la **pista demo** `{userId, mustChangePassword, refreshExpiresAt}` (sin contraseñas ni tokens; verificado para los 4 roles); el cierre de sesión vacía ambos almacenamientos; la URL protegida tras cerrar sesión redirige a login; `returnUrl` externo (`https://…`, `//host`, `javascript:`) y de otro rol se ignora; cambio obligatorio de contraseña no se puede omitir por navegación directa (191 comprobaciones de la suite de autenticación). Las contraseñas demo son ficticias y **ya no se distribuyen en el artefacto de producción**.
- **Autorización (mock):** matriz en `BACKEND_CONTRACT_GAP_ANALYSIS.md` §5; comprobaciones negativas de URL, repositorio, QR en grupo ajeno, decisiones de justificantes y rutas de otros roles en las suites. **El mock no es seguridad real**: el backend decide por rol y relación.
- **Entornos:** `assertSafeEnvironment` impide mock en production salvo build `demo` explícito; ahora además el artefacto de production no contiene mocks. Production no puede iniciar sesión con credenciales demo, no sustituye errores por datos simulados y no ofrece herramientas QR/NFC demo. **Un build exitoso no implica que production esté lista para desplegarse**: no existe aún autenticación ni repositorios HTTP.
- Referencias de diseño (`.design-reference/`) ignoradas por Git; sin credenciales ni datos personales reales en la documentación.

## 7. Arquitectura
Sin ciclos de import ni archivos huérfanos; los componentes compartidos revisados (`JustificationsBoardComponent`, `ScheduleViewComponent`, `edu-week-calendar`, `edu-qr-code`, `edu-dialog`, `edu-confirm-dialog`, `edu-action-menu`, shell, sidebar, topbar) tienen responsabilidades acotadas. Cambios: `mock-wiring` (H-01/H-02), datos de iconos generados (H-03), `nav.icons.ts` (iconos fuera de la configuración de rutas), eliminación de `demo.page.ts`, `facts.all` (H-04). No se introdujeron capas nuevas.

## 8. Rendimiento
| Medida | Antes | Después |
|---|---:|---:|
| Initial total (production) | 579.64 kB | **367.90 kB** (−36.5 %) |
| `main` | 538.01 kB | 326.65 kB |
| Transferencia estimada inicial | 98.25 kB | 94.29 kB |
| Initial total (demo) | 579.64 kB | 376.34 kB |

Composición del `main` original (browser-stats): `@lucide/angular` 289.5 kB, `@angular/core` 178.7 kB, `@angular/router` 100.7 kB, `@angular/common` 33.0 kB, `rxjs` 24.9 kB, `@angular/platform-browser` 15.2 kB, código propio ≈ 25 kB (navegación, autenticación, rutas). **Causa del crecimiento de la Fase 6:** al esbuild no poder repartir el módulo único de Lucide, cada icono nuevo usado en cualquier pantalla (67 en total) se acumulaba en `main`; la Fase 6 añadió los últimos. El CSS (41.6 kB) y la fuente Inter se mantienen. `qrcode-generator` está en el chunk diferido del Profesor, no en el inicial. Los cuatro módulos de rol se cargan de forma diferida (`loadComponent`/`loadChildren`); los mocks quedan en chunks diferidos en development/demo y desaparecen en production. Presupuesto: **no se modificó** (600 kB de aviso).
- Notas de rendimiento: los componentes usan `OnPush` y señales; el único temporizador recurrente se limpia; las listas usan paginación y `track`. No se aplicaron más optimizaciones por falta de medidas que las justifiquen.

## 9. Responsive y accesibilidad
Resultados completos en `FRONTEND_VALIDATION_REPORT.md`: nueve anchos (320–1920) sin desbordamiento horizontal de página en las suites de los cuatro roles. Accesibilidad: foco en diálogos/sheets, Escape, `aria-invalid`/`aria-describedby` en formularios, `role=img` + lista de datos en gráficas, estados con texto e icono, nombres accesibles en filas y botones. **No se declara cumplimiento WCAG 2.2 AA**: no se ejecutó una herramienta automatizada (no existe en el proyecto y no se añadió una dependencia permanente), no se midió contraste ni tamaño de objetivos táctiles de forma sistemática ni `prefers-reduced-motion`. Recomendación: integrar `@axe-core/playwright` como dependencia de desarrollo en una fase de pruebas, a cargo del responsable de testing.

## 10. Dependencias
`npm ls --all` sin paquetes inválidos, extraños ni faltantes. `npm audit` y `npm audit --omit=dev`: **0 vulnerabilidades**. Dependencias de producción directas: Angular 22.3, `@lucide/angular` 1.79 (ahora solo `LucideDynamicIcon` en ejecución), Tailwind 4.3, `qrcode-generator` 2.0.4 (solo Profesor), RxJS, Inter. Todas las demás (`@playwright/test`, `jsdom`, `vitest`, `prettier`, `typescript`) son de desarrollo. No se cambió ninguna versión.

## 11. Limitaciones y riesgos pendientes
1. Figma no se reinspeccionó (Chrome desconectado); `201:3411` y `201:3761` siguen sin inspección directa.
2. Sin autenticación ni repositorios HTTP: production solo compila.
3. Bloqueadores de integración D-05 y D-12 y varias decisiones institucionales (D-02, D-13, D-18, D-26).
4. Texto inerte de la herramienta QR demo en el chunk de producción del Profesor (H-08).
5. Semilla con fechas fijas (H-11).
6. Sin auditoría automatizada de accesibilidad ni de contraste.
7. Las suites Playwright son verificaciones funcionales (no cobertura de código); solo existen 2 pruebas unitarias (+1 especificación de integridad de la semilla añadida en esta fase, pendiente de coordinar con el responsable de testing).

## 12. Cierre de la fase
- Las cinco suites completas (191 + 155 + 208 + 257 + 235 = 1046), las 38 comprobaciones de hardening, los builds production/demo, las 11 pruebas unitarias y `audit:imports` se ejecutaron de nuevo sobre el estado final: **todo en verde** (detalle en `FRONTEND_VALIDATION_REPORT.md` §11).
- **Corrección imprescindible de cierre:** el encabezado del archivo de iconos generado solo mencionaba «licencia ISC» sin conservar el aviso. Como el paquete incluye iconos derivados de Feather (MIT) y ambas licencias exigen conservar el aviso en las copias, `scripts/generate-icons.mjs` ahora embebe el texto íntegro de `LICENSE` en el encabezado del archivo generado (la salida sigue siendo reproducible: SHA-256 idéntico entre ejecuciones; 67 iconos).
- Pruebas de integridad de la semilla: 9 pruebas en un archivo separado, pendientes de coordinar con el responsable de testing.

