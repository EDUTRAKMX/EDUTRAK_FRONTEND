# EDUTRAK — Análisis de brechas de contrato frontend ↔ backend

> **ACTUALIZACIÓN:** informe **histórico** (previo a las Fases 8 y 9.1 del backend). D-05 y D-12 se resolvieron en el backend (`GET /api/users`, `GET /api/academic/terms/relevant`) y se consumen en `core/http/repositories/academic.http.ts`. El estado vigente de cada contrato está en `API_CONTRACT_MATRIX.md`.


> Fase 7 (hardening). Fuente: `EDUTRAK BACK/api/openapi.yaml`, `docs/FRONTEND_INTEGRATION.md` y el código Go de `internal/*` (lectura únicamente, sin modificar el backend). Contrasta cada interfaz de repositorio del frontend (`src/app/core/data/*.repository.ts`, `core/auth/auth.api.ts`) con el endpoint real.
> No se inventó ningún endpoint. «Compat.» = compatibilidad: **D** directa, **DTO** con adaptación de DTO, **C** requiere componer varias solicitudes, **F** requiere cambio en el frontend, **B** requiere cambio en el backend, **M** exclusivamente mock, **I** pendiente de decisión institucional.

## 1. Matriz operación a operación

### Identity (`AuthApi`)
| Método frontend | Endpoint | Roles | Compat. | Notas |
|---|---|---|---|---|
| `login` | `POST /api/auth/login` | público | DTO | Cuerpo `{institutional_number, password}`; el backend devuelve access token y refresh token (ver §3.1). |
| `refresh` | `POST /api/auth/refresh` | público | DTO | La rotación invalida el refresh anterior (`refresh_reuse_detected` auditado). |
| `logout` | `POST /api/auth/logout` | autenticado | D | |
| `me` | `GET /api/auth/me` | autenticado | D | |
| `changePassword` | `PUT/POST /api/auth/password` | autenticado | D | Códigos `same_password`, contraseña actual incorrecta (401) ya mapeados. |
| `restore` | — | — | M | La «pista de sesión» solo existe en el mock; con el backend real se restaura con refresh. |

### Academic
| Método frontend | Endpoint | Roles | Compat. | Notas |
|---|---|---|---|---|
| `TermRepository.list/getById` | `GET /api/academic/terms[/{id}]` | **DIRECTOR** | **F/B** | El topbar de TODOS los roles llama `getActive()`; `/terms` es solo DIRECTOR (ver D-12). |
| `getActive` | — (derivado de la lista) | DIRECTOR | C | No hay endpoint de «periodo activo»; se filtra `status=active`. |
| `create/activate/close` | `POST /terms`, `POST /terms/{id}/activate`, `POST /terms/{id}/close` | DIRECTOR | D | `invalid_term_transition`, `term_closed`. |
| (no existe) editar/eliminar periodo | — | — | B | Figma no lo pide; el backend tampoco lo ofrece. |
| `CatalogRepository.careers/subjects/curriculum` | `GET /academic/careers`, `/subjects`, `/careers/{id}/curriculum` | roles de gestión | D | |
| `DirectoryRepository.teachers/tutors/students` | — (no hay listado de usuarios) | — | **B** | `GET /api/admin/users` es solo ADMIN. Hoy solo mock. Bloquea la UI de asignación de tutor/docente/alumno para el Director. |
| `GroupRepository.list/getById` | `GET /academic/groups[/{id}]` | por relación | D | Alumno: grupos donde está inscrito (ya acotado en el mock). |
| `create` | `POST /academic/groups` | DIRECTOR | D | Tutor opcional (D-03). |
| `setTutor` | `PUT /academic/groups/{id}/tutor` | DIRECTOR | D | |
| `listEnrollments` | `GET /academic/groups/{id}/enrollments` | DIRECTOR y tutor del grupo | D | El docente no puede listarlas: se usa `listAssignmentStudents`. |
| `enroll` | `POST /academic/groups/{id}/enrollments` | DIRECTOR | D | No hay baja de alumnos (D-07). |
| `listAssignments/listAllAssignments` | `GET /academic/groups/{id}/teaching-assignments`, `GET /academic/teaching-assignments` | por relación | D | |
| `createAssignment` | `POST /academic/groups/{id}/teaching-assignments` | DIRECTOR | D | |
| `listAssignmentStudents` | `GET /academic/teaching-assignments/{id}/students` | DIRECTOR, docente | D | |
| `ScheduleRepository.list` | `GET /academic/schedules` | por relación | D | |
| `add` | `POST /academic/teaching-assignments/{id}/schedules` | DIRECTOR | D | 409 `schedule_overlap` (solo dentro de la MISMA asignación). No hay editar ni eliminar. |

### Attendance
| Método frontend | Endpoint | Roles | Compat. | Notas |
|---|---|---|---|---|
| `assignmentSummary` | `GET /attendance/teaching-assignments/{id}` | docente, tutor, director | D | |
| `openSession` | `POST /attendance/sessions` | docente responsable | D | `session_already_open`. |
| `getSession` | `GET /attendance/sessions/{id}` | docente, director | D | |
| `rotateQr` | `POST /attendance/sessions/{id}/qr/rotate` | docente responsable | D | El token solo viaja en la respuesta; el backend guarda su SHA-256. |
| `captureManual` | `POST /attendance/sessions/{id}/manual` | docente responsable | D | JUSTIFIED → 422 `status_not_allowed`. «Marcar a todos» = N llamadas (D-11). |
| `closeSession` | `POST /attendance/sessions/{id}/close` | docente responsable | D | |
| `correctRecord` | `PATCH /attendance/records/{id}` | docente responsable | D | `record_justified`. |
| `simulateQrCheckIn`, `simulateNfcTap` | — | — | **M** | Herramientas DEMO; no existen para el docente. NFC sin contrato. |
| `StudentAttendance.checkIn` | `POST /attendance/sessions/{id}/check-in` | STUDENT | D (+red) | Exige red institucional (CIDR → 403 `network_not_allowed`); el cliente no manda IP, estado ni hora. |
| `StudentAttendance.history` | `GET /attendance/students/{id}` | STUDENT propio, docente, tutor, director | D | No lista las sesiones sin registro de un alumno. |

### Grades
| Método frontend | Endpoint | Roles | Compat. | Notas |
|---|---|---|---|---|
| `assignmentTable` | `GET /teaching-assignments/{id}/grades` | docente, tutor del grupo, director | D | |
| `studentGrades` | `GET /students/{id}/grades` | STUDENT propio, docente, tutor, director | D | |
| `capture` | `POST /grades` | docente responsable | D | 409 `grade_exists` → usar `correct`. |
| `correct` | `PATCH /grades/{id}` | docente responsable | D | |

### Justifications
| Método frontend | Endpoint | Roles | Compat. | Notas |
|---|---|---|---|---|
| `create` | `POST /justifications` (JSON o `multipart/form-data`) | STUDENT | **F** | El frontend mock solo envía metadatos; con el backend hay que construir `FormData` (campos `attendance_record_id` y `reason` ANTES de `evidence`) y no fijar `Content-Type`. |
| `list`, `getById` | `GET /justifications[?status]`, `GET /justifications/{id}` | por relación | D | |
| `tutorDecision` / `teacherDecision` | `POST /justifications/{id}/tutor-decision` y `…/teacher-decision` | tutor actual / docente | D | `justification_finalized`, `wrong_review_stage`, `absence_not_eligible`. |
| (descarga de evidencia) | `GET /justifications/{id}/evidence/{evidenceId}` | misma visibilidad | **F** | Requiere `fetch` con `Authorization` y `blob()`; hoy el frontend entrega un `.txt` demo. |

### Tutoring
| Método frontend | Endpoint | Roles | Compat. | Notas |
|---|---|---|---|---|
| `students` | `GET /tutoring/students` | TUTOR, DIRECTOR | DTO/C | No trae asistencia ni alertas: se compone con Analytics (N+1 por grupo, D-14). |
| `overview` | `GET /tutoring/students/{id}?group_id=` | TUTOR, DIRECTOR | DTO | |
| `followUps` | `GET /tutoring/follow-ups` y `/students/{id}/follow-ups` | TUTOR, DIRECTOR | D | Paginado (`limit` ≤ 200). |
| `createFollowUp` | `POST /tutoring/follow-ups` | tutor actual del grupo | **F/I** | Solo `student_id, group_id, followup_date?, note`. «Próxima revisión» y los 3 campos de Figma no existen (D-15, D-16). |

### Analytics
| Método frontend | Endpoint | Roles | Compat. | Notas |
|---|---|---|---|---|
| `overview` | `GET /analytics/overview` | TUTOR, DIRECTOR | D | |
| `group` | `GET /analytics/groups/{id}` | tutor del grupo, director | D | |
| `alerts` / `alert` | `GET /analytics/alerts[/{id}]` | tutor, director | D | Paginadas (≤ 200): el frontend ya lee todas las páginas (`listAllAlerts`). |
| `recalculateAlerts` | `POST /analytics/alerts/recalculate` | tutor del grupo, director | D | Un grupo por llamada. |
| `uncontracted*` | — | — | **M** | Promedios, series, variaciones: sin contrato (D-13, D-17). |
| (resolver/reconocer alerta) | — | — | **B/I** | No existe endpoint; Figma lo dibuja (D-18). |

## 2. Resumen de clasificación
- **Directa o por DTO:** la mayoría de lecturas y mutaciones académicas, asistencia, calificaciones, decisiones de justificantes, alertas y recálculo.
- **Composición de solicitudes:** periodo activo, lista de alumnos del Tutor (+Analytics), dashboards (varias lecturas), estadísticas del Tutor.
- **Cambios en el frontend (inevitables al integrar):** `multipart/form-data` y descarga privada de evidencia; autenticación y refresh reales; mapeo de DTO; manejo de 401/403/409/413/415; sustitución del `getActive()` del topbar.
- **Cambios en el backend (o decisión):** listado de usuarios (Director), `/terms` para roles no Director, acuse/resolución de alertas, severidad, edición/eliminación de horarios y periodos, baja de alumnos.
- **Solo mock:** NFC, check-in simulado del docente, indicadores sin contrato, pista de sesión.

## 3. Discrepancias consolidadas

| ID | Discrepancia | Figma | Frontend actual | Backend actual | Impacto | Prio | Solución propuesta | Repo | Bloquea | Aprobación |
|---|---|---|---|---|---|---|---|---|---|---|
| D-01 | Escala de calificaciones | 0–10 | 0–100 con NA/SA/DE/AU | 0–100 | La UI sigue el backend; Figma desactualizado | P3 | Actualizar Figma | Diseño | No | No |
| D-02 | Periodos activos | Un periodo «Activo» | Muestra el activo; el mock permite uno | Una activación por transición (`invalid_term_transition`) | Confirmar si pueden coexistir varios | P2 | Decisión institucional | Backend/Negocio | No | Sí |
| D-03 | Tutor al crear grupo | Obligatorio en el modal | Opcional (como el backend) | Opcional | Validación del formulario | P3 | Alinear Figma | Diseño | No | Sí |
| D-04 | Editar/eliminar periodo | Sin acciones | Sin acciones | No existe | — | P3 | Fuera del MVP | — | No | Sí |
| D-05 | Listado de usuarios | Selectores con nombres | `DirectoryRepository` solo mock | Solo `GET /admin/users` (ADMIN) | El Director no puede elegir tutor/docente/alumno | **P1** | Endpoint de directorio para DIRECTOR | Backend | **Sí** | No |
| D-06 | Consulta de matrículas | — | `listEnrollments` Director/Tutor; docente usa `listAssignmentStudents` | Igual | Ninguno | P3 | — | — | No | No |
| D-07 | Baja de alumnos | Estado «baja» | `WITHDRAWN` solo lectura | Sin endpoint de baja | Operación no disponible | P3 | Endpoint o fuera del MVP | Backend | No | Sí |
| D-08 | Editar/eliminar horarios | Edición visual del Director | Solo añadir | Solo añadir | El editor muestra solo creación | P2 | Endpoint PATCH/DELETE | Backend | No | Sí |
| D-09 | Recesos y jornadas | Banda de receso fija | Configuración local (`schedule-grid`) | No hay entidad | Reglas de colocación solo en el cliente | P2 | Definir jornada/receso en el backend o dejarlo como política UI | Ambos | No | Sí |
| D-10 | NFC | Pestaña NFC | Demo rotulada | Sin contrato | Ninguno en producción (oculto) | P3 | Definir contrato futuro | Ambos | No | Sí |
| D-11 | Registro masivo | «Marcar a todos» | N llamadas | Sin endpoint masivo | Rendimiento/atomicidad | P2 | Endpoint masivo o aceptar N llamadas | Backend | No | No |
| D-12 | `/terms` por rol | Periodo en el topbar de todos | `getActive()` para todos | Solo DIRECTOR | **El topbar fallará con 403** para Profesor/Tutor/Alumno | **P1** | Exponer el periodo activo a todos los roles, o derivarlo de grupos | Backend (preferible) / Frontend | **Sí** | No |
| D-13 | Promedios y estados | Promedio, Acreditada… | Indicadores simulados rotulados | No define promedio final | Riesgo de presentar cifras sin respaldo | P2 | Definir reglas académicas | Negocio | No | **Sí** |
| D-14 | Tutor: asistencia/alertas por alumno | Tabla con ambas | Compone Tutoring + Analytics (2 llamadas por grupo + 1 de seguimientos) | `GET /tutoring/students` sin esas columnas | N+1 en HTTP | P2 | Ampliar la respuesta o endpoint resumen | Backend | No | No |
| D-15 | Campos de seguimiento | Observación, Acción, Acuerdo | Compone `note` | Solo `note` (≤ 4000) | Se pierde la estructura | P2 | Campos estructurados o conservar la convención | Backend/Negocio | No | Sí |
| D-16 | Próxima revisión | Obligatoria | Solo mock (`next_review_date`) | No existe | No persiste con HTTP | P2 | Campo en el backend o retirar | Backend | No | Sí |
| D-17 | Tendencias, series, variaciones | Gráficas de Estadísticas | Series simuladas | Sin contrato | Estadísticas del Tutor no integrables tal cual | P2 | Endpoint o cálculo cliente documentado | Ambos | No | Sí |
| D-18 | Severidad y resolución de alertas | Severidad, «Marcar como resuelta» | Severidad simulada; sin resolver | Sin severidad ni acuse/resolución | La alerta se resuelve solo al recalcular | P1 | Decisión institucional | Negocio/Backend | No | **Sí** |
| D-19 | Evidencia obligatoria | Obligatoria | Obligatoria (UI) | Opcional salvo `JUSTIFICATION_EVIDENCE_REQUIRED` | UI más estricta | P3 | Alinear con la configuración real | Ambos | No | Sí |
| D-20 | Tipos de archivo | PDF, JPG, WebP, PNG | PDF, JPG, PNG | PDF, JPG, PNG (por contenido) | WebP rechazado | P3 | Alinear Figma | Diseño | No | No |
| D-21 | Código visible `#JUS-1042` | Código legible | `JUS-xxxx` derivado del UUID | Solo UUID | El código no es persistente ni buscable | P3 | Número de solicitud en el backend | Backend | No | Sí |
| D-22 | QR por cámara | Sin pantalla | Pegado manual (demo) | Check-in por POST con token | Falta lector real | P2 | Escáner (p. ej. `BarcodeDetector`/librería) tras la integración | Frontend | No | No |
| D-23 | Red institucional | — | No simulada | CIDR (403) | Solo el backend valida | P2 | Mensaje al alumno y prueba contra el backend | Ambos | No | No |
| D-24 | Ventana de Analytics | — | El mock usa las últimas 16 sesiones por asignación en el Director y 5 vs 5 en las alertas | Analytics usa todas las sesiones cerradas y ventana 5/5 | El Director del mock no coincide con el backend | P2 | Alinear el mock al contrato al integrar (ver FRONTEND_HARDENING_REPORT §Reglas) | Frontend | No | Sí |
| D-25 | Marcadores del Director | Analytics, Alertas, Asignaciones, Auditoría | «Pronto» + aviso | Existen Analytics/Alertas (tutor/director); no hay auditoría pública ni vista | Funcionalidad ausente | P2 | Diseñar o confirmar fuera de alcance | Diseño | No | Sí |
| D-26 | Umbrales de alertas | — | 3 faltas, ventana 5, 20 pp (mock) | Propuestas del MVP | No son reglas oficiales | P2 | Validación institucional | Negocio | No | **Sí** |

## 4. Bloqueadores de integración
1. **D-05** Listado de usuarios para el Director (sin él no se pueden asignar tutores, docentes ni inscribir alumnos con datos reales).
2. **D-12** `/terms` solo DIRECTOR: el shell de los demás roles fallaría al cargar el periodo.
3. Autenticación real (Identity) como primer paso: ningún repositorio HTTP funciona sin token.

## 5. Matriz de permisos (resumen mock vs backend)

| Recurso | DIRECTOR | TEACHER | TUTOR | STUDENT |
|---|---|---|---|---|
| Periodos | todo | — | — | — (D-12) |
| Grupos | todos | donde imparte | los que tutora ahora | donde está inscrito |
| Asignaciones y horarios | todos | las suyas | los de sus grupos | las de sus materias |
| Tabla de calificaciones de una asignación | lectura | responsable (captura) | grupo (lectura) | 403 |
| Calificaciones de un alumno | cualquiera | sus asignaciones | sus grupos | solo las propias |
| Sesiones de asistencia | lectura | responsable (abre, QR, manual, cierra) | lectura de resumen | check-in propio por QR |
| Asistencia de un alumno | cualquiera | sus asignaciones | sus grupos | solo la propia |
| Justificantes | lectura | decide `PENDING_TEACHER` propios | decide `PENDING_TUTOR` de sus grupos | crea y lee los propios |
| Seguimientos | lectura | 403 | crea y lee (tutor actual) | 403 |
| Analytics y alertas | lectura | 403 | sus grupos (+ recalcular) | 403 |

El mock replica esta matriz mediante `MockActor.canSeeGroup/canSeeAssignment` y comprobaciones en cada repositorio (ver `docs/MOCK_DATA_ARCHITECTURE.md`); **no constituye seguridad real**.
