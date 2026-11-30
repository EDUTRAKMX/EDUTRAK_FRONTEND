# Progreso del frontend

> Documento de continuidad: permite retomar el trabajo tras una compactación de contexto o fin de créditos.
> Git: todas las operaciones de escritura las hace el equipo (rama `feat/frontend-foundation`). Nada está commiteado por Claude.

## Cómo ejecutar

```bash
npm ci                      # o npm install
npm start                   # ng serve → http://localhost:4200  (configuración development: mock + mockAuth)
npm run build               # build de producción (aún sin repositorios HTTP)
npx ng build -c demo        # build de demostración explícito con datos mock
npm test                    # ng test (Vitest + jsdom; pruebas existentes)
```

Rutas disponibles: `/login`, `/cambiar-contrasena`, `/acceso-denegado` y, tras iniciar sesión, `/{alumno|profesor|tutor|director}/inicio`
(demo temporal) y el resto de destinos del menú de cada rol (marcador "Pantalla pendiente"). `/` y rutas desconocidas → destino según la sesión
(o `/login`). Cuentas de prueba: ver [MOCK_DATA_ARCHITECTURE.md](./MOCK_DATA_ARCHITECTURE.md#cuentas-ficticias-de-demostración).

## Fase 1 — Fundamentos · ☑ completada (con limitaciones)

### Entregado
- Proyecto Angular 22.3 standalone (CLI), Tailwind 4.3.5 con tokens de Figma, Inter autoalojada, `@lucide/angular`.
- Entornos `development` / `demo` / `production` con guard anti-mock en producción.
- Capa de datos: interfaz + token + mock + `provideDataSources()` (referencia: `TermRepository`).
- Modelos base (`User`, `Term`, `Group`, `ApiList`, `Paginated`, `ApiErrorBody`), roles (`ApiRole`/`UiRole`), `SessionStore`.
- Navegación por rol (`nav.config.ts`) con variantes de escritorio y móvil.
- Componentes: `edu-icon`, `edu-badge`, `button[eduButton]`, `edu-avatar`, `edu-stat-card`, `edu-section-card`,
  `edu-empty-state`, `edu-loading-state`, `edu-toast-host` + `ToastService`.
- Layouts: `ShellLayout` con `Sidebar` (252 px, colapsable), `Topbar` (65 px), `MobileHeader` (64 px) y `MobileMenu`
  (312/352 px según rol; ESC, scrim, foco, `inert`).
- Rutas lazy por rol; pantalla demo temporal y marcador de pantallas pendientes.
- `app.spec.ts` (generada por CLI) adaptada: la plantilla "Hello, edutrak" fue reemplazada por `<router-outlet>`.

### Node IDs de Figma consultados (Fase 1)
Variables y contexto: `134:5465` (Alumno · Inicio Desktop, incl. Sidebar `134:5466` y Topbar `134:5649`).
Menús móviles: `225:5196`, `225:4956` (contexto); `225:4739`, `225:5381` (capturas).
Inicios: `183:11040` (+ metadata completa de `183:11041` Topbar), `176:2`, `127:829`, `66:3`, `161:2153` (capturas).
Sidebars por metadata: `127:830` (Profesor), `66:4` (Director). Sidebar del Tutor `161:2154`: consultado después con Chrome (iconos corregidos).

### Verificación realizada (Playwright + Chromium, servidor `ng serve`)
- **Consola del navegador:** 0 errores y 0 advertencias en 4 roles × 9 anchos y en las interacciones.
- **Desbordamiento horizontal:** ninguno en 320, 375, 390, 430, 440, 768, 1024, 1440 y 1920 px para los 4 roles.
- **Geometría vs Figma (1440):** sidebar 252×897 ✔, topbar 1188×65 ✔, tarjeta de indicador 279.5×177 ✔ (Figma 177).
- **Geometría vs Figma (390/440):** cabecera 64 px ✔; tarjetas 174 px ancho ✔ (Figma 174), 208 px alto (Figma 209); rejilla 2 columnas, gap 10 ✔.
- **Menú móvil:** ancho del panel 312/352/352/312 (Alumno/Profesor/Director/Tutor) ✔.
- **Interacciones:** navegación de escritorio (título de pestaña actualizado), colapso del sidebar (72 px), menú móvil (abrir, ESC, navegar y cerrar), ruta inválida, toast.
- **Comparación visual con capturas de Figma** (Alumno desktop y mobile, menús, sidebars de Profesor/Director/Tutor): coinciden en estructura, medidas, colores y tipografía.
- **Build:** `development`, `production` y `demo` correctos (inicial 408 kB / 84 kB transferidos). **Pruebas existentes:** 2/2.

### Correcciones hechas durante la verificación
Ancho fijo del sidebar (colapsado medía 65 px, ahora 72); desborde de 2 px a 1024 px por título de tarjeta (ahora container query
según ancho de tarjeta); padding de tarjetas medido desde el borde exterior (−1 px por borde); título del saludo 24 px en móvil y
28 px en escritorio; sombra del menú móvil visible con el panel cerrado.

### Cierre de la Fase 1 con claude-in-chrome (sin MCP de Figma)
Desde el límite de consultas del MCP oficial, **toda referencia nueva se obtiene con claude-in-chrome** (pestaña de Figma y pestaña de la app local).
- **Capacidades comprobadas en Chrome:** abrir el archivo y navegar por `node-id` en la URL; cambiar de página/sección; seleccionar frames y capas
  (clic, ctrl+clic para selección profunda, panel de capas con nombres `lucide/*`); zoom a la selección (`shift+2`) y `zoom` por región;
  capturas del viewport (`save_to_disk`); panel Diseño: posición, dimensiones, auto layout, relleno/trazo (con nombre de variable), tipografía
  (familia, peso, tamaño, interlineado, espaciado entre letras en %), radio.
- **Sidebar del Tutor (`161:2154`) consultado y corregido:** iconos de escritorio = `user-round-group` (Mis alumnos), `file-text`, **`spotlight`**
  (Seguimientos; antes `clipboard-list`), `triangle-alert` (Alertas), **`chart-column`** (Estadísticas; antes `chart-no-axes-column`).
  Comparado en Chrome contra la app local: coincide. El menú móvil del Tutor usa `clipboard-list` para Seguimientos y `chart-column` para Estadísticas.
- **Propiedad contrastada:** "Promedio" = Inter Bold 18, espaciado 4 % (0.72 px), interlineado automático → coincide con `stat-card`.
- **Playwright:** funciona con el Chromium recién instalado (`chromium-1255`, headless shell 159.0.8154.6) **sin `executablePath`**; mismos resultados
  que antes (0 errores de consola, 0 desbordes, medidas idénticas).
- **Referencias locales:** `.design-reference/` (excluida en `.gitignore`) con las capturas del MCP y de Chrome y un README con Node IDs.
- Tras las correcciones: `ng test` 2/2, `ng build` y `ng build -c demo` correctos (412 kB iniciales / 84.8 kB transferidos).

### Propiedades de Figma que NO se consultaron desde Chrome
No se usó Dev Mode / panel "Código" (CSS generado), por lo que **no** se obtuvieron: valores numéricos de sombras/efectos (se conservan los obtenidos con
el MCP: `0 4px 10px rgba(8,121,93,.08)` etc.), listado completo de variables y modos, exportación de assets/SVG (los iconos son Lucide), estados de
prototipo/interacciones y variantes ocultas de componentes (p. ej. sidebar colapsado). Las capturas de Chrome son del viewport (JPEG a la escala de zoom
del canvas), no exportaciones 1:1 de Figma; la comparación pixel a pixel se hizo con medidas del DOM (Playwright) frente a las dimensiones de Figma.

### Limitaciones y pendientes de la Fase 1
1. ~~Iconos del sidebar del Tutor pendientes~~ → **resuelto** (ver arriba).
2. **Sin componentes de modal / bottom sheet ni variantes de botón secundarias**: se implementarán en la Fase 3 al consultar sus frames
   (`72:886`, `183:11926`…). Solo existe el botón primario (Figma 134:5627).
3. **Estado colapsado del sidebar y scrim del menú móvil** no están en los frames consultados: valores provisorios
   (iconos centrados / `ink` al 40 %).
4. **Fotos de perfil:** un único placeholder (`public/images/avatar-placeholder.jpg`, tomado de Figma). Profesor/Director/Tutor usan fotos
   distintas en el diseño (no descargadas).
5. **Campana y chevron del perfil** sin comportamiento (no hay diseño del panel/menú; el menú de usuario con "Cerrar sesión" va en la Fase 2).
6. La altura de tarjeta móvil sale 1 px menor que en Figma (208 vs 209) por redondeo de interlineado.
7. **Build `production`** compila, pero fallará en ejecución al resolver `TERM_REPOSITORY` hasta que exista la implementación HTTP (a propósito).
8. Playwright ya funciona con `chromium-1255` (el instalador terminó en segundo plano). Quedan `chromium-1243` y `chromium_headless_shell-1243` sin usar en `%LOCALAPPDATA%\ms-playwright` (se pueden borrar).
9. Sin ESLint ni CI (ver plan).

## Fase 2 — Autenticación y sesión · ☑ completada (con limitaciones)

Arquitectura, decisiones, rutas/guards y diferencias con el backend: [FRONTEND_IMPLEMENTATION_PLAN.md](./FRONTEND_IMPLEMENTATION_PLAN.md#autenticación-y-sesión-fase-2).
Cuentas ficticias y comportamiento del mock: [MOCK_DATA_ARCHITECTURE.md](./MOCK_DATA_ARCHITECTURE.md#autenticación-simulada-fase-2).
Interfaces sin referencia de Figma: [FIGMA_INVENTORY.md](./FIGMA_INVENTORY.md#interfaces-creadas-sin-referencia-directa-de-figma-fase-2).

### Entregado
- Puerto `AuthApi`/`AUTH_API`, `MockAuthApi`, `AuthService`, `SessionStore` (Signals), persistencia demo, `provideAuth()`, validadores del contrato.
- Guards: `authGuard`, `roleGuard` (+ versiones `Child`), `guestGuard`, `passwordChangeGuard`, `homeRedirectGuard`. Raíz y `**` ya no apuntan a `/alumno/inicio`.
- Pantallas: Login, Cambio obligatorio de contraseña, Acceso denegado (+ `AuthLayoutComponent`, `InputFieldComponent`, botón secundario).
- Layouts: perfil real de la sesión (se eliminó el perfil demo del shell), menú de usuario con "Cerrar sesión" en el topbar y en el menú móvil.
- Expiración simulada y renovación silenciosa; restauración de sesión demo tras recargar.

### Verificación (Playwright + Chromium 1255, `ng serve`) — 191 comprobaciones, 191 correctas, 0 problemas de consola
- **Login:** 4 roles → su inicio; saludo y topbar con el usuario de la sesión; campos vacíos; formato inválido; credenciales incorrectas
  (mensaje genérico, también con cuenta inexistente); 5 fallos → 429 aun con la contraseña correcta; mostrar/ocultar contraseña (`aria-pressed`).
- **Redirecciones:** sin sesión → `/login` (raíz, ruta protegida con `returnUrl`, ruta desconocida, `/cambiar-contrasena`); `returnUrl` del mismo rol se respeta,
  de otro rol o externo (`//host`) se ignora; `/login` con sesión → inicio del rol.
- **Permisos:** cada rol que abre la ruta de otro (`/director/…`, `/alumno/…`) → `/acceso-denegado`, con enlace a su inicio.
- **Cierre de sesión:** escritorio (menú, Escape y foco de vuelta) y móvil (menú lateral); la ruta vuelve a estar protegida y la recarga no restaura.
- **Cambio obligatorio:** `22170099` solo ve `/cambiar-contrasena` (incluso con otras URLs y tras recargar); errores de vacío, corta, confirmación,
  igual a la actual y contraseña actual incorrecta; éxito → inicio + toast; ya no se vuelve a exigir tras recargar.
- **Expiración:** con reloj simulado, a los 20 min sigue activa (renovación), a los 31 min → `/login?motivo=expirada` con aviso, y la recarga no restaura;
  el guard detecta una sesión vencida al navegar dentro del shell.
- **Teclado:** orden número → contraseña → mostrar → enviar; Enter envía; el botón mostrar funciona con Enter; reenvío bloqueado (`disabled` + `aria-busy`).
- **Recarga:** la sesión demo sobrevive y se restaura; tras cerrar sesión o expirar, no.
- **Layout:** sin desbordamiento horizontal en 320, 375, 390, 430, 440, 768, 1024, 1440 y 1920 px en login (vacío, con errores, con cuentas demo),
  cambio de contraseña (con y sin errores), acceso denegado y los 4 shells (con el menú de usuario abierto en escritorio).
- **Builds / pruebas:** `ng build` y `ng build -c demo` correctos (inicial 463.23 kB / 91.7 kB). `ng test`: 2/2 (las existentes; no se añadieron pruebas).
  Build `production` en ejecución: falla al arrancar con el mensaje explícito, sin mock ni login; `demo` muestra el login con las cuentas.
- Capturas locales: `.design-reference/phase2/` (login, cambio de contraseña y acceso denegado en 1440 y 390; shell con menú de usuario; menú móvil con cierre de sesión).

### Errores encontrados y corregidos durante la verificación
Contador de intentos del mock que se reiniciaba en cada fallo (nunca llegaba al 429); foco al primer campo inválido aplicado antes de pintar
`aria-invalid`; **`canActivate` del shell no se reevaluaba al navegar entre pantallas hijas** (una sesión vencida no se detectaba) → `canActivateChild`.

### Limitaciones y pendientes de la Fase 2
1. Login, cambio de contraseña, acceso denegado, menú de usuario y botón secundario **no tienen diseño en Figma**: requieren revisión de diseño.
2. Sin recuperación de contraseña, autorregistro ni selector de rol para personas con varios roles (el contrato no cubre los dos primeros).
3. Sin `HttpAuthApi`, interceptor HTTP ni integración con el backend (a propósito). La ejecución real en producción sigue pendiente.
4. Los fixtures ficticios (incluidas sus contraseñas de demo) siguen empaquetados en el build de producción aunque inertes.
5. Campana de notificaciones y perfil completo siguen sin implementar (fuera de alcance).
6. Sin ESLint ni CI. Las pruebas unitarias de la Fase 2 quedan para Ernesto (lista en MOCK_DATA_ARCHITECTURE.md).
7. `angular.json` aparecía modificado antes de empezar la fase (el CLI añadió `cli.analytics`); no es parte de la Fase 2 y queda a criterio del equipo.

## Fase 3 — Módulo Director · ☑ completada (con limitaciones)

> Rama `feat/frontend-director` (parte de `origin/master` = `47a24ca`). **Nada está commiteado.** Validado el 2026-11-27/28.

Bloques: 3.1 Modelos y repositorios mock ☑ · 3.2 Inicio ☑ · 3.3 Periodos ☑ · 3.4 Grupos ☑ · 3.5 Detalle del grupo ☑ · 3.6 Horarios ☑ · 3.7 Validación integral ☑.

### 3.1 Modelos y repositorios mock · ☑
- Rama `feat/frontend-director` (parte de `origin/master`, sin commits propios al inicio; verificado con `merge-base --is-ancestor`).
- Modelos nuevos: `Career`, `Subject`, `CurriculumEntry`, `Person`, `Enrollment`, `TeachingAssignment`, `Schedule`, `ScheduleDetail` y solicitudes de creación (`academic.model.ts`); `analytics.model.ts` (`Alert`, `GroupOverview`, `GroupAnalytics`, resúmenes de calificaciones y asistencia).
- Repositorios (interfaz + `InjectionToken`): `TERM_REPOSITORY` (ampliado), `GROUP_REPOSITORY`, `SCHEDULE_REPOSITORY`, `CATALOG_REPOSITORY`, `DIRECTORY_REPOSITORY` (solo mock), `ANALYTICS_REPOSITORY`. `ApiError` con códigos del backend.
- Una sola `MockDatabase` en memoria alimentada por `academic.seed.ts` (semilla determinista): 4 periodos, 20 grupos (12 en el periodo activo), ~325 alumnos activos, 18 docentes, 120 asignaciones, ~160 franjas sin choques de grupo ni docente, hechos de calificaciones/asistencia y alertas derivadas con las reglas del backend.
- Los indicadores se calculan desde los hechos (`analytics-calc.ts`); los que el backend no calcula (promedio, variaciones) se aíslan en `UncontractedIndicators`.

### 3.2 Inicio · ☑ (Desktop `66:3`, Mobile `183:7804`)
`features/director/home/` (`director-home.page.ts`, `dashboard.vm.ts`, `director-home.service.ts`). Todos los indicadores se derivan de repositorios. Mobile: "Analítica general", "Promedio General", alertas sin tabla de grupos. Componentes nuevos: `edu-progress-bar`, `edu-count-pill`, token `--color-progress-warning`, `Avatar.textSize`, `loadable()`. Decisiones: "Faltas consecutivas" (Figma) → "Faltas sin justificar" (la regla del backend cuenta, no es consecutiva); "Asistencia global" muestra % (el "12" de Figma es un placeholder); promedio y variaciones **sin contrato** (`UncontractedIndicators`, solo mock); la fila expandida de alertas en móvil se trató como residuo de Figma.

### 3.3 Periodos · ☑ (Desktop `69:960`, modal `72:886`, dropdown `72:3765`; Mobile `183:6517`, sheet `183:11926`, dropdown `183:12084`)
`features/director/periods/` (`periods.page.ts`, `new-term-dialog.component.ts`, `term-utils.ts`). Componentes compartidos nuevos: `edu-dialog` (modal/bottom sheet con foco atrapado, Escape y retorno de foco), `edu-confirm-dialog`, `edu-action-menu` (desplegable 236 px / bottom sheet), `edu-select`, `edu-search-input`, `edu-segmented`, `edu-pagination`, `edu-page-header`, `edu-callout`, `edu-range-calendar`, `BreakpointService`, utilidades de fecha. Móvil sin calendario (tarjetas INICIO/FIN con selector de fecha nativo); el sheet móvil trae FIN antes de INICIO (se usa INICIO→FIN). Nombre del periodo generado del rango ("Ene - Abr 2027"). "Editar" deshabilitada (el backend no edita periodos); "Activar" añadido para planeados. **Discrepancia:** Figma "solo un periodo activo" — el backend lo permite; se aplica solo en la UI.

### 3.4 Grupos · ☑ (Desktop `72:3849`, modales `83:5148`, `83:5427`; Mobile `183:6738`, sheets `183:12006`, `183:12054`)
`features/director/groups/` (`groups.page.ts`, `groups.vm.ts`, `new-group-dialog.component.ts`, `assign-tutor-dialog.component.ts`). Compartidos: `edu-field`, `edu-switch`. Filtros: búsqueda, periodo (por defecto el activo), sección, cuatrimestre, solo con alertas; paginación. **Discrepancias:** "Tutor inicial *" es opcional en el backend; el sheet móvil de Figma trae campos de otro flujo (Lista de alumnos, Horario, Sección) que se omiten; la carrera no se pide (única activa); el contrato no lista usuarios (directorio solo mock).

### 3.5 Detalle del grupo · ☑ (Desktop `78:4528`, `83:5496`; Mobile `183:7164`, `183:7336`)
`group-detail.page.ts` + `group-detail.service.ts` (datos compartidos), `group-summary.page.ts`, `group-students.page.ts`, `enroll-student-dialog.component.ts` (sin frame), `group-tab-placeholder.page.ts`. Desktop con 8 pestañas (solo Resumen y Alumnos tienen frame; "Horario" enlaza a `/director/horarios/:id`; el resto es marcador). Móvil sin pestañas, con flecha de regreso y "Hoy". Chips de estado: Todos/Activo/Baja (**"Baja temporal" no existe en el backend y no se simula**). "Descargar lista" = CSV generado en el navegador (`shared/utils/csv.ts`). Acción de fila "Dar de baja" deshabilitada (sin endpoint).

### 3.6 Horarios · ☑ (Desktop `83:6248`, `83:6588`; Mobile `183:6975`, `183:7136`, `304:508`, `325:239`)
`features/director/schedules/`: `schedules.page.ts` (lista), `group-schedule.page.ts` (editor), `add-class-dialog.component.ts`, `add-subject-dialog.component.ts`, `schedule-grid.ts` (lógica pura: jornada, módulos, validación de colocación), `schedule-utils.ts`. Compartido: `edu-stepper`. Tokens `purple-bg/fg`.
- **Lista:** tarjetas de grupo (código, nivel/sección, tutor o "Sin asignar tutor" + "Asignar"), búsqueda y periodo, paginación; badge "Sin horario"; "Crear horario" abre una ventana que elige el grupo y abre su editor.
- **Editor (desktop):** "Jornada e intervalos" (inicio, fin, duración de clase, descanso, descanso por día, "Igualar todos al lunes"; estado de interfaz por grupo durante la sesión), "Materias del grupo" (color por materia, minutos colocados, duración de sesión −/+ en módulos de clase, arrastrables), calendario por tiempo (CSS grid de filas de 5 min, sin posicionamiento absoluto) con colocación **por clic** (materia seleccionada + celda) y **por arrastre** (HTML5). Alternativa por teclado: "Añadir clase con horas exactas". "Agregar materia" crea una asignación docente.
- **Móvil:** lista por día, resumen de jornada y botón "Añadir clase" (modal 325:239 con campo Día añadido).
- **Validaciones de colocación** (`validatePlacement`): backend → `schedule_overlap` (misma asignación). Interfaz (más estrictas): dentro de la jornada, sin pisar el descanso, sin choque de grupo y **sin choque de docente entre grupos** (probado: el docente del 5A no puede dar clase a otro grupo en el mismo horario).
- **Discrepancias:** el backend solo lista y **añade** franjas (no mover ni eliminar; se avisa en pantalla); jornada y descansos no existen en el contrato; "Receso" no es dato; título/siglas/turno/"Carrera"/"Turno" de Figma no se implementan (sin equivalente). La lista usa el endpoint de todas las franjas (DIRECTOR).

### 3.7 Validación integral · ☑
Ver "Validaciones" abajo. Documentos actualizados: FIGMA_INVENTORY, FRONTEND_IMPLEMENTATION_PLAN, MOCK_DATA_ARCHITECTURE.

### Archivos de la Fase 3 (todos sin commitear)
- **Modificados:** `angular.json` (aviso de presupuesto inicial 600 kB), `src/styles.css` (tokens `progress-warning`, `shadow-modal`, `purple`), `app.routes.ts`, `core/data/{term.repository,provide-data-sources}.ts`, `core/mock/{mock-term.repository,simulate-latency}.ts`, `layouts/shell/shell.layout.ts` (nombre de periodo compacto), `shared/components/avatar`, `shared/models/academic.model.ts`, `shared/utils/date-format.ts`.
- **Eliminado:** `core/mock/fixtures/terms.fixture.ts` (sustituido por `academic.seed.ts`).
- **Nuevos:** `core/data/{api-error,analytics,catalog,directory,group,schedule}.repository.ts`, `core/data/lazy-repository.ts`; `core/mock/{mock-database,analytics-calc,mock-group,mock-analytics,mock-schedule}.repository…`, `mock-catalog-directory.repositories.ts`, `fixtures/academic.seed.ts`; `shared/models/analytics.model.ts`; `shared/services/breakpoint.service.ts`; `shared/utils/{loadable,attendance,date-utils,csv}.ts`; `shared/components/{progress-bar,callout,dialog,menu,page-header,pagination}/…`, `badge/count-pill`, `form/{field,range-calendar,search-input,segmented,select-field,stepper,switch}`; `features/director/**` (rutas, home, periods, groups, schedules).

### Validaciones (Fase 3)
- **Git:** rama `feat/frontend-director` = `origin/master` al inicio, sin merge/rebase.
- **Playwright del módulo Director** (`director-verify.mjs`, ~155 comprobaciones, todas correctas, 0 problemas de consola): rutas y sidebar; acceso denegado de Alumno/Profesor/Tutor a 6 rutas del Director; consistencia de datos (grupos del inicio = grupos de la lista, suma de alumnos por tarjeta = alumnos del inicio, alumnos del detalle = tarjeta, el grupo creado aparece en Inicio y Horarios); periodos (validaciones, crear con calendario, nombre generado, duplicado 409, Planeado, activar bloqueado con otro activo, cerrar con confirmación, activar, Ver, filtros y búsqueda, foco y Escape en el modal); móvil (bottom sheet anclado abajo, fechas nativas); grupos (asignar tutor, nuevo grupo, 409, mayúsculas, búsqueda, solo con alertas, inscribir alumno, CSV, acción de baja deshabilitada); horarios (fuera de jornada, colocar por clic, choque de grupo, de docente y de asignación, agregar materia, añadir clase, "Sin horario"); **sin desbordes en 320, 375, 390, 430, 440, 768, 1024, 1440 y 1920 px** en las 7 pantallas y los modales.
- **Regresión Fases 1–2:** verificación de autenticación original: 191/191.
- **Builds:** `npm run build` y `ng build -c demo` correctos (inicial 534.95 kB; transferido ≈95 kB; aviso de presupuesto en 600 kB). **`ng test`: 2/2** (las existentes; no se añadieron pruebas). Sin lint (no configurado).
- Los datos mock viven en memoria: **recargar la página los reinicia** (las pruebas navegan por la SPA para conservar el estado).
- Hallazgos corregidos al verificar: error previo del servidor tapaba el de validación local en "Añadir clase"; ancho del stepper de duración; espaciado vertical del Resumen; selector de periodo truncado.

### Limitaciones y pendientes de la Fase 3
1. Fidelidad visual comprobada por comparación visual con capturas, no píxel a píxel; fuente de la lista de grupos del Inicio: orden por nivel (Figma no define criterio).
2. Sin diseño en Figma (construido con el sistema visual): detalle de periodo ("Ver"), confirmaciones, inscribir alumno, agregar materia, ventana "Nuevo horario" adaptada, estados vacíos/errores.
3. Pestañas Materias, Profesores, Asistencia, Calificaciones y Alertas del detalle del grupo y los ítems Analytics, Alertas, Asignaciones de tutores y Auditoría del sidebar siguen como marcador (sin frames en el alcance).
4. Discrepancias backend: ver IMPLEMENTATION_PLAN (varios periodos activos; sin edición de periodos; sin baja de alumnos; sin listado de usuarios; sin mover/eliminar franjas; analytics por regla/alumno requiere paginar alertas; indicadores sin contrato).
5. Cifras de alertas por grupo altas respecto a Figma (datos sintéticos deterministas).
6. Los repositorios mock se cargan de forma diferida (chunk aparte); en producción la app seguirá fallando de forma explícita hasta existir la capa HTTP.
7. Mock: el bundle de la demo incluye los fixtures ficticios.
8. Pruebas unitarias de la Fase 3 pendientes para Ernesto (lista en MOCK_DATA_ARCHITECTURE.md).

### Referencias visuales locales (`.design-reference/phase3/`, ignorada por Git)
Figma (Chrome): `d-*` (11 frames de escritorio), `m-*` (inicio, periodos, sheets, dropdown, grupos, grupo resumen/alumnos, horario del grupo, nuevo horario, añadir clase). Capturas de la app: `app/*.png` y `app/final-*.png`.

### Node IDs consultados (Fase 3, vía Chrome)
Desktop: `66:3`, `69:960`, `72:3849`, `83:6248`, `83:6588`, `78:4528`, `83:5496`, `72:886`, `83:5148`, `83:5427`, `72:3765` (11/11). Mobile: `183:7804`, `183:6517`, `183:6738`, `183:6975`, `183:7136`, `183:7164`, `183:7336`, `183:11926`, `304:508`, `183:12006`, `183:12054`, `183:12084`, `325:239` y menú `225:4956` (Fase 1) (14/14). Todos corresponden a los elementos originales; no se encontraron frames nuevos del Director.

## Fase 4 — Módulo Profesor · ☑ completada (con limitaciones)

> Rama `feat/frontend-professor` (= `origin/master` `7c74b7e`, árbol limpio al inicio; los commits #3 y #4 del Director son idénticos). **Nada está commiteado.**
Bloques: 4.1 Modelos y repositorios ☑ · 4.2 Dashboard ☑ · 4.3 Grupos, materias y horario ☑ · 4.4 Asistencia ☑ · 4.5 Calificaciones ☑ · 4.6 Justificantes ☑ · 4.7 Validación integral ☑.

### 4.1 Modelos y repositorios · ☑
- Modelos: `attendance.model.ts`, `grades.model.ts` (`parseScore`, `categoryOfScore`), `justification.model.ts`, `SubjectEnrollment` en `academic.model.ts`.
- **Semilla ampliada** (`academic.seed.ts`; sigue siendo la única): ahora genera entidades REALES en lugar de hechos agregados — 1 962 inscripciones a materia, 3 unidades por materia, 3 924 calificaciones (2 unidades capturadas), 1 152 sesiones cerradas (16 por asignación), 31 392 registros de asistencia y 346 justificantes. `core/mock/facts.ts` DERIVA los hechos de Analytics de esas colecciones, así que lo que capture el Profesor se refleja en el Director. `MockDatabase.facts()` se memoiza por identidad de colección (toda mutación reemplaza el arreglo).
- Cuenta demo del Profesor (`10000002`) = `teachers[0]`: 4 asignaciones en el periodo activo (5A Inglés VII, 1A, 3A, 4A), 9 franjas y casos garantizados: 7 justificantes `PENDING_TEACHER`, 1 `PENDING_TUTOR`, rechazos y justificadas.
- Repositorios (interfaz + token + mock): `ATTENDANCE_REPOSITORY`, `GRADES_REPOSITORY`, `JUSTIFICATION_REPOSITORY`; `ATTENDANCE_DEMO_TOOLS` (solo mock: check-in QR y toque NFC simulados); `GroupRepository.listAssignmentStudents`. `MockActor` simula la autorización por rol y asignación: el docente solo ve sus grupos/asignaciones/franjas/justificantes; no modifica grupos, tutores, inscripciones, asignaciones ni franjas (403); Analytics y listado de inscripciones por grupo son 403 para él; capturar calificaciones y asistencia solo lo hace el docente responsable (ni siquiera el Director).
- Reglas replicadas del backend: una sesión abierta por asignación, captura manual solo PRESENT/LATE/ABSENT (`status_not_allowed`), cierre que genera ABSENT para quien no tiene registro, `record_justified`, rotación de QR que invalida el anterior (30 s), calificación única por unidad (`grade_exists`) y corrección por PATCH, rango 0–100 con 2 decimales, decisiones solo en `PENDING_TEACHER`, aprobar pasa la falta ABSENT→JUSTIFIED (`absence_not_eligible` si ya no es ABSENT), rechazar exige comentario.
- Verificado: `ng build` OK (inicial 535.59 kB); semilla se construye en ≈90 ms.

### 4.2 Dashboard · ☑ (Desktop `127:829`, Mobile `176:2`)
`features/professor/home/` (`professor-home.page.ts`, `dashboard.vm.ts` puro y probable con reloj inyectado, `professor-home.service.ts`). Clases de hoy = franjas del Director de SUS asignaciones del periodo activo (depende del día real; sin clases el fin de semana), próxima clase, asistencia pendiente (clases de hoy sin sesión), calificaciones pendientes (unidades sin capturar), justificantes `PENDING_TEACHER`, "Pendientes" (captura, revisión de justificantes, asistencia abierta) y "Iniciar/Continuar asistencia". Todo sale de repositorios compartidos. Ruta `/profesor/inicio`.

### 4.3 Grupos, materias y horario · ☑ (Desktop `122:3`, `131:4809`; Mobile `176:258`, `176:583`)
`features/professor/groups/` (tarjeta por asignación: horario, asistencia del grupo, próxima clase, "Pasar asistencia"; título → calificaciones; filtros búsqueda y periodo; paginación) y `features/professor/schedule/` (calendario semanal de solo lectura en escritorio, lista por día en móvil; "Descargar horario" = CSV en el navegador). Compartido nuevo: `edu-week-calendar` (+ paleta de materias); utilidades de horario movidas a `shared/utils` (reexportadas desde Director). El horario es el MISMO que arma el Director (verificado: Inglés VII 5A lunes 17:00–18:40). Rutas `/profesor/grupos`, `/profesor/horario`. El docente no modifica asignaciones ni franjas (403 en el mock). **Referencias guardadas:** `.design-reference/phase4/` (`d-inicio-127-829`, `m-inicio-176-2`, `d-grupos-122-3`, `d-horario-131-4809`, `m-grupos-176-258`, `m-horario-176-583`, `m-menu-225-4739`). Pendiente de comparar píxel a píxel.

### 4.4 Asistencia · ☑ (Desktop `131:3286`, `127:1723`; Mobile `22:3`, `27:7495` NFC, `27:9838` QR, `27:10017` MANUAL)
`features/professor/attendance/`: `attendance-select.page.ts` (En curso, banner de justificantes, Más tarde hoy, Finalizadas; `?materia=` desde "Pasar asistencia"), `start-session-dialog.component.ts` (sin frame: minutos de retardo, por defecto 15), `attendance-active.page.ts` (una pantalla con tres modos NFC | QR | Manual, no tres rutas; lista con ✓ ⏱ ✕, filtros, "Marcar a todos", "Finalizar" con confirmación; sesión cerrada = solo correcciones), `attendance-ui.ts`. Rutas `/profesor/asistencia` y `/profesor/asistencia/:sessionId`.
- **QR real:** dependencia nueva `qrcode-generator@2.0.4` (MIT, sin dependencias, con tipos; versión exacta). `edu-qr-code` dibuja la matriz como SVG. Contenido `{"s":sessionId,"t":token}` (`qrPayload`, recomendado por `FRONTEND_INTEGRATION.md`). El token rota cada 30 s (`QR_TTL_MS`, = `QR_TOKEN_TTL`) y cada rotación invalida el anterior; temporizador "Expira en mm:ss", "Regenerar QR" y "Pantalla completa" (Escape cierra).
- **DEMO claramente rotulada** ("Solo demostración"): `ATTENDANCE_DEMO_TOOLS` (solo mock) simula el check-in de un alumno con el token vigente y un toque NFC (método `NFC`). **El backend NO soporta NFC y no hay endpoint docente de check-in**; no valida red institucional ni autenticidad real del token (pendiente de integración).
- Registro manual: solo PRESENT/LATE/ABSENT; `JUSTIFIED` nunca; escritorio guarda cada clic; móvil acumula y "Guardar asistencia" (como Figma). "Marcar a todos" = N capturas (no hay endpoint masivo). Cerrar crea ABSENT para los alumnos sin registro. Correcciones permitidas también con la sesión cerrada (`record_justified` si la falta está justificada).

### 4.5 Calificaciones · ☑ (Desktop `128:2163`, `131:4330`; Mobile `176:687`, `176:904`)
`features/professor/grades/` (`grades-list.page.ts`, `grades-detail.page.ts`, `grades.vm.ts`) y `professor-assignments.service.ts`. Captura por unidad con validación del backend (0–100, ≤ 2 decimales, sin redondeo; `parseScore`), categorías NA/SA/DE/AU mostradas por celda, alta (POST) o corrección (PATCH) al "Guardar cambios", unidad sin captura = «—». **Discrepancias:** Figma usa escala 0–10 (backend 0–100); "Promedio" y "Estado" (Acreditada, No acreditada, Atención, Pendiente) no tienen contrato → **indicadores simulados** rotulados (supuestos en MOCK_DATA_ARCHITECTURE.md); el texto de "Reglas académicas" se reescribió con las reglas reales. Rutas `/profesor/calificaciones` y `/profesor/calificaciones/:assignmentId`.

### 4.6 Justificantes · ☑ (Desktop `131:3877`; Mobile `41:11418`, Status Sheet `41:11360`, Container `41:11358`)
`features/professor/justifications/justifications.page.ts`: maestro-detalle en escritorio; en móvil tarjetas + bottom sheet "Razón de la solicitud" (el "Container" es el contenedor de esa hoja, no una ruta). Solo `PENDING_TEACHER` de sus asignaciones es accionable; aprobar (confirmación) pasa la falta ABSENT→JUSTIFIED en la base compartida; rechazar exige comentario. Pestaña adicional "Con el tutor" (`PENDING_TUTOR`, no accionable; no está en Figma). Evidencia simulada (metadatos; la descarga entrega un texto de ejemplo). Ruta `/profesor/justificantes`.

### 4.7 Validación integral · ☑
- **Playwright (navegador real, reloj fijado a lunes 2026-11-23 16:40 salvo QR, que usa `clock.install` + `runFor`):** `professor-verify.mjs` → **208/208**; regresión `auth-verify.mjs` **191/191**; `director-verify.mjs` **155/155** (se hizo tolerante el selector del saludo, que cambia con la hora real). Consola sin errores ni advertencias. Cubre: rutas y sidebar, acceso denegado de Alumno/Tutor/Director a `/profesor/*` y del Profesor a `/director/*`, solo sus 4 asignaciones y bloqueo de asignaciones/sesiones ajenas, horario coincidente con el del Director, inicio de sesión, QR (SVG real, rota a los 30 s, regenerar, pantalla completa), NFC simulado, manual (sin JUSTIFIED), corrección, cierre (24 faltas generadas) y corrección con sesión cerrada, manual móvil con borrador, calificaciones (abc, 101, negativo, 3 decimales, coma, categorías 79.99/80/89.99/90/99.99/100, no borrar, captura masiva, corrección), justificantes (rechazo sin motivo, rechazo, aprobación → falta «Justificada» en la sesión de origen), bottom sheet móvil, y 9 anchos (320, 375, 390, 430, 440, 768, 1024, 1440, 1920) sin desborde horizontal.
- **Consistencia con el Director (comprobada):** la asistencia del grupo 5A cambia tras la sesión del profesor y el promedio general baja tras capturar calificaciones NA.
- **Builds/pruebas (secuenciales):** `npm run build` ✔, `npx ng build -c demo` ✔ (Initial total 560.11 kB; sin advertencia de presupuesto: el aviso de 600 kB no se supera y **no se cambió**), `npx ng test --watch=false` ✔ (2/2, no se añadieron pruebas unitarias). No hay lint configurado.
- **Crecimiento del bundle** 536 → 560 kB: nuevas pantallas del Profesor (lazy) + `qrcode-generator` (~20 kB, en el chunk de asistencia) + componentes compartidos movidos a `shared/`; presupuesto sin tocar.
- **Discrepancias con el backend:** sin NFC; sin check-in docente por QR; sin listado de usuarios; el docente no lista matrículas de grupo; `/terms` solo DIRECTOR pero el topbar lo llama para todos los roles; sin «marcar todos» masivo (N llamadas); Figma 0–10 vs backend 0–100; «Promedio/Estado» sin contrato; la demo QR no valida red institucional ni autenticidad del token.
- **Limitaciones:** NFC y evidencia son demostración; la decisión de móvil (borrador + «Guardar asistencia») difiere de escritorio (guarda al clic) por seguir a Figma; sin pruebas unitarias nuevas.
- Capturas de Figma y de la app en `.design-reference/phase4/` (ignorado por Git).

## Fase 4 Profesor · ☑  ·  Fase 5 Tutor · ☐  ·  Fase 6 Alumno · ☐  ·  Fase 7 Revisión · ☐

## Fase 5 — Módulo Tutor · ☑ completada (con limitaciones)

> Rama `feat/frontend-tutor` (= `origin/master` `954668a`, árbol limpio al inicio; verificado con comandos Git de solo lectura). **Nada está commiteado.** Referencias de Figma en `.design-reference/phase5/` (fuera de Git).
Bloques: 5.1 Modelos y repositorios ☑ · 5.2 Dashboard ☑ · 5.3 Alumnos ☑ · 5.4 Seguimientos ☑ · 5.5 Justificantes ☑ · 5.6 Alertas ☑ · 5.7 Estadísticas ☑ · 5.8 Validación integral ☑.

### Frames consultados con Chrome (Node IDs confirmados)
Desktop: Inicio `161:2153`, Mis alumnos `183:12840`, Alumno detalle `183:13221`, Justificantes `183:13667`, Seguimientos `183:14062`, Alertas `186:14270`, Alerta detalle `187:19220`, Estadísticas `186:14358`. Mobile: Inicio `201:2709`, Alumnos `201:2825`, Alumno detalle `201:3565` (visto), Seguimientos `201:3161`, Alertas `201:3256`, Alerta detalle `201:3411` (visto junto al frame vecino; la carga directa de Figma falló), Estadísticas `201:3503`, Status Sheet `201:3952`. Justificantes `201:3761` se vio completo en capturas vecinas (misma estructura que el del Profesor). Menú `225:5381`: referencia de la Fase 1.
**Hallazgos de Figma que el contrato no soporta (discrepancias):** el formulario de Seguimientos tiene 4 campos (Observación, Acción realizada, Acuerdo, Próxima revisión) y el backend guarda un solo `note` (≤ 4000) + `followup_date` (nunca futura); Alertas muestra «Severidad» (Media/Alta) que el backend NO define; «Marcar como resuelta» no existe (no hay endpoint de acuse ni de resolución: una alerta pasa a RESOLVED solo al recalcular); el detalle del alumno tiene 6 pestañas pero solo hay frame del Resumen; el frame móvil de Alertas termina con una tarjeta de grupo (5° Cuatrimestre · Tutor) sin equivalente de alerta.

### 5.1 Modelos y repositorios · ☑
Backend leído en modo lectura: `internal/tutoring`, `internal/analytics`, `api/openapi.yaml`, `docs/FRONTEND_INTEGRATION.md`.
- `shared/models/tutoring.model.ts` (`FollowUp`, `TutoringStudent`, `StudentOverview`, `composeNote/parseNote`, mensajes de error), `core/data/tutoring.repository.ts` (`TUTORING_REPOSITORY`), `core/mock/mock-tutoring.repository.ts` (autorización por relación actual, append-only, validaciones del backend).
- `core/mock/alert-rules.ts`: **única** implementación de las reglas de riesgo (GRADE_NA_UNIT, UNJUSTIFIED_ABSENCES, ATTENDANCE_DROP, PENDING_JUSTIFICATIONS; umbrales 3 / ventana 5 / 20 pp) + reconciliación idempotente (crear OPEN, refrescar, RESOLVED). La semilla la usa para generar las alertas iniciales (antes eran aproximaciones) y «Actualizar alertas» para recalcular.
- `AnalyticsRepository` + `alert(id)`, `recalculateAlerts(groupId, studentId?)`, filtro `student_id`; el mock aplica el alcance (TUTOR: sus grupos; DIRECTOR: todos; otros: 403) y cuenta seguimientos reales. `MockJustificationRepository` limita la bandeja del tutor a sus grupos. `MockActor` + `isTutorOnly/isTutor/isTutorOrDirector`. `MockDatabase.followUps`.
- Semilla: seguimientos para los grupos con tutor (9 alumnos del 5A; fechas y próximas revisiones), solicitudes pendientes de revisión del tutor en el 5A y alertas derivadas con las reglas reales. La cuenta demo (`10000003`) tutora el **5A** (27 alumnos activos; Figma dice 28).

### 5.2 Dashboard · ☑ (Desktop `161:2153`, Mobile `201:2709`)
`features/tutor/home/tutor-home.page.ts` + `tutor-data.service.ts` (orquesta repositorios compartidos; sin cálculos propios). Alumnos asignados (Tutoring), alertas abiertas (Analytics persistidas; «requieren atención» usa la **severidad simulada**), justificantes pendientes de SU revisión (`PENDING_TUTOR`), seguimientos con próxima revisión en 7 días (extensión demostrativa), «Casos que requieren revisión» y «Próximos seguimientos». Ruta `/tutor/inicio`.

### 5.3 Alumnos · ☑ (Desktop `183:12840`, `183:13221`; Mobile `201:2825`, `201:3565`)
`features/tutor/students/`: lista (búsqueda por nombre/matrícula, orden por columna, «Solo con alertas», filtro de grupo solo si tutora más de uno, paginación, CSV) y detalle con 6 pestañas (Resumen, Calificaciones, Asistencia, Justificaciones, Alertas, Seguimientos; **Figma solo trae el frame del Resumen**, las demás se construyeron con los mismos patrones). Solo lectura: el tutor no edita calificaciones ni asistencias. Una unidad sin captura se ve «—», nunca 0. Rutas `/tutor/alumnos` y `/tutor/alumnos/:studentId?grupo=&tab=`; el acceso a alumnos ajenos responde 403 («Sin acceso a este alumno»).

### 5.4 Seguimientos · ☑ (Desktop `183:14062`, Mobile `201:3161`)
`features/tutor/followups/tutor-followups.page.ts`. Formulario de Figma + contexto + historial; confirmación antes de guardar; errores por código del backend. Append-only (sin editar ni borrar). Observación/Acción/Acuerdo se componen en el único `note`; «Próxima revisión» es demostrativa. En móvil Figma rotula el botón «Ver horario»; aquí «Guardar seguimiento». Ruta `/tutor/seguimientos?alumno=&grupo=`.

### 5.5 Justificantes · ☑ (Desktop `183:13667`; Mobile `201:3761`, Status Sheet `201:3952`)
La bandeja del Profesor se generalizó a `features/justifications/justifications-board.component.ts` (`stage` = `TUTOR` | `TEACHER`): **una sola implementación** del flujo y del repositorio. El tutor decide solo `PENDING_TUTOR` de sus grupos; aprobar → `PENDING_TEACHER` (no justifica la falta); rechazar exige comentario → `TUTOR_REJECTED` (no avanza). `MockJustificationRepository` acota la bandeja del tutor a sus grupos. Ruta `/tutor/justificantes`.

### 5.6 Alertas · ☑ (Desktop `186:14270`, `187:19220`; Mobile `201:3256`, `201:3411`)
`features/tutor/alerts/`: lista (3 tarjetas, búsqueda, chips Todas/Abiertas/Resueltas, evidencia, severidad **simulada**, estado, fecha) y detalle con evidencia explicable por regla + `message` del backend + regla y umbral aplicados. «Actualizar alertas» = recálculo real por grupo (`recalculateAlerts`), muestra `evaluated_at`; las lecturas **no** recalculan. «Marcar como resuelta» de Figma se sustituyó por «Actualizar alertas del alumno» (no existe endpoint de resolución ni de acuse). Rutas `/tutor/alertas` y `/tutor/alertas/:alertId`.

### 5.7 Estadísticas · ☑ (Desktop `186:14358`, Mobile `201:3503`)
`features/tutor/stats/tutor-stats.page.ts`: barras CSS (sin librería) con tabla accesible, filtro de grupo si hay varios, «Hallazgos objetivos» derivados. Series simuladas (`uncontractedGroupSeries`). En móvil Figma las muestra plegadas; aquí desplegadas. Ruta `/tutor/estadisticas`.

### 5.8 Validación integral · ☑
- **Playwright (navegador real; reloj fijado a lunes 2026-11-23 16:40):** `tutor-verify.mjs` → **257/257**. Regresiones ejecutadas de nuevo: autenticación **191/191**, Director **155/155** (selector del saludo ya tolerante), Profesor **208/208** (tras generalizar la bandeja de justificantes). Consola sin errores ni advertencias. Cubre rutas y sidebar, acceso denegado entre roles (alumno, profesor y director a `/tutor/*`; tutor a `/profesor/*` y `/director/*`), alcance por grupo (alumno y alerta ajenos → sin acceso; inexistente → no encontrado), búsqueda/filtro/orden/CSV, detalle con 6 pestañas, escenarios A (calificación), B (falta y cierre), C (justificantes Tutor → Profesor → JUSTIFIED) y D (seguimientos append-only), alertas persistidas que no se recalculan solas + recálculo idempotente + consistencia con el Director (abiertas = antes + nuevas − resueltas), explicación de cada regla, estadísticas y cifras coincidentes entre pantallas, alcance dinámico (el Director asigna el 8A al tutor), 9 anchos (320–1920) sin desborde en todas las pantallas y pestañas, teclado/foco/Escape y bottom sheet.
- **Builds/pruebas (secuenciales):** `npm run build` ✔, `npx ng build -c demo` ✔, `npx ng test --watch=false` ✔ (2/2; no se añadieron pruebas unitarias). Initial total **567.58 kB** (Fase 4: 560.11 kB; +7.5 kB por modelos/utilidades compartidos y rutas del Tutor; las pantallas del Tutor son lazy). Sin advertencia de presupuesto (aviso en 600 kB); no se cambió.
- **Correcciones durante la validación:** (1) la semilla basada en reglas reales produce > 200 alertas en el periodo y el Inicio del Director las truncaba a 200 (límite de página del backend): `listAllAlerts` lee todas las páginas (regresión propia, corregida con un cambio mínimo); (2) desbordes a 320 px (tarjetas del resumen, caja de asistencia del detalle de alerta) y tabla `sr-only` de las gráficas que ensanchaba la página; (3) buscador colapsado en móvil.
- **Discrepancias con el backend:** Figma muestra «Severidad» y «Marcar como resuelta» (no existen; no hay endpoint de acuse ni resolución); «Próxima revisión» y los 3 campos del seguimiento (solo `note` + `followup_date`); promedios/variaciones/series semanales sin contrato; el tutor ve alumnos de periodos cerrados solo si siguen tutorados (la UI filtra al periodo vigente); la lista de alumnos del backend no trae asistencia ni alertas (se compone con Analytics: N+1 llamadas por grupo en HTTP); la bandeja de justificantes del Alumno aún no existe (Fase 6).
- **Limitaciones:** pestañas del detalle del alumno distintas de Resumen, y Alertas/Estadísticas móvil, sin frame completo en Figma; frames `201:3411`, `201:3761` y `225:5381` no se pudieron abrir directamente (ver arriba); la evidencia sigue siendo demostrativa; las fechas de próxima revisión sembradas dependen del 2026-11-23; la severidad es simulada.


## Fase 6 — Módulo Alumno · ☑ completada (con limitaciones)

> Rama `feat/frontend-student` (= `origin/master` `db0b275`, árbol limpio al inicio; verificado con comandos Git de solo lectura). **Nada está commiteado.** Referencias en `.design-reference/phase6/` (fuera de Git).
Bloques: 6.1 Modelos y repositorios ☑ · 6.2 Dashboard ☑ · 6.3 Asistencia ☑ · 6.4 Calificaciones ☑ · 6.5 Horario ☑ · 6.6 Justificantes ☑ · 6.7 Integración entre roles ☑ · 6.8 Validación integral ☑.

### Frames consultados con Chrome (inspección directa, todos)
Desktop: Inicio `134:5465`, Asistencia `151:2`, Calificaciones `133:5148`, Justificantes `159:1871`, Horario `159:1648`, Modal solicitar `156:59`, Modal consultar `158:1381`. Mobile: Inicio `183:11040`, Horario `183:11189`, Calificaciones `183:11207`, Justificantes `183:11391` (la primera carga falló y se repitió con éxito), Asistencia `183:11535`, Sheet solicitar `183:11724`, Sheet consultar `183:11770`. Menú `225:5196`: referencia de la Fase 1 (`.design-reference/phase1…/m-menu-student.png`), sin nueva consulta.
**Hallazgos de Figma que el contrato no soporta (discrepancias):** calificaciones en escala 0–10 (backend 0–100); «Promedio», «Estado» (Acreditada/No acreditada/Pendiente/En curso), «Materias · al corriente» y «+2.1 este período» sin contrato (simulados); la evidencia admite WebP (el backend solo PDF/JPG/PNG, ≤ 10 MiB, ≤ 5); «Seleccione el motivo» (lista) + «Descripción» frente a un único texto `reason`; «#JUS-1042» (el backend solo tiene UUID: se muestra un código derivado); la evidencia es obligatoria en Figma (el backend solo si `JUSTIFICATION_EVIDENCE_REQUIRED=true`); no existe pantalla de check-in por QR (se añadió una herramienta demo mínima); Figma dibuja la columna «Hora» y «Retardos · Últimos 30 días» que el backend no entrega tal cual (se calculan en el cliente).

### 6.1 Modelos y repositorios · ☑
Backend leído (solo lectura): `internal/attendance` (check-in, historial), `internal/justifications` (crear, decisiones, evidencia), `api/openapi.yaml`, `docs/FRONTEND_INTEGRATION.md`. La cuenta demo del Alumno (`22170001`) es `studentPool[0]`, inscrita en el **5A**, el mismo grupo del Tutor y del Profesor demo; `22170099` sigue sin grupo y con cambio obligatorio de contraseña.
- Contratos: `STUDENT_ATTENDANCE_REPOSITORY` (`history`, `checkIn`), `GradesRepository.studentGrades`, `JustificationRepository.create`. Mocks: `MockStudentAttendanceRepository` (check-in con las reglas reales: rol, sesión, abierta, periodo, token vigente, inscripción, duplicado; estado PRESENT/LATE decidido por el reloj del servidor), `studentGrades`, `create` (falta propia, ABSENT, sin solicitud abierta o aprobada, motivo ≤ 2000, ≤ 5 archivos PDF/JPG/PNG ≤ 10 MiB), alcance del alumno en justificantes.
- Alcance endurecido en el mock (compartido): `MockActor.canSeeGroup/canSeeAssignment/isStudent`; grupos, asignaciones, horarios y tablas de calificaciones ya no son visibles para quien no tiene relación (antes un alumno o tutor veía todo).
- Códigos de las decisiones alineados con el backend: `justification_finalized` y `wrong_review_stage` (antes `justification_not_pending`).
- Semilla: el alumno demo recibe casos garantizados (2 faltas elegibles en Inglés VII, 1 retardo, solicitudes pendiente de tutor / rechazada por tutor / justificada, otra falta elegible).
- Demo del Profesor: el panel QR muestra el contenido vigente `{"s","t"}` (campo de solo lectura, solo mock) para el check-in demo del Alumno.

### 6.2–6.6 Pantallas · ☑
`features/student/`: `home/student-home.page.ts` (Inicio), `attendance/{student-attendance.page,check-in-dialog.component}.ts`, `grades/student-grades.page.ts`, `schedule/student-schedule.page.ts` (+ vista compartida `features/schedule/schedule-view.component.ts`, ahora usada también por el Profesor), `justifications/{student-justifications.page,request-justification-dialog.component,request-detail-dialog.component}.ts`, `student-data.service.ts`, `student-format.ts`, `student.routes.ts`. Rutas `/alumno/inicio|horario|calificaciones|asistencia|justificantes`. Los modales de Figma son diálogos (bottom sheet en móvil), no rutas.

### 6.7 Integración entre roles · ☑ (misma instancia de `MockDatabase`, sin recargar entre roles)
- **A (calificación):** el Profesor captura la U3 (0) del grupo → el Alumno la ve con NA (distinta de «—») → el Tutor ve el mismo registro → el Director refleja NA +27 y unidades pendientes −27.
- **B (check-in QR):** el Profesor abre la sesión con retardo de 1 min, el reloj simulado avanza 70 s y regenera el QR → el Alumno prueba contenido ajeno, vacío, token inventado y sesión inexistente (rechazados), se registra con el QR vigente y el servidor le asigna RETARDO (no lo elige él) → duplicado rechazado → el Profesor ve el retardo con método QR → tras regenerar, el token anterior se rechaza → cierre (26 faltas) → QR de sesión cerrada rechazado → el Tutor ve +1 retardo → el Director ve las faltas del cierre. **B2:** QR de otro grupo → «No estás inscrito»; QR vencido (31 s sin rotación) → «venció»; con el QR vigente y dentro de la tolerancia → PRESENTE.
- **C (falta manual):** falta del Profesor → Alumno (+1, elegible) → Tutor (+1) → Director (≥ +20: ventana de 16 sesiones).
- **D (justificante completo), E (rechazo del Tutor), F (rechazo del Profesor):** se cumplen los 16 pasos pedidos: la solicitud nace en pendiente de tutor sin cambiar la asistencia; el Tutor la aprueba → pendiente de profesor (la falta sigue ABSENT, el Director no cambia); el Profesor la aprueba → el Alumno ve «Justificada» y la falta como JUSTIFIED (faltas −1 / justificadas +1 también en Tutor y Director). El rechazo del Tutor no avanza al Profesor y la falta permanece; el rechazo del Profesor deja la falta y permite solicitar de nuevo; los rechazos no cambian los conteos del Director.
- **G (horarios):** las franjas de Inglés VII 5A coinciden entre Alumno, Profesor y Director; el Director agrega una franja válida y aparece en Alumno y Profesor; un traslape en la misma asignación → 409 `schedule_overlap`.
- **H (alertas):** la captura del Profesor no cambia las alertas persistidas hasta que el Tutor recalcula (45 → 45 → 46); el Alumno no ve alertas, severidades ni seguimientos privados y `/tutor/alertas` le está denegada.

### 6.8 Validación integral · ☑
- **Playwright (navegador real; reloj fijo lunes 2026-11-23 16:40; el QR con reloj instalado + `runFor`):** `student-verify.mjs` → **235/235**. Regresiones ejecutadas de nuevo: autenticación **191/191**, Director **155/155**, Profesor **208/208**, Tutor **257/257**. Consola sin errores ni advertencias. Cubre rutas y accesos entre roles, información propia y coherencia entre pantallas, restricciones del repositorio (calificaciones/asistencia/solicitudes ajenas, capturar, decidir, listar inscripciones, agregar franjas, falta ajena), calificaciones y «—», los 8 escenarios, validaciones del formulario y de la evidencia, que la evidencia no queda en el almacenamiento del navegador, 9 anchos (320–1920) sin desborde en las 5 pantallas y los diálogos/sheets, teclado, foco, Escape y estados con texto.
- **Builds/pruebas (secuenciales):** `npm run build` ✔, `npx ng build -c demo` ✔, `npx ng test --watch=false` ✔ (2/2; no se añadieron pruebas unitarias). Initial total **579.64 kB** (Fase 5: 567.58 kB; +12 kB en el chunk principal cuya causa exacta no se aisló: el `main` no contiene código del Alumno ni mocks; se sospecha de cómo esbuild reparte código compartido entre rutas — queda para la revisión de rendimiento de la Fase 7). Sin advertencia de presupuesto (aviso en 600 kB); no se cambió.
- **Correcciones durante la validación:** formulario del check-in sin `ngSubmit` (enviaba el formulario y recargaba la página: ahora `submit` con `preventDefault`); selectores del script (cabeceras ocultas en móvil, retardos dentro de la ventana de 16 sesiones del Director); el script comprobaba un valor no definido por contrato (Director +N exacto).
- **Alcance endurecido (regresión de seguridad simulada, corregida):** antes un alumno o tutor podía leer tablas de calificaciones y asistencia de cualquier asignación en el mock; ahora `ownsAssignment/canSeeGroup/canSeeAssignment` respetan la relación. Las regresiones de Director, Profesor y Tutor lo confirman.
- **Discrepancias con el backend (inventario de la fase):** escala 0–10 (Figma) frente a 0–100; Promedio/Estado/Materias al corriente/Tendencia sin contrato; evidencia WebP; motivo + descripción frente a un solo `reason`; código `#JUS-1042`; evidencia obligatoria en Figma (opcional en el backend por defecto); sin pantalla de QR en Figma; el backend no lista las sesiones sin registro de un alumno (solo sus registros) y no entrega «Hora»/«retardos 30 días»; `network_not_allowed` y la autenticidad del token no se simulan; la analítica del Director usa una ventana de 16 sesiones por asignación (diseño mock previo).
- **Limitaciones:** sin cámara de escaneo (campo de pegado demo); evidencia solo metadatos; los motivos sembrados no pertenecen a la lista de Figma y se muestran como «Otro»; el aviso «Asistencia baja» y los demás avisos del Inicio son derivados locales; el causante de +12 kB queda sin aislar.

## Fase 7 — Hardening, auditoría y validación integral · ☑ completada (con limitaciones)

> Rama `feat/frontend-hardening` (= `origin/master` `bf4fb90`; árbol limpio tras `git restore angular.json` del usuario; `NG_CLI_ANALYTICS=false` en todo). **Nada está commiteado.** Informes: `FRONTEND_HARDENING_REPORT.md`, `BACKEND_CONTRACT_GAP_ANALYSIS.md`, `HTTP_INTEGRATION_PLAN.md`, `FRONTEND_VALIDATION_REPORT.md`. Capturas: `.design-reference/phase7/` (ignorada por Git).
Bloques: 7.1 Auditoría inicial ☑ · 7.2 Auditoría visual ◐ · 7.3 Funcional ☑ · 7.4 Seguridad ☑ · 7.5 Arquitectura ☑ · 7.6 Rendimiento ☑ · 7.7 Responsive y accesibilidad ◐ · 7.8 Dependencias ☑ · 7.9 Contratos ☑ · 7.10 Validación integral ☑ · 7.11 Documentación ☑.

- **7.1:** línea base medida (build 579.64 kB, 2 pruebas, `npm audit` 0). Hallazgos clasificados P0–P3 con evidencia en el informe de hardening (H-01…H-17).
- **7.2 (◐):** matriz de las 79 referencias en `FIGMA_INVENTORY.md` (66 con archivo de captura, 13 inspeccionadas en sesión). **Chrome no estaba conectado**: no hubo mediciones nuevas ni reinspección de `201:3411` y `201:3761` (siguen sin inspección directa). Sin comparación píxel a píxel.
- **7.3:** suites de los cuatro roles + escenarios A–H en verde; marcadores del Director tratados («Pronto» + aviso); pestañas pendientes del detalle de grupo documentadas.
- **7.4:** **P1 corregido** — el artefacto de production contenía credenciales demo, semilla y repositorios mock; ahora `mock-wiring.ts` (stub) se sustituye por `mock-wiring.enabled.ts` solo en development/demo. **P1 corregido** — el token de las herramientas demo ya no se registra fuera del mock (la pantalla de asistencia habría fallado en un build real). Auditoría de almacenamiento, `returnUrl` y cierre de sesión en `hardening.mjs`.
- **7.5:** sin ciclos ni archivos huérfanos (`npm run audit:imports`); `demo.page.ts` eliminado; `nav.icons.ts`; `mock-wiring.types.ts`.
- **7.6:** **P1 corregido** — iconos Lucide extraídos a datos (`npm run icons:generate`): Initial total 579.64 → **367.90 kB** (−36.5 %); H-04: la analítica del mock ya no usa una ventana de 16 sesiones para totales.
- **7.7 (◐):** nueve anchos sin desbordamiento en los cuatro roles; accesibilidad verificada de forma programática, **sin** herramienta automatizada ni medición de contraste (no se declara WCAG AA).
- **7.8:** `npm audit` 0 vulnerabilidades (completo y producción); sin cambios de versión.
- **7.9:** `BACKEND_CONTRACT_GAP_ANALYSIS.md` (matriz operación a operación, 26 discrepancias, bloqueadores D-05 y D-12) y `HTTP_INTEGRATION_PLAN.md` (sin código HTTP).
- **7.10:** regresiones 191 + 155 + 208 + 257 + 235 = 1046/1046 (mismo número que la Fase 6) + 38 de regresión de defectos; builds production/demo correctos; `ng test` 11/11 (2 existentes + 9 de integridad de la semilla).
- **7.11:** documentos creados/actualizados; scripts de verificación versionados en `scripts/` (`e2e/`, `generate-icons.mjs`, `audit-imports.mjs`).
- **Archivos nuevos relevantes:** `core/mock/mock-wiring*.ts`, `core/navigation/nav.icons.ts`, `shared/icons/lucide-icons.ts` (generado), `core/mock/fixtures/academic.seed.spec.ts`, `scripts/**`, 4 documentos.
- **Punto de continuación:** esperar autorización para la integración HTTP (Fase 8). Pendientes principales: decisiones D-05, D-12, D-13, D-18, D-26; reinspección de Figma (`201:3411`, `201:3761`); herramienta de accesibilidad; panel QR demo cargado con `@defer` (H-08).

