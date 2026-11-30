# Arquitectura de datos mock

Objetivo: pantallas funcionales con datos ficticios y coherentes, y poder sustituir los mocks por HTTP real
**sin tocar la lógica visual**. Todos los datos son inventados; ningún nombre, matrícula o correo corresponde a
personas reales (correos con dominio `.invalid`).

## Capas

```
Pantalla / componente  ──inyecta──▶  InjectionToken<Repositorio>     (core/data/*.repository.ts)
                                         │ provideDataSources() elige según environment.dataSource
                       ┌─────────────────┴──────────────────┐
              MockXxxRepository (core/mock)        HttpXxxRepository (futuro, core/http)
                       │                                      │
              fixtures tipadas (core/mock/fixtures)    HttpClient + interceptores → API Go
```

- **Modelos** (`shared/models`): reflejan los schemas de `api/openapi.yaml` con los mismos nombres de campo (snake_case), de modo que
  un repositorio HTTP devuelve el JSON sin mapeo. Hoy: `User`, `Term`, `Group`, `ApiList<T>`, `Paginated<T>`, `ApiErrorBody`.
- **Repositorios** (`core/data`): una interfaz + un `InjectionToken` por agregado. Hoy: `TermRepository` / `TERM_REPOSITORY`
  (referencia del patrón). Devuelven `Observable` (igual que `HttpClient`) para que el cambio sea transparente.
- **Mocks** (`core/mock`): implementan la interfaz leyendo de fixtures y respondiendo con `mockResponse()` (latencia 250 ms
  para poder ver estados de carga). Los fixtures nunca se importan desde componentes.
- **Registro** (`core/data/provide-data-sources.ts`): `useFactory` según `APP_ENV.dataSource`. Para conectar el backend se añade
  la implementación HTTP en el `else` de cada token y se elimina el `throw` "no implementado".

## Estado actual (Fase 1)

| Archivo | Contenido |
|---|---|
| `core/mock/fixtures/terms.fixture.ts` | 3 periodos: `Ene–Abr 2026` (closed), `Sep–Dic 2026` (**active**), `Ene–Abr 2027` (draft) |
| `core/mock/fixtures/users.fixture.ts` | `MOCK_ACCOUNTS`: 5 cuentas ficticias (usuario + contraseña de demo): Alumno, Docente, Tutor, Director y un Alumno con cambio obligatorio de contraseña |
| `core/mock/mock-auth.api.ts` | `MockAuthApi` (implementa `AuthApi`): login, refresh, logout, me, changePassword, restore |
| `core/mock/mock-term.repository.ts` | `list()`, `getActive()` |
| `core/mock/simulate-latency.ts` | `mockResponse(value, ms)` |

El topbar muestra "Sep–Dic 2026 · Activo" leyendo `TERM_REPOSITORY.getActive()`.

## Datos académicos del módulo Director (Fase 3)

```
Pantallas / servicios de feature ──inyectan──▶ tokens de repositorio (core/data)
   TERM · GROUP · SCHEDULE · CATALOG · DIRECTORY · ANALYTICS
        │ provideDataSources(): lazyRepository(() => import(mock))   (chunk diferido)
        ▼
   Mock*Repository (core/mock)  ──leen/escriben──▶  MockDatabase (en memoria)  ◀── buildSeed() (academic.seed.ts)
```

- **Una sola fuente** para todos los roles: `academic.seed.ts` genera con PRNG determinista 4 periodos (cerrado, cerrado, **activo**, planeado), 20 grupos (12 en el activo; `8A` sin tutor), ~325 alumnos activos (más 7 sin grupo, incluida la cuenta `22170099`), 5 tutores y ~18 docentes (la cuenta demo de cada rol está dentro), 66 materias de currículo (nivel 5 con los nombres de Figma), ~120 asignaciones docentes, ~160 franjas **sin choques de grupo ni de docente**, hechos por alumno×materia (2 calificaciones de 3 unidades; asistencia de las últimas 4 semanas y las 4 previas) y alertas persistidas derivadas con las reglas del backend (`GRADE_NA_UNIT`, `UNJUSTIFIED_ABSENCES`, `ATTENDANCE_DROP`; `PENDING_JUSTIFICATIONS` sin datos todavía). IDs fijos por entidad para que lo usen Profesor, Tutor y Alumno.
- **Cálculos** (`analytics-calc.ts`, `shared/utils/attendance.ts`): categorías NA < 80 / SA / DE / AU = 100; asistencia ajustada por justificantes `(P+R)/(P+R+F)`, sin denominador → `null`; sumas de numeradores y denominadores (nunca promedio de porcentajes). Promedio y variaciones: solo mock (`UncontractedIndicators`).
- **Operaciones simuladas** (errores con los códigos del backend vía `ApiError`): crear periodo (`term_name_taken`, `invalid_dates`), activar/cerrar (`invalid_term_transition`), crear grupo (`group_code_taken`, `term_closed`, `career_inactive`, `invalid_tutor`, `invalid_level`; código en mayúsculas), asignar/quitar tutor, inscribir alumno (`already_enrolled`, `invalid_student`), crear asignación docente (`teaching_assignment_exists`, `subject_not_in_curriculum`, `invalid_teacher`), añadir franja (`schedule_overlap`, `invalid_time_range`, `invalid_day_of_week`). Todas actualizan `MockDatabase` y se reflejan en Inicio, Grupos, Detalle y Horarios.
- **Solo mock (sin endpoint):** `DirectoryRepository` (listado de tutores/profesores/alumnos) y `uncontractedIndicators`.
- **Cómo conectar el backend:** implementar cada `Http*Repository` y sustituir el `throw` de `mock()` en `provideDataSources`; las pantallas no cambian. Recargar el navegador reinicia los datos (no hay persistencia).

## Plan de crecimiento (fases 3–6)

Se añadirán, siguiendo el mismo patrón, fixtures y repositorios para: alumnos, profesores, tutores, grupos, materias,
horarios, inscripciones, calificaciones (0–100 con ≤2 decimales y `category` NA/SA/DE/AU provista por el "backend"),
sesiones y registros de asistencia (`PRESENT|LATE|ABSENT|JUSTIFIED`), justificantes (`PENDING_TUTOR|PENDING_TEACHER|
TUTOR_REJECTED|TEACHER_REJECTED|JUSTIFIED`), seguimientos tutoriales, alertas (`OPEN|ACKNOWLEDGED|RESOLVED`,
reglas `GRADE_NA_UNIT|UNJUSTIFIED_ABSENCES|ATTENDANCE_DROP|PENDING_JUSTIFICATIONS`) e indicadores.

Reglas de coherencia: los UUID de fixtures son fijos y se referencian por id (un alumno de un grupo conserva nombre,
matrícula y grupo en calificaciones, asistencias y justificantes). Las mutaciones simuladas (crear, aprobar, rechazar,
capturar) viven en un **store en memoria** dentro del repositorio mock, para que se reflejen en todas las pantallas.
Reglas del backend a respetar en mock: seguimientos inmutables; calificación existente → 409 `grade_exists` (usar PATCH);
rechazos con comentario obligatorio; el cliente no calcula promedios ni recategoriza.

## Autenticación simulada (Fase 2)

```
LoginPage / ChangePasswordPage / topbar / guards
        │ usan                                   (nunca importan fixtures ni el mock)
   AuthService (core/auth)  ──── SessionStore (Signals, tokens SOLO en memoria)
        │                  └──── SESSION_PERSISTENCE (pista de sesión demo en sessionStorage)
        │ inyecta
   AUTH_API: InjectionToken<AuthApi>    ← provideAuth() según environment.mockAuth
        ├── MockAuthApi (core/mock)      mockAuth = true  (development / demo)
        └── HttpAuthApi (futuro)         mockAuth = false (production: hoy lanza un error explícito)
```

`AuthApi` replica `/api/auth/{login,refresh,logout,me,password}` con los mismos DTO (snake_case) y errores (`AuthError`: estado + código
del backend). Para conectar el backend: crear `HttpAuthApi` (HttpClient + interceptor de `Authorization` y manejo de 401/403
`password_change_required`) y sustituir el `throw` de `provideAuth()`. Nada más debe cambiar.

### Cuentas ficticias de demostración

| Rol (lo decide la respuesta del servicio, no la UI) | Número institucional | Contraseña | Entra en |
|---|---|---|---|
| Alumno | `22170001` | `demo-alumno-2026` | `/alumno/inicio` |
| Profesor (TEACHER) | `10000002` | `demo-docente-2026` | `/profesor/inicio` |
| Tutor | `10000003` | `demo-tutor-2026` | `/tutor/inicio` |
| Director | `10000004` | `demo-director-2026` | `/director/inicio` |
| Alumno con cambio obligatorio | `22170099` | `demo-temporal-2026` | `/cambiar-contrasena` → `/alumno/inicio` |

Son datos inventados (correos `@demo.edutrak.invalid`); no corresponden a personas reales. En `development` y `demo` el login muestra un
panel plegable "Cuentas de demostración" (rellena los campos; no elige rol). Lo alimenta el token `DEMO_ACCOUNT_HINTS`, vacío en producción.

### Comportamiento del mock (documentado para no confundirlo con el backend)

- Todo el estado vive en memoria: **recargar la página reinicia contraseñas cambiadas y bloqueos**.
- Tokens opacos (`mock-access.<uuid>`, `mock-refresh.<uuid>`); el refresh es de un solo uso, como en el contrato.
- Access token de 15 min con renovación silenciosa 30 s antes; **vida máxima de la sesión demo: 30 min** (el refresh no la extiende), para poder probar la expiración.
- Rate limit simulado: 5 fallos por número institucional → 429 `rate_limited` con `Retry-After` de 30 s (los umbrales reales del backend no están en el contrato).
- 401 idéntico para contraseña incorrecta y cuenta inexistente. Cambio de contraseña: 401 si la actual es incorrecta; 422 `weak_password` (<10 caracteres o >128 bytes) y `same_password`.
- Persistencia demo: solo `{userId, mustChangePassword, refreshExpiresAt}` en `sessionStorage` (clave `edutrak.demo.session-hint`). **Nunca contraseñas ni tokens.**
  Tras recargar, `AuthApi.restore()` vuelve a resolver usuario y roles desde el mock; la pista no concede roles. No es un mecanismo de seguridad.
- El bundle de producción sigue incluyendo los fixtures ficticios (código inerte: `provideAuth` no los usa con `mockAuth=false`). Pendiente
  decidir si se excluyen con `fileReplacements` cuando exista la capa HTTP.

## Qué podrá probarse (para el responsable de testing)

**Fase 1.** Funciones/servicios puros y sin DOM: `assertSafeEnvironment`, `greetingFor`/`longDayLabel`, `buildProfile`/`initialsOf`,
`isUiRole`, `navPathsFor`/`ROLE_NAVIGATION`, `ToastService`, `MockTermRepository.getActive()`.
Componentes: `StatCardComponent`, `BadgeComponent`, `SidebarComponent` (activo/colapsado), `MobileMenuComponent` (abrir/cerrar/ESC),
`ShellLayout` (rol inválido → alumno).

**Fase 2 — para la suite de Ernesto** (no se escribieron pruebas; solo se verificó con Playwright, ver FRONTEND_PROGRESS.md):

| Pieza | Qué conviene probar |
|---|---|
| `core/auth/auth.validators.ts` | `passwordRuleViolation` (9/10 caracteres, 128 vs 129 bytes con caracteres multibyte), `institutionalNumberValidator` (7/8/9 dígitos, letras, espacios), `newPasswordValidator`, `passwordChangeGroupValidator` (`mismatch`, `samePassword`) |
| `core/auth/role-routing.ts` | `uiRolesOf`/`primaryUiRole` (prioridad con varios roles; ADMIN solo → `null`), `homePathFor`, `sanitizeReturnUrl` (`//host`, `https://`, `\`, vacío), `postLoginUrl` (cambio pendiente, returnUrl de otro rol, sin interfaz) |
| `core/auth/session.store.ts` | `set`/`updateUser`/`clear`, computados `mustChangePassword`, `uiRoles`, `primaryRole` |
| `core/auth/auth.service.ts` | login → store + pista; `signOut` limpia aunque falle el servidor; `sessionStatus` (`none`/`active`/`expired`); renovación silenciosa y expiración con temporizadores falsos (`vi.useFakeTimers`); `restore` con pista caducada/corrupta; `changePassword` refresca el usuario |
| `core/auth/auth.guards.ts` | `authGuard` (sin sesión, vencida, cambio pendiente), `roleGuard`/`roleChildGuard` (rol de ancestro), `guestGuard`, `passwordChangeGuard`, `homeRedirectGuard` |
| `core/auth/session-persistence.ts` | `DemoSessionPersistence` con `sessionStorage` no disponible, JSON corrupto o forma inválida |
| `core/auth/provide-auth.ts` | con `mockAuth=false` falla al resolver `AUTH_API` y `DEMO_ACCOUNT_HINTS` queda vacío |
| `core/mock/mock-auth.api.ts` | 401 idéntico, 429 tras 5 fallos y desbloqueo a los 30 s, refresh de un solo uso, tope de 30 min, `restore` sin conceder roles |
| `features/identity/*` | `LoginPage` (validaciones, no duplicar envíos, mensajes por error, foco), `ChangePasswordPage` (mapeo de 401/422), `AccessDeniedPage` (variantes de `motivo`), `InputFieldComponent` (aria-*, mostrar/ocultar) |
| `layouts/shell` | `TopbarComponent` (abrir/Escape/clic fuera/emitir `signOut`), `MobileMenuComponent` (emitir `signOut`) |

**Fase 3 — para la suite de Ernesto** (no se escribieron pruebas; verificado con Playwright, ver FRONTEND_PROGRESS.md):

| Pieza | Qué conviene probar |
|---|---|
| `features/director/home/dashboard.vm.ts` | `buildDashboard`: periodo anterior y delta de grupos, alumnos con alertas distintos, alertas por regla, ordenación de grupos, sin periodo activo |
| `features/director/groups/groups.vm.ts` | `sectionOf` ("5A"→"A", "10"→""), `buildGroupCards`, `matchesGroupQuery` |
| `features/director/periods/term-utils.ts`, `shared/utils/date-utils.ts` | `termNameFromRange` (mismo año / cruce de año), `weeksOf`/`inclusiveDays` (103 días → 15 semanas), fechas inválidas |
| `features/director/schedules/schedule-grid.ts` | `moduleStarts`, `snapToModule`, `validatePlacement` (jornada, descanso, grupo, docente, asignación), `placedMinutes` |
| `core/mock/*` | cada operación y su código de error; consistencia entre repositorios tras mutar; `analytics-calc` (límites 79.99/80/89.99/90/100) |
| `core/data/lazy-repository.ts` | primera llamada instancia una sola vez; métodos reenvían el observable |
| `shared/utils/{loadable,csv,attendance}.ts` | recarga cancela la consulta; escape de CSV; `attendancePct` sin denominador |
| `shared/components/dialog` | foco inicial, atrapar Tab, Escape, `dismissable=false`, retorno de foco |
| `action-menu`, `pagination`, `range-calendar`, `segmented`, `stepper` | teclado (flechas/Inicio/Fin/RePág), límites, selección de rango |
| `features/director/**` (pantallas y diálogos) | validaciones, estados vacío/carga/error, mensajes por código de error, variantes Desktop/Mobile |

## Fase 4 — Datos del Profesor

- **Colecciones reales** en `MockDatabase` (los arreglos se REEMPLAZAN; `db.facts()` se memoiza por identidad de arreglo): `subjectEnrollments`, `grades`, `attendanceSessions`, `attendanceRecords`, `justifications`, `qrTokens`. Los «hechos» por alumno×materia (`core/mock/facts.ts`, `buildFacts`: ventana reciente = últimas 8 sesiones cerradas por asignación, previa = las 8 anteriores) se **derivan** de ellas, de modo que lo que captura el Profesor cambia los indicadores y alertas del Director.
- **Autorización simulada** (`mock-actor.ts`): el docente solo ve/escribe sus asignaciones (`403 forbidden` en otro caso). Repositorios: `ATTENDANCE_REPOSITORY`, `ATTENDANCE_DEMO_TOOLS` (solo mock), `GRADES_REPOSITORY`, `JUSTIFICATION_REPOSITORY`; `GroupRepository.listAssignmentStudents` (el docente no puede listar matrículas de grupo).
- **Reglas del backend aplicadas:** retardo tras `late_after_minutes` (15 por defecto); `lates_per_absence = 3`; token QR de 30 s, cada rotación invalida el anterior (`invalid_qr_token`, `qr_expired`); manual solo PRESENT/LATE/ABSENT (`status_not_allowed`), `record_justified`, `session_already_open`, `session_closed`; cerrar crea ABSENT para los activos sin registro; calificaciones 0–100 con ≤ 2 decimales (`invalid_score*`, `score_out_of_range`, `grade_exists`, `term_closed`); justificantes Alumno → Tutor → Profesor (`justification_not_pending`, `absence_not_eligible`, `comment_required`); aprobar pasa ABSENT → JUSTIFIED.
- **Simulado / sin contrato:** NFC (no existe endpoint), check-in de alumno por QR (lo hace el alumno en el backend; aquí `ATTENDANCE_DEMO_TOOLS`), evidencia de justificantes (solo metadatos), y los indicadores de Figma «Promedio» (media de las unidades capturadas, 1 decimal) y «Estado» (`estadoOf`: todas capturadas y sin NA → Acreditada; con NA → No acreditada; unidades pendientes con NA → Atención; si no → Pendiente). El backend no define promedio final.
- **Pruebas unitarias:** el proyecto solo tiene 2 pruebas Vitest; la validación de Fase 4 es Playwright (ver FRONTEND_PROGRESS). Mapa sugerido de pruebas unitarias a escribir: `parseScore/categoryOfScore` (`grades.model.ts`), `estadoOf/buildRows` (`grades.vm.ts`), `buildFacts`, `qrPayload`, `timeAgo`, reglas de `MockAttendanceRepository` (rotación y cierre) y `MockJustificationRepository` (aprobar/rechazar).

## Fase 5 — Datos del Tutor

- **Misma base compartida.** Nueva colección `MockDatabase.followUps` (historial append-only; el arreglo se REEMPLAZA al agregar). Todo lo demás se reutiliza: grupos con `tutor_id`, inscripciones, calificaciones, sesiones y registros de asistencia, justificantes y alertas. La cuenta demo (`10000003`) es `tutors[0]` y tutora el grupo **5A** (27 alumnos activos); el Director puede asignarle otros grupos y el alcance cambia al instante.
- **Autorización simulada** (`MockActor.isTutorOnly/isTutor/isTutorOrDirector`, no es seguridad real): Tutoring y Analytics aceptan TUTOR (solo grupos que tutora AHORA) y DIRECTOR (solo lectura en Tutoring); otro rol → 403; alumno/grupo/alerta ajenos → 403 (`forbidden`), inexistentes → 404. Justificantes: la bandeja del tutor se limita a sus grupos y solo decide `PENDING_TUTOR`.
- **Reglas de riesgo (única implementación):** `core/mock/alert-rules.ts` replica `internal/analytics/domain/rules.go`: GRADE_NA_UNIT (calificación < 80), UNJUSTIFIED_ABSENCES (≥ 3 ABSENT en una materia, sesiones cerradas), ATTENDANCE_DROP (ventana 5 vs 5 anteriores, caída ≥ 20 pp, exige 2 × ventana registros y denominador en ambas), PENDING_JUSTIFICATIONS (una por alumno y grupo). Mensajes y evidencia citan cifras y umbral. Solo hechos definitivos (calificaciones capturadas, sesiones CERRADAS, solicitudes enviadas); sin dato ≠ 0.
- **Persistidas vs en vivo:** las alertas se guardan en `db.alerts` y SOLO cambian con `recalculateAlerts(groupId, studentId?)` (crear OPEN, refrescar mensaje/evidencia, pasar a RESOLVED lo que ya no se cumple; idempotente; periodo cerrado → 409). Las capturas del Profesor NO recalculan solas (igual que el backend); la semilla las genera con el mismo evaluador. No existe endpoint para reconocer ni resolver una alerta.
- **Seguimientos:** `createFollowUp` valida como el backend (`note_required`, `note_too_long`, `student_not_found`, `group_not_found`, `student_not_enrolled`, `forbidden`, `term_closed`, `enrollment_inactive`, fecha no futura ni anterior al inicio del periodo). El autor sale de la sesión. La nota compone Observación/Acción/Acuerdo en un solo texto (`composeNote/parseNote`).
- **Extensiones demostrativas (sin contrato):** `FollowUp.next_review_date` («Próxima revisión»), severidad de alertas (`alert-presentation.ts`: Alta si NA < 60, faltas ≥ umbral + 2 o caída ≥ 30 pp; Baja para justificantes pendientes; Media en el resto), `uncontractedStudentIndicators` (promedio, variación de unidad, asistencia reciente vs previa) y `uncontractedGroupSeries` (asistencia semanal y promedio por materia).
- **Lectura de todas las páginas de alertas:** `listAllAlerts` (el backend pagina a 200). Con la semilla basada en reglas hay más de 200 alertas en el periodo, y el Inicio del Director las truncaba; ahora lee todas las páginas (cambio mínimo en `director-home.service.ts`).
- **Pruebas unitarias sugeridas para Ernesto:** `evaluateGroup` y `reconcileAlerts` (cada regla, umbrales, idempotencia, RESOLVED), `composeNote/parseNote`, `MockTutoringRepository` (alcance, append-only, validaciones), `MockJustificationRepository.tutorDecision` (aprobar → PENDING_TEACHER, rechazar sin comentario → 422, decisión repetida → 409, tutor ajeno → 403), `severityOf/evidenceSummary`, `listAllAlerts`, `abbreviation` de Estadísticas y `attendancePct`.

## Fase 6 — Datos del Alumno

- **Misma base compartida.** No hay colecciones nuevas: el Alumno lee y escribe `records`, `sessions`, `qrTokens`, `grades`, `justifications`, `schedules` y `assignments`. La cuenta demo (`22170001`, `studentPool[0]`) cursa el **5A**, el grupo del Tutor demo y del Profesor demo (Inglés VII); `22170099` sigue sin grupo y con cambio obligatorio de contraseña. El id de la sesión es el de la persona del directorio.
- **Casos garantizados en la semilla (alumno demo):** 2 faltas elegibles en Inglés VII (una para el flujo completo con el profesor demo y otra para el rechazo del profesor), 1 retardo, 1 solicitud pendiente de tutor, 1 rechazada por el tutor + otra falta elegible, 1 justificada. Las faltas elegibles no reciben solicitudes del relleno aleatorio.
- **Autorización simulada por relación** (no es seguridad real): `MockActor.canSeeGroup/canSeeAssignment` (DIRECTOR todo; TEACHER donde imparte; TUTOR donde tutora ahora; STUDENT donde está inscrito) gobierna grupos, asignaciones y horarios; `studentGrades` y `history` solo devuelven al propio alumno (otro id → 403; inexistente → 404); `ownsAssignment` ya no deja pasar a alumnos ni tutores (antes veían tablas de calificaciones y asistencia de cualquier asignación); solo el DIRECTOR agrega franjas, grupos y asignaciones.
- **Check-in QR** (`MockStudentAttendanceRepository.checkIn`, reglas de `attendance/application/service.go`): solo STUDENT → token no vacío → sesión existente (404 `attendance_session_not_found`) → abierta (409 `session_closed`) → periodo abierto → token igual al ÚLTIMO emitido (403 `invalid_qr_token`; una rotación invalida el anterior) y no vencido (403 `qr_expired`, 30 s) → inscrito en la materia (403 `not_enrolled`) y activo (409) → sin registro previo (409 `attendance_already_registered`). El estado lo decide el reloj del servidor: PRESENT antes de `opened_at + late_after_minutes`, LATE después; método `QR`. **No se simulan** la red institucional (CIDR, 403 `network_not_allowed`) ni la autenticidad criptográfica del token (el backend guarda su SHA-256).
- **Herramientas DEMO aisladas del contrato:** el campo de solo lectura «Contenido del QR vigente» del panel QR del Profesor y el diálogo «Registrar asistencia» del Alumno (que acepta el contenido pegado en lugar de escanearlo). Una implementación HTTP no las tendría.
- **Solicitudes** (`MockJustificationRepository.create`): solo STUDENT; falta propia (403 `forbidden` si es ajena; 422 `attendance_record_not_found`), en ABSENT (409 `absence_not_eligible`), inscripción activa y periodo abierto, sin solicitud abierta o aprobada (409 `justification_exists`; una rechazada permite solicitar de nuevo), motivo 1–2000 (`reason_required`, `reason_too_long`), ≤ 5 archivos (`too_many_files`), PDF/JPG/PNG (415 `unsupported_evidence_type`), > 0 y ≤ 10 MiB (`empty_evidence`, 413 `evidence_too_large`). Nace en `PENDING_TUTOR` y NO cambia la asistencia; el tutor la aprueba (→ `PENDING_TEACHER`) o la rechaza (termina); solo el profesor, al aprobar, pasa ABSENT → JUSTIFIED. Decisiones repetidas: 409 `justification_finalized` / `wrong_review_stage` (los mismos códigos del backend; antes se usaba `justification_not_pending`).
- **Evidencia DEMO:** solo se guardan nombre, tipo y tamaño (nunca el contenido, ni en memoria compartida ni en localStorage/sessionStorage); no se crean Object URLs; la «descarga» entrega un texto de ejemplo. Con el backend real: `multipart/form-data` (campos de texto antes de los archivos), almacenamiento privado y descarga con `fetch` + token.
- **Indicadores simulados (sin contrato):** promedio y su variación entre las dos últimas unidades, «Estado» de la materia (todo capturado → Acreditada / No acreditada según haya NA; parcial → En curso; nada → Pendiente), «Materias al corriente» (sin NA capturada) y «Tendencia reciente». Contrato: asistencia ajustada por justificantes, conteos por estado, categorías NA/SA/DE/AU. Derivados en el cliente: «Retardos en los últimos 30 días» y el código `JUS-xxxx`.
- **Visibilidad del alumno:** no accede a Analytics, alertas ni seguimientos del Tutor (rutas y repositorios responden 403); «Avisos relevantes» se deriva solo de sus propios datos.
- **Analítica del Director y ventana de 16 sesiones:** los indicadores del Director se derivan de las últimas 16 sesiones cerradas por asignación (diseño de `facts.ts`, Fases 3–4): al cerrar una sesión nueva, la más antigua sale de la ventana, así que los conteos del Director pueden no sumar exactamente +N (p. ej. un retardo antiguo sale al entrar uno nuevo).
- **Pruebas unitarias sugeridas para Ernesto:** `MockStudentAttendanceRepository.checkIn` (cada error en orden, PRESENT/LATE por reloj, duplicado), `history/studentGrades` (alcance), `MockJustificationRepository.create` (cada validación), `composeReason/parseReason`, `estadoOf`, `averageOf`, `hasActiveRequest`, el validador de evidencia del diálogo (tipos, tamaño, vacío, máximo) y `MockActor.canSeeGroup/canSeeAssignment`.

## Fase 7 — Cambios en la arquitectura de mocks

- **Cableado por build (no por configuración en ejecución):** `core/mock/mock-wiring.ts` es el stub de **production** (sin imports de mocks, semilla ni credenciales); `development` y `demo` lo sustituyen por `mock-wiring.enabled.ts` (fileReplacements de `angular.json`). Los tipos están en `mock-wiring.types.ts` (no se sustituye). `provideDataSources()` y `provideAuth()` solo conocen `MOCK_WIRING`. Resultado verificado: el artefacto de production no contiene credenciales demo, `MockDatabase` ni nombres de la semilla.
- **Herramientas demo** (`ATTENDANCE_DEMO_TOOLS`): el provider solo se registra si `MOCK_WIRING.enabled`; antes la fábrica lanzaba fuera del mock y habría roto la pantalla de asistencia activa en un build real.
- **Asistencia en Analytics (mock):** `SubjectEnrollmentFact.all` cuenta TODAS las sesiones cerradas (como el backend); las ventanas 8+8 (`recent`/`previous`) solo alimentan las variaciones. Antes los totales del Director/Tutor usaban las últimas 16 sesiones y habrían divergido del detalle (todas las sesiones) al crecer el historial.
- **Integridad de la semilla:** `academic.seed.spec.ts` (vitest) verifica ids únicos, referencias válidas, cuentas demo, ausencia de solapes de horario (asignación, grupo, docente), rango y categoría de calificaciones, registros ↔ sesiones, coherencia de justificantes, seguimientos del tutor del grupo y alertas persistidas = reglas.
- **Íconos:** los datos de los iconos se versionan en `shared/icons/lucide-icons.ts`, generado por `npm run icons:generate` (añadir un icono nuevo = importar su nombre `Lucide…` desde ese archivo y volver a generar).
- **Fechas fijas de la semilla (limitación):** sesiones hasta 2026-11-20 y revisiones de seguimientos en nov–dic 2026; las suites fijan el reloj en 2026-11-23. Con el reloj real posterior, «hoy» y los indicadores de 30 días dejan de ser representativos. No se cambió para no romper la reproducibilidad.

