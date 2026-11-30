# Inventario de Figma — EDUTRAK

- Archivo: <https://www.figma.com/design/6XQ9NdLBIaU6ncl1KT32LF/EDUTRAK>
- File key: `6XQ9NdLBIaU6ncl1KT32LF`
- Páginas: **Desktop** `0:1` (34 frames, 1440 px de ancho) · **mobile** `22:2` (45 frames, 390/440 px)
- Fuente de nuevas consultas: **claude-in-chrome** (el MCP oficial de Figma alcanzó su límite en el plan Starter). Referencias locales en `.design-reference/` (ignorada por Git).
- Estado: inventario obtenido con `get_metadata` (solo frames de primer nivel de cada sección). El contexto
  detallado (`get_design_context`) se consulta **por rol, en su fase**, para no saturar el contexto.

> Estado de implementación: ☐ pendiente · ◐ parcial/temporal · ☑ implementado y verificado

## Hallazgos de diseño (aplican a todas las fases)

1. **No existe diseño de Login, perfil, cambio obligatorio de contraseña ni acceso denegado.** Se construirán con el sistema visual existente (Fase 2).
2. **Anchos móviles distintos:** Profesor y Director a 440 px; Alumno y Tutor a 390 px. Se trata como diseño fluido 320–440.
3. **Menú móvil por rol** con ancho propio: 312 px (Alumno, Tutor) y 352 px (Profesor, Director).
4. **Etiquetas e iconos del menú móvil difieren del sidebar de escritorio** (p. ej. "Calificaciones" ↔ "Mis calificaciones", `clipboard-list` ↔ `graduation-cap`). Ambas variantes están en `core/navigation/nav.config.ts`.
5. **El sidebar del Director (escritorio) tiene ítems sin pantalla en Figma:** Asignaciones de tutores, Analytics, Alertas, Auditoría. El menú móvil del Director solo trae Inicio, Periodos, Grupos y Horarios.
6. **Foto de perfil:** el Alumno en escritorio usa la inicial; Profesor, Director y Tutor usan foto. El menú móvil siempre usa foto. Solo se descargó un placeholder (`public/images/avatar-placeholder.jpg`).
7. **Estado colapsado del sidebar** (tirador `Sidebar Toggle`, 134:5667): no se consultó su frame colapsado; la versión de solo iconos es provisoria.
8. El logo del sidebar es un cuadrado `secondary` de 32 px (sin marca vectorial en los frames consultados).

## Tokens (Figma `get_variable_defs` sobre 134:5465)

| Variable Figma | Valor | Token CSS (`src/styles.css`) |
|---|---|---|
| Primary | `#029a7b` | `--color-primary` |
| Primary Light | `#6cc8b4` | `--color-primary-light` |
| Secondary | `#8a2d40` | `--color-secondary` |
| Text | `#17201f` | `--color-ink` |
| Secondary Text | `#646b72` | `--color-muted` |
| Bg color | `#f6f8f8` | `--color-canvas` |
| Surface | `#ffffff` | `--color-surface` |
| Border | `#d9e3e0` | `--color-border` |
| Transparent/Secondry Transparent | `#e6eaed` | `--color-divider` |
| Light/Light 500 | `#f7f7f7` | `--color-chip` |
| success / text badge success | `#e3f3ee` / `#065c46` | `--color-success-bg` / `-fg` |
| Warning badge / text badge warning | `#fbefd9` / `#8a5300` | `--color-warning-bg` / `-fg` |
| info badge / text badge info | `#e6eefc` / `#2457c5` | `--color-info-bg` / `-fg` |
| danger badge / text badge danger | `#fbe7e5` / `#b3261e` | `--color-danger-bg` / `-fg` |
| default badge | `#e6ecea` | `--color-neutral-bg` |
| Success/success-500 | `#22c55e` | `--color-online` |
| Radius/Rounded Medium | 6 | `--radius-control` |
| Padding X/px-4, Y/py-2 | 16, 8 | (utilidades Tailwind) |
| Shadows/Base/1 | 0 1 2 `#8080801a` | `--shadow-dot` |

Valores no variabilizados en Figma, tomados del código de diseño: tarjetas `rounded-[20px]` con sombra
`0 4px 10px rgba(8,121,93,.08)` (indicadores) y `0 6px 10px …` (paneles); drawer `8px 0 30px rgba(19,33,29,.18)`;
píldora de periodo `rgba(32,138,99,.12)` / `#208a63`. Tipografía: **Inter** (300–700). Iconos: **Lucide**.

## Layouts base consultados en la Fase 1

| Elemento | Node ID | Notas |
|---|---|---|
| Alumno · Inicio (Desktop) | `134:5465` | referencia visual del shell, tarjetas y paneles |
| Alumno · Sidebar | `134:5466` | 252 px; título 65 px; ítems 36 px |
| Alumno · Topbar | `134:5649` | 65 px; píldora periodo, campana, perfil, tirador |
| Alumno · Inicio (mobile) | `183:11040` (Topbar `183:11041`) | cabecera 64 px; tarjetas 174×209, rejilla 2 columnas gap 10 |
| Menú modal Alumno / Profesor / Director / Tutor | `225:5196` / `225:4739` / `225:4956` / `225:5381` | 312 / 352 / 352 / 312 px |
| Profesor · Inicio mobile / Desktop | `176:2` / `127:829` (Sidebar `127:830`) | capturas para comparación |
| Director · Inicio Desktop (Sidebar `66:4`) | `66:3` | sidebar con 4 grupos |
| Tutor · Inicio Desktop / mobile | `161:2153` / `201:2709` (Sidebar `161:2154`) | sidebar consultado con Chrome: iconos `user-round-group`, `file-text`, `spotlight`, `triangle-alert`, `chart-column` |

## Alumno (Student · Justifications)

| Pantalla | Desktop | Mobile | Ruta propuesta | Interacciones | Estado |
|---|---|---|---|---|---|
| Inicio | `134:5465` | `183:11040` | `/alumno/inicio` | indicadores, horario de hoy, avisos | ☑ |
| Horario | `159:1648` | `183:11189` | `/alumno/horario` | semana/día | ☑ |
| Mis calificaciones | `133:5148` | `183:11207` | `/alumno/calificaciones` | consulta por unidad/categoría | ☑ |
| Mi asistencia | `151:2` | `183:11535` | `/alumno/asistencia` | historial, QR check-in (simulado) | ☑ |
| Mis justificaciones | `159:1871` | `183:11391` | `/alumno/justificantes` | lista, filtros, abrir detalle | ☑ |
| Modal solicitar justificante | `156:59` (587 px) | `183:11724` (bottom sheet) | modal | formulario, adjuntos ≤10 MB | ☑ |
| Modal ver justificante | `158:1381` (587 px) | `183:11770` (bottom sheet) | modal | detalle, estado | ☑ |
| Menú móvil | — | `225:5196` | shell | navegación | ☑ |

> Fase 6: las 7 pantallas/modales Desktop y las 8 referencias Mobile del Alumno se implementaron y compararon con Chrome (capturas en `.design-reference/phase6/`, fuera de Git; todos los frames se inspeccionaron directamente, `183:11391` tras repetir la carga). Rutas: `/alumno/inicio|horario|calificaciones|asistencia|justificantes`. Los modales `156:59` / `158:1381` y sus bottom sheets `183:11724` / `183:11770` son diálogos dentro de Asistencia y Justificantes, no rutas. Menú móvil `225:5196`: referencia de la Fase 1. Hallazgos: escala 0–10 en Calificaciones (backend 0–100); «Promedio», «Estado», «Materias al corriente» y «+2.1 este período» sin contrato; evidencia con WebP (el backend solo PDF/JPG/PNG); motivo en lista + descripción (el backend guarda un solo texto); «#JUS-1042» solo existe como código derivado; sin pantalla de check-in QR en Figma (herramienta demo mínima añadida).

## Profesor (Professor · Attendance · Grades)

| Pantalla | Desktop | Mobile | Ruta propuesta | Interacciones | Estado |
|---|---|---|---|---|---|
| Inicio | `127:829` | `176:2` | `/profesor/inicio` | clases de hoy, pendientes | ☑ |
| Mis grupos y materias | `122:3` | `176:258` | `/profesor/grupos` | lista/filtro | ☑ |
| Asistencia | `131:3286` | `22:3` | `/profesor/asistencia` | iniciar sesión de asistencia | ☑ |
| Asistencia activa | `127:1723` | QR `27:9838` · MANUAL `27:10017` · NFC `27:7495` | `/profesor/asistencia/:sessionId` | QR rotativo (simulado), manual, **NFC simulado**, cerrar | ☑ |
| Calificaciones | `128:2163` | `176:687` | `/profesor/calificaciones` | por grupo | ☑ |
| Calificaciones · grupo específico | `131:4330` | `176:904` | `/profesor/calificaciones/:assignmentId` | captura/edición por unidad | ☑ |
| Horario | `131:4809` | `176:583` | `/profesor/horario` | consulta | ☑ |
| Justificantes | `131:3877` | `41:11418` (Solicitud de justificantes) | `/profesor/justificantes` | aprobar/rechazar | ☑ |
| Status Sheet / Container | — | `41:11360` / `41:11358` | bottom sheet «Razón de la solicitud» dentro de `/profesor/justificantes` (Container = su contenedor, no una ruta) | hoja de estado | ☑ |
| Menú móvil | — | `225:4739` | shell | navegación | ☑ |

> Fase 4: los 21 frames del Profesor se implementaron y compararon (capturas de Figma en `.design-reference/phase4/`, fuera de Git). Notas: Figma usa escala 0–10 en Calificaciones (el backend 0–100); «Promedio/Estado» son indicadores simulados; el modal «Iniciar asistencia» no tiene frame (se construyó con el diálogo común); la pestaña «Con el tutor» de Justificantes no está en Figma.

## Director (Director & Academic) · Fase 3 ☑

Los 25 frames del alcance (11 Desktop + 14 Mobile) se consultaron con Chrome y corresponden a los Node IDs originales. No se hallaron frames nuevos del Director. Capturas: `.design-reference/phase3/` (ignorada por Git).

| Pantalla | Desktop | Mobile | Ruta | Estado | Notas / diferencias Desktop ↔ Mobile |
|---|---|---|---|---|---|
| Inicio | `66:3` | `183:7804` | `/director/inicio` | ☑ | Desktop: 4 tarjetas + Panorama + Alertas + tabla de grupos. Mobile: "Analítica general", "Promedio General" y alertas (sin tabla) |
| Periodos académicos | `69:960` | `183:6517` | `/director/periodos` | ☑ | Desktop: tabla + pestañas de estado. Mobile: tarjetas + selector "Periodo" |
| Grupos | `72:3849` | `183:6738` | `/director/grupos` | ☑ | Cuadrícula de tarjetas; filtros en una o dos filas |
| Horarios | `83:6248` | `183:6975` | `/director/horarios` | ☑ | Mobile trae filtros Carrera/Turno sin soporte (no se ofrecen) |
| Horario del grupo | `83:6588` | `183:7136` | `/director/horarios/:groupId` | ☑ | Desktop: editor con calendario. Mobile: lista por día |
| Información del grupo · Resumen | `78:4528` | `183:7164` | `/director/grupos/:groupId` | ☑ | Mobile sin pestañas; "Hoy" en lugar de chips de primera clase |
| Información del grupo · Alumnos | `83:5496` | `183:7336` | `/director/grupos/:groupId/alumnos` | ☑ | Mobile: botón "Filtros" en lugar de chips |
| Modal / bottom sheet nuevo periodo | `72:886` | `183:11926` | diálogo | ☑ | Desktop con calendario de rango; Mobile sin calendario (el sheet trae FIN antes de INICIO: se usa INICIO→FIN) |
| Modal / bottom sheet nuevo grupo | `83:5148` | `183:12006` | diálogo | ☑ | El sheet móvil trae campos de otro flujo (Lista de alumnos, Horario, Sección): se usan los del modal Desktop |
| Modal / bottom sheet asignar tutor | `83:5427` | `183:12054` | diálogo | ☑ | — |
| Dropdown de acciones | `72:3765` (236 px) | `183:12084` (sheet) | menú | ☑ | "Editar" deshabilitada (backend); se añade "Activar periodo" |
| Ventana nuevo horario | — | `304:508` | diálogo | ◐ | Adaptada al contrato: elige grupo y abre su editor (Título/Siglas/Turno/Organizador no tienen equivalente) |
| Modal Añadir Clase | — | `325:239` | diálogo | ☑ | Se añade el campo Día; "Receso" no es dato del backend |
| Menú móvil | — | `225:4956` | shell | ☑ | Fase 1 |

**Interfaces del Director sin referencia directa de Figma (Fase 3):** detalle del periodo ("Ver"), confirmaciones (cerrar/activar periodo), "Inscribir alumno" (el botón existe, no su modal), "Agregar materia" (el botón existe, no su modal), estados vacíos/carga/error, mensajes (toasts), calendario de rango (existe en 72:886; su estado de teclado no).

**Propiedades no inspeccionables desde Chrome / aproximadas:** Dev Mode (CSS generado), valores exactos de la sombra "Shadow/xl" (se usó la sombra xl estándar), alturas de fila y anchos de columna de las tablas (medidos de capturas), color ámbar de la barra de asistencia baja (`#e0a82e`, estimado) y morado de la paleta de materias (`#ece8fb` / `#5b3bb5`, estimado).

## Tutor (Tutor · Analytics · Alerts · Audit)

| Pantalla | Desktop | Mobile | Ruta propuesta | Interacciones | Estado |
|---|---|---|---|---|---|
| Inicio | `161:2153` | `201:2709` | `/tutor/inicio` | casos a revisar, seguimientos | ☑ |
| Mis alumnos | `183:12840` | `201:2825` | `/tutor/alumnos` | búsqueda/filtro | ☑ |
| Mis alumnos · Alumno detalle | `183:13221` | `201:3565` | `/tutor/alumnos/:studentId` | resumen académico, nuevo seguimiento | ☑ |
| Justificantes | `183:13667` | `201:3761` (Solicitud de justificantes) | `/tutor/justificantes` | aprobar/rechazar con comentario | ☑ |
| Seguimientos | `183:14062` | `201:3161` | `/tutor/seguimientos` | historial, crear (no editable) | ☑ |
| Alertas | `186:14270` | `201:3256` | `/tutor/alertas` | registrar seguimiento, actualizar alertas (no hay reconocer/resolver en el backend) | ☑ |
| Alertas · Detalle | `187:19220` | `201:3411` | `/tutor/alertas/:alertId` | detalle | ☑ |
| Estadísticas | `186:14358` | `201:3503` | `/tutor/estadisticas` | gráficas (datos simulados) | ☑ |
| Status Sheet | — | `201:3952` | componente móvil | hoja de estado | ☑ |
| Menú móvil | — | `225:5381` | shell | navegación | ☑ |

> Fase 5: las 8 pantallas Desktop y las 10 referencias Mobile del Tutor se implementaron y compararon con Chrome (capturas en `.design-reference/phase5/`, fuera de Git). Frames móviles: `201:3411` y `201:3761` se vieron solo en capturas vecinas (la carga directa de `201:3411` falló) y el menú `225:5381` es la referencia de la Fase 1. Hallazgos: Figma pide 4 campos de seguimiento (el backend guarda un solo `note` + fecha); «Severidad» y «Marcar como resuelta» de Alertas no existen en el backend; el detalle del alumno trae 6 pestañas pero solo hay frame del Resumen; el frame móvil de Alertas termina en una tarjeta de grupo sin equivalente; Estadísticas móvil muestra tarjetas plegadas; el botón principal móvil de Seguimientos dice «Ver horario». «Status Sheet» `201:3952` es el bottom sheet «Razón de la solicitud» (no una ruta).

## Funcionalidades sin diseño o sin contrato (registro)

| Funcionalidad | Diseño | Contrato backend | Decisión |
|---|---|---|---|
| Login | ✘ | `POST /api/auth/login` | **Hecho en la Fase 2** con el sistema visual |
| Cambio obligatorio de contraseña | ✘ | `PATCH /api/auth/password` | **Hecho en la Fase 2** |
| Acceso denegado (403/404) | ✘ | códigos 403/404 | **Hecho en la Fase 2** (solo 403 por rol / sin interfaz) |
| Interfaz de Administrador | ✘ | `/api/admin/users…` | **Pospuesta**, soporte de rol conservado |
| Asistencia NFC | ✔ (mobile) | ✘ (no hay endpoint) | Simulación identificada |
| Auditoría / Analytics / Alertas / Asignaciones de tutores del Director | ítems de sidebar sin frame | Alertas/analytics sí; auditoría **no** | Registrar al llegar a la Fase 3 |
| Estado colapsado del sidebar | ✘ (no consultado) | — | Provisorio, verificar con Figma |
| Panel de notificaciones (campana) | ✘ | ✘ | Sin comportamiento hasta tener diseño |
| Menú de usuario / cerrar sesión (chevron del perfil) | ✘ | `POST /api/auth/logout` | **Hecho en la Fase 2** (escritorio: desplegable; móvil: pie del menú) |


## Interfaces creadas SIN referencia directa de Figma (Fase 2)

Figma no contiene ninguna pantalla de autenticación ni menú de usuario (confirmado en la Fase 0 y por Chrome). Se diseñaron con los
tokens, tipografía (Inter), iconos Lucide, radios y sombras existentes, sin rediseñar ninguna pantalla de los cuatro roles.
Capturas locales en `.design-reference/phase2/` (ignorada por Git).

| Interfaz | Archivo | Qué se reutilizó de Figma | Qué es nuevo |
|---|---|---|---|
| Marco de autenticación | `layouts/auth/auth-layout.component.ts` | Logotipo del sidebar (cuadro `secondary` + "EDUTRAK" + institución), colores `success-bg`/`primary`/`ink` | Composición: panel de marca (≥1024 px) + tarjeta de formulario; en móvil solo la tarjeta |
| Login | `features/identity/login/` | Tarjeta (radio 20, borde, `shadow-card`), botón primario 134:5627, avisos con pares `info`/`danger` | Campos, avisos, panel plegable de cuentas demo |
| Cambio de contraseña | `features/identity/change-password/` | Ídem | Tres campos, textos de ayuda |
| Acceso denegado | `features/identity/access-denied/` | Ídem + par `danger` | Icono `shield-alert` en círculo |
| Campo de formulario | `shared/components/form/input-field.component.ts` | Radio 8, borde `border`, texto `ink`/`muted` | Alto 44 px, icono inicial, mostrar/ocultar contraseña, estados de error |
| Botón secundario | `shared/components/button/` (`variant="secondary"`) | Mismas métricas del botón primario | Fondo `surface` + borde `border`. **Revisar al llegar a los modales (Fase 3)** |
| Menú de usuario (escritorio) | `layouts/shell/topbar.component.ts` | Bloque de perfil del topbar 134:5649 (intacto), `shadow-card-lg`, radio 12 | Desplegable con nombre, rol y "Cerrar sesión" |
| Cerrar sesión (móvil) | `layouts/shell/mobile-menu.component.ts` | Ítems de 56 px y tokens del menú 225:5196 | Pie del panel con una acción |

Decisiones sujetas a revisión por diseño: panel de marca del login, textos de apoyo, botón secundario y ubicación de "Cerrar sesión".

## Matriz de cobertura de las 79 referencias (Fase 7)

> Método de comparación común: **inspección visual** de la captura de Figma (obtenida con claude-in-chrome en las fases 3–6) frente a una captura de la aplicación en el mismo ancho (1440 px Desktop; 440 px Director/Profesor y 390 px Tutor/Alumno Mobile). **No se realizó comparación píxel a píxel.** En la Fase 7 NO se pudo consultar Figma de nuevo (la extensión de Chrome no estaba conectada): no hay mediciones nuevas; se reutilizó la evidencia archivada. Estado: ☑ implementado y comparado visualmente; ◐ implementado con adaptación documentada o sin inspección directa del frame. Evidencia: archivos en `.design-reference/` (ignorada por Git); «—» = sin archivo con ese Node ID (la referencia se inspeccionó en sesión o es una captura vecina).

| Rol | Pantalla | D/M | Node ID | Implementación | Evidencia archivada | Discrepancias / notas | Estado |
|---|---|---|---|---|---|---|---|
| Director | Inicio | Desktop | `66:3` | /director/inicio | phase3\d-inicio-66-3-chrome.jpg, phase3\d-inicio-66-3.png | — | ☑ |
| Director | Periodos académicos | Desktop | `69:960` | /director/periodos | phase3\d-periodos-69-960.jpg | — | ☑ |
| Director | Grupos | Desktop | `72:3849` | /director/grupos | phase3\d-grupos-72-3849.jpg | — | ☑ |
| Director | Horarios | Desktop | `83:6248` | /director/horarios | phase3\d-horarios-83-6248.jpg | — | ☑ |
| Director | Horario del grupo | Desktop | `83:6588` | /director/horarios/:groupId | phase3\d-horario-grupo-83-6588.jpg | — | ☑ |
| Director | Información del grupo · Resumen | Desktop | `78:4528` | /director/grupos/:groupId | phase3\d-grupo-resumen-78-4528.jpg | — | ☑ |
| Director | Información del grupo · Alumnos | Desktop | `83:5496` | /director/grupos/:groupId/alumnos | phase3\d-grupo-alumnos-83-5496.jpg | — | ☑ |
| Director | Modal nuevo periodo | Desktop | `72:886` | diálogo | phase3\d-modal-periodo-72-886.jpg | — | ☑ |
| Director | Modal nuevo grupo | Desktop | `83:5148` | diálogo | phase3\d-modal-grupo-83-5148.jpg | — | ☑ |
| Director | Modal asignar tutor | Desktop | `83:5427` | diálogo | phase3\d-modal-tutor-83-5427.jpg | — | ☑ |
| Director | Dropdown de acciones | Desktop | `72:3765` | menú | phase3\d-dropdown-72-3765.jpg | «Editar» deshabilitada (backend) | ☑ |
| Director | Inicio | Mobile | `183:7804` | /director/inicio | phase3\m-inicio-183-7804.jpg | — | ☑ |
| Director | Periodos académicos | Mobile | `183:6517` | /director/periodos | phase3\m-periodos-183-6517.jpg | — | ☑ |
| Director | Grupos | Mobile | `183:6738` | /director/grupos | phase3\m-grupos-183-6738.jpg | — | ☑ |
| Director | Horarios | Mobile | `183:6975` | /director/horarios | — | Filtros Carrera/Turno sin soporte | ☑ |
| Director | Horario del grupo | Mobile | `183:7136` | /director/horarios/:groupId | phase3\m-horario-grupo-183-7136.jpg | — | ☑ |
| Director | Información del grupo · Resumen | Mobile | `183:7164` | /director/grupos/:groupId | phase3\m-grupo-resumen-183-7164.jpg | — | ☑ |
| Director | Información del grupo · Alumnos | Mobile | `183:7336` | /director/grupos/:groupId/alumnos | phase3\m-grupo-alumnos-183-7336.jpg | — | ☑ |
| Director | Sheet nuevo periodo | Mobile | `183:11926` | bottom sheet | phase3\m-sheet-periodo-183-11926.jpg | INICIO→FIN | ☑ |
| Director | Sheet nuevo grupo | Mobile | `183:12006` | bottom sheet | phase3\m-sheet-grupo-183-12006.jpg | campos de otro flujo ignorados | ◐ |
| Director | Sheet asignar tutor | Mobile | `183:12054` | bottom sheet | phase3\m-sheet-tutor-183-12054.jpg | — | ☑ |
| Director | Sheet acciones | Mobile | `183:12084` | bottom sheet | phase3\m-dropdown-183-12084.jpg | — | ☑ |
| Director | Ventana nuevo horario | Mobile | `304:508` | diálogo | phase3\m-nuevo-horario-304-508.jpg | adaptada al contrato | ◐ |
| Director | Modal Añadir Clase | Mobile | `325:239` | diálogo | phase3\m-anadir-clase-325-239.jpg | se añade el campo Día | ☑ |
| Director | Menú móvil | Mobile | `225:4956` | shell | — | — | ☑ |
| Profesor | Inicio | Desktop | `127:829` | /profesor/inicio | phase4\d-inicio-127-829.png | — | ☑ |
| Profesor | Mis grupos | Desktop | `122:3` | /profesor/grupos | phase4\d-grupos-122-3.jpg | — | ☑ |
| Profesor | Asistencia | Desktop | `131:3286` | /profesor/asistencia | phase4\d-asistencia-131-3286.jpg | — | ☑ |
| Profesor | Asistencia activa | Desktop | `127:1723` | /profesor/asistencia/:sessionId | phase4\d-asistencia-activa-127-1723.jpg | — | ☑ |
| Profesor | Calificaciones | Desktop | `128:2163` | /profesor/calificaciones | phase4\d-calificaciones-128-2163.jpg | — | ☑ |
| Profesor | Calificaciones de grupo | Desktop | `131:4330` | /profesor/calificaciones/:assignmentId | phase4\d-calificaciones-grupo-131-4330.jpg | escala 0–10 en Figma | ☑ |
| Profesor | Horario | Desktop | `131:4809` | /profesor/horario | phase4\d-horario-131-4809.jpg | — | ☑ |
| Profesor | Justificantes | Desktop | `131:3877` | /profesor/justificantes | phase4\d-justificantes-131-3877.jpg | — | ☑ |
| Profesor | Inicio | Mobile | `176:2` | /profesor/inicio | phase4\m-grupos-176-258.jpg, phase4\m-inicio-176-2.png | — | ☑ |
| Profesor | Grupos | Mobile | `176:258` | /profesor/grupos | phase4\m-grupos-176-258.jpg | — | ☑ |
| Profesor | Horario | Mobile | `176:583` | /profesor/horario | phase4\m-horario-176-583.jpg | — | ☑ |
| Profesor | Calificaciones | Mobile | `176:687` | /profesor/calificaciones | — | — | ☑ |
| Profesor | Calificaciones de grupo | Mobile | `176:904` | /profesor/calificaciones/:assignmentId | — | — | ☑ |
| Profesor | Solicitud de justificantes | Mobile | `41:11418` | /profesor/justificantes | phase4\m-justificantes-41-11418.jpg | — | ☑ |
| Profesor | Asistencia | Mobile | `22:3` | /profesor/asistencia | phase4\d-grupos-122-3.jpg, phase4\m-asistencia-22-3.jpg | — | ☑ |
| Profesor | Asistencia · QR | Mobile | `27:9838` | pestaña QR | — | — | ☑ |
| Profesor | Asistencia · MANUAL | Mobile | `27:10017` | pestaña Manual | — | — | ☑ |
| Profesor | Asistencia · NFC | Mobile | `27:7495` | pestaña NFC (demo) | — | NFC sin contrato | ◐ |
| Profesor | Status Sheet | Mobile | `41:11360` | bottom sheet «Razón de la solicitud» | — | — | ☑ |
| Profesor | Container | Mobile | `41:11358` | contenedor del sheet | — | — | ☑ |
| Profesor | Menú móvil | Mobile | `225:4739` | shell | phase4\m-menu-225-4739.png | — | ☑ |
| Tutor | Inicio | Desktop | `161:2153` | /tutor/inicio | phase5\d-inicio-161-2153.jpg | — | ☑ |
| Tutor | Mis alumnos | Desktop | `183:12840` | /tutor/alumnos | phase5\d-alumnos-183-12840.jpg | — | ☑ |
| Tutor | Detalle del alumno | Desktop | `183:13221` | /tutor/alumnos/:studentId | phase5\d-alumno-detalle-183-13221.jpg | solo Resumen tiene frame | ☑ |
| Tutor | Justificantes | Desktop | `183:13667` | /tutor/justificantes | phase5\d-justificantes-183-13667.jpg | — | ☑ |
| Tutor | Seguimientos | Desktop | `183:14062` | /tutor/seguimientos | phase5\d-seguimientos-183-14062.jpg | 4 campos vs `note` | ☑ |
| Tutor | Alertas | Desktop | `186:14270` | /tutor/alertas | phase5\d-alertas-186-14270.jpg | severidad simulada | ☑ |
| Tutor | Detalle de alerta | Desktop | `187:19220` | /tutor/alertas/:alertId | phase5\d-alerta-detalle-187-19220.jpg | «Marcar como resuelta» sin endpoint | ☑ |
| Tutor | Estadísticas | Desktop | `186:14358` | /tutor/estadisticas | phase5\d-estadisticas-186-14358.jpg | series simuladas | ☑ |
| Tutor | Inicio | Mobile | `201:2709` | /tutor/inicio | phase5\m-inicio-201-2709.jpg | — | ☑ |
| Tutor | Mis alumnos | Mobile | `201:2825` | /tutor/alumnos | phase5\m-alumnos-201-2825.jpg | — | ☑ |
| Tutor | Detalle del alumno | Mobile | `201:3565` | /tutor/alumnos/:studentId | phase5\m-alumno-detalle-201-3565.jpg | — | ☑ |
| Tutor | Seguimientos | Mobile | `201:3161` | /tutor/seguimientos | phase5\m-seguimientos-201-3161.jpg | botón «Ver horario» en Figma | ☑ |
| Tutor | Alertas | Mobile | `201:3256` | /tutor/alertas | phase5\m-alertas-201-3256.jpg | frame termina en tarjeta de grupo | ☑ |
| Tutor | Detalle de alerta | Mobile | `201:3411` | /tutor/alertas/:alertId | — | NO inspeccionado directamente | ◐ |
| Tutor | Estadísticas | Mobile | `201:3503` | /tutor/estadisticas | phase5\m-estadisticas-201-3503.jpg | tarjetas plegadas en Figma | ☑ |
| Tutor | Justificantes | Mobile | `201:3761` | /tutor/justificantes | — | NO inspeccionado directamente | ◐ |
| Tutor | Status Sheet | Mobile | `201:3952` | bottom sheet | phase5\m-status-sheet-201-3952.jpg | — | ☑ |
| Tutor | Menú móvil | Mobile | `225:5381` | shell | — | referencia de la Fase 1 | ☑ |
| Alumno | Inicio | Desktop | `134:5465` | /alumno/inicio | phase6\d-inicio-134-5465.jpg | — | ☑ |
| Alumno | Asistencia | Desktop | `151:2` | /alumno/asistencia | phase6\d-asistencia-151-2.jpg | — | ☑ |
| Alumno | Calificaciones | Desktop | `133:5148` | /alumno/calificaciones | phase6\d-calificaciones-133-5148.jpg | escala 0–10 en Figma | ☑ |
| Alumno | Justificantes | Desktop | `159:1871` | /alumno/justificantes | phase6\d-justificantes-159-1871.jpg | — | ☑ |
| Alumno | Horario | Desktop | `159:1648` | /alumno/horario | phase6\d-horario-159-1648.jpg | — | ☑ |
| Alumno | Modal solicitar justificante | Desktop | `156:59` | diálogo | phase6\d-modal-solicitar-156-59.jpg | WebP no admitido por el backend | ☑ |
| Alumno | Modal consultar justificante | Desktop | `158:1381` | diálogo | phase6\d-modal-consultar-158-1381.jpg | — | ☑ |
| Alumno | Inicio | Mobile | `183:11040` | /alumno/inicio | phase6\m-inicio-183-11040.jpg | — | ☑ |
| Alumno | Horario | Mobile | `183:11189` | /alumno/horario | phase6\m-horario-183-11189.jpg | — | ☑ |
| Alumno | Calificaciones | Mobile | `183:11207` | /alumno/calificaciones | phase6\m-calificaciones-183-11207.jpg | — | ☑ |
| Alumno | Justificantes | Mobile | `183:11391` | /alumno/justificantes | phase6\m-justificantes-183-11391.jpg | — | ☑ |
| Alumno | Asistencia | Mobile | `183:11535` | /alumno/asistencia | phase6\m-asistencia-183-11535.jpg | — | ☑ |
| Alumno | Sheet solicitar justificante | Mobile | `183:11724` | bottom sheet | phase6\m-sheet-solicitar-183-11724.jpg | — | ☑ |
| Alumno | Sheet consultar justificante | Mobile | `183:11770` | bottom sheet | phase6\m-sheet-consultar-183-11770.jpg | — | ☑ |
| Alumno | Menú móvil | Mobile | `225:5196` | shell | — | referencia de la Fase 1 | ☑ |

Totales: Director Desktop 11; Director Mobile 14; Profesor Desktop 8; Profesor Mobile 13; Tutor Desktop 8; Tutor Mobile 10; Alumno Desktop 7; Alumno Mobile 8 = 79.
