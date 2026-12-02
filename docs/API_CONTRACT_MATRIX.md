# Matriz de contratos Angular ↔ API Go

> Cada método de repositorio HTTP (`src/app/core/http/**`), su endpoint real (`api/openapi.yaml` del backend), permiso y evidencia. **Estados:** ✔ verificado en navegador real contra PostgreSQL (escenario indicado) · ◐ implementado y verificado solo a nivel API/unidad · ✖ sin contrato (indicado como tal en la interfaz). Fuente de verdad del permiso: casos de uso del backend (rol + relación); los guards de Angular solo mejoran la experiencia.

Escenarios: `smoke` = recorrido de pantallas; `I` autenticación; `A…L` ver `REAL_INTEGRATION_TEST_REPORT.md`.

## Autenticación (`HttpAuthApi`)
| Método | Endpoint | Permiso | Estado | Evidencia |
|---|---|---|---|---|
| `login` | `POST /api/auth/login` (+`X-EduTrak-Client`, cookie) | público | ✔ | I |
| `refresh` | `POST /api/auth/refresh` (cookie) | cookie de refresh | ✔ | I, J, vitest |
| `logout` | `POST /api/auth/logout` (cookie) | cookie de refresh | ✔ | I |
| `me` | `GET /api/auth/me` | autenticado | ✔ | I (cambio de contraseña) |
| `changePassword` | `PATCH /api/auth/password` | autenticado | ✔ | I |

## Seguridad de la cuenta (`HttpSecurityApi`, `HttpAuthApi.verifyMfa`) — Unidad 3
| Método | Endpoint | Permiso | Estado | Evidencia |
|---|---|---|---|---|
| `login` (variante MFA) | `POST /api/auth/login` → `{mfa_required, challenge_token}` | público | ✔ | S, vitest |
| `verifyMfa` | `POST /api/auth/mfa/verify` (+`X-EduTrak-Client`, cookie) | público (desafío) | ✔ | S, vitest |
| `summary` | `GET /api/auth/security` | autenticado | ✔ | S, vitest |
| `beginMfaEnrollment / confirmMfa` | `POST /api/auth/mfa/enroll` · `/confirm` | autenticado (contraseña / código) | ✔ | S, vitest |
| `disableMfa / regenerateBackupCodes` | `POST /api/auth/mfa/disable` · `/backup-codes` | autenticado (contraseña + código) | ◐ disable ✔ en S; regenerar solo vitest | S, vitest |
| `sessions / revokeSession / revokeOtherSessions` | `GET/DELETE /api/auth/sessions[/{id}]` | autenticado (solo las propias) | ✔ revocar una · ◐ «las demás» solo vitest | S, vitest |
| `startPhoneVerification / confirmPhone / removePhone` | `PUT /api/auth/phone` · `POST /phone/verify` · `/phone/remove` | autenticado | ◐ solo vitest (el SMS real requiere Twilio) | vitest |
| `setSecretQuestion / removeSecretQuestion` | `PUT /api/auth/secret-question` · `POST /secret-question/remove` | autenticado | ◐ solo vitest | vitest |
| `recoveryMethods` | `GET /api/auth/recovery/methods` | público | ✔ | S |
| `requestRecovery / verifyRecovery / resetPassword` | `POST /api/auth/recovery/{request,verify,reset}` (+`X-EduTrak-Client`) | públicos | ✔ por correo con el adaptador de desarrollo (el código sale del log de la API) | S, vitest |
| 403 `mfa_setup_required` → `/seguridad` | interceptor | política `MFA_REQUIRED_ROLES` | ◐ solo vitest (requiere reiniciar el backend con la política) | vitest |

Escenario `S` = `scripts/e2e-real/scenario-security.mjs`. Canales SMS y llamada: **sin verificar con proveedor real** (adaptadores Twilio probados solo con un servidor falso en el backend).

## Periodos, grupos, horarios, catálogo, directorio
| Repositorio.método | Endpoint | Permiso | Estado | Evidencia |
|---|---|---|---|---|
| `Term.list` | `GET /api/academic/terms` (DIRECTOR) · `GET /api/academic/terms/relevant` (resto) | DIRECTOR / cualquier rol académico | ✔ | smoke, A |
| `Term.getActive` | igual con `?status=active`; el más reciente de los activos | ídem | ✔ | A (varios activos) |
| `Term.getById` | `GET /api/academic/terms/{id}` (DIRECTOR) o búsqueda en `relevant` | DIRECTOR / rol | ◐ | smoke |
| `Term.create / activate / close` | `POST /api/academic/terms[/{id}/activate|close]` | DIRECTOR | ✔ create+activate (A); close ◐ | A |
| `Group.list / getById` | `GET /api/academic/groups[/{id}]` | por rol/relación | ✔ | smoke, A |
| `Group.create` | `POST /api/academic/groups` | DIRECTOR | ◐ (API en A, QR) | A, C |
| `Group.setTutor` | `PUT /api/academic/groups/{id}/tutor` | DIRECTOR | ◐ | pruebas Go |
| `Group.listEnrollments / enroll` | `GET/POST /api/academic/groups/{id}/enrollments` | DIRECTOR (lectura: por relación) | ✔ | smoke, A |
| `Group.listAssignments / createAssignment` | `GET/POST /api/academic/groups/{id}/teaching-assignments` | DIRECTOR | ✔ | A |
| `Group.listAllAssignments` | `GET /api/academic/teaching-assignments` | por rol/relación | ✔ | smoke |
| `Group.listAssignmentStudents` | `GET /api/academic/teaching-assignments/{id}/students` | DIRECTOR, docente de la asignación | ✔ | smoke, B |
| `Schedule.list` | `GET /api/academic/schedules[?group_id]` | por rol/relación | ✔ | smoke, A |
| `Schedule.add` | `POST /api/academic/teaching-assignments/{id}/schedules` | DIRECTOR | ✔ (API; 409 `schedule_overlap`) | A |
| `Catalog.careers / subjects / curriculum` | `GET /api/academic/careers|subjects`, `/careers/{id}/curriculum` | cualquier autenticado | ✔ | smoke |
| `Directory.teachers / tutors / students` | `GET /api/users?role=…&limit=200&offset=` (todas las páginas) | **solo DIRECTOR** | ✔ | smoke, A, K |

## Asistencia
| Repositorio.método | Endpoint | Permiso | Estado | Evidencia |
|---|---|---|---|---|
| `Attendance.assignmentSummary` | `GET /api/attendance/teaching-assignments/{id}` | docente, tutor del grupo, DIRECTOR | ✔ | smoke |
| `Attendance.openSession` | `POST /api/attendance/sessions` | docente responsable | ✔ UI | C |
| `Attendance.getSession` | `GET /api/attendance/sessions/{id}` | ídem | ✔ | C, D |
| `Attendance.rotateQr` | `POST /api/attendance/sessions/{id}/qr/rotate` (token **del backend**) | docente responsable | ✔ UI | C |
| `Attendance.captureManual` | `POST /api/attendance/sessions/{id}/manual` | docente responsable | ✔ UI | D |
| `Attendance.closeSession` | `POST /api/attendance/sessions/{id}/close` | docente responsable | ✔ UI | D |
| `Attendance.correctRecord` | `PATCH /api/attendance/records/{id}` | docente responsable | ◐ | pruebas Go |
| `StudentAttendance.history` | `GET /api/attendance/students/{id}` | alumno propio, tutor, docente, DIRECTOR | ✔ | D |
| `StudentAttendance.checkIn` | `POST /api/attendance/sessions/{id}/check-in` | STUDENT inscrito, red autorizada | ✔ UI con cámara simulada | C |
| NFC (`simulateNfcTap`) | **sin endpoint** | — | ✖ solo demo; oculto en modo real | — |

## Calificaciones
| Método | Endpoint | Permiso | Estado | Evidencia |
|---|---|---|---|---|
| `Grades.assignmentTable` | `GET /api/teaching-assignments/{id}/grades` | docente, tutor, DIRECTOR | ✔ | B |
| `Grades.studentGrades` | `GET /api/students/{id}/grades` | alumno propio, docente, tutor, DIRECTOR | ✔ | B |
| `Grades.capture` | `POST /api/grades` | docente responsable | ✔ UI | B |
| `Grades.correct` | `PATCH /api/grades/{id}` | docente responsable | ◐ | pruebas Go |

## Justificantes
| Método | Endpoint | Permiso | Estado | Evidencia |
|---|---|---|---|---|
| `create` (JSON o `multipart/form-data`, texto antes de archivos) | `POST /api/justifications` | STUDENT, falta propia ABSENT | ✔ UI con PDF real | E, F |
| `list` | `GET /api/justifications[?status]` (resumen; sin N+1) | por rol | ✔ (D-J1) | E |
| `getById` | `GET /api/justifications/{id}` | por rol/relación | ✔ | E |
| `tutorDecision` | `POST /api/justifications/{id}/tutor-decision` | tutor del grupo | ✔ UI | E, F |
| `teacherDecision` | `POST /api/justifications/{id}/teacher-decision` | docente de la asignación (tras el tutor) | ✔ UI | E, F |
| `downloadEvidence` | `GET /api/justifications/{id}/evidence/{evidenceId}` (Bearer, blob) | misma visibilidad que la solicitud | ✔ UI + 403 ajenos | E, K |

## Tutoría y Analytics
| Método | Endpoint | Permiso | Estado | Evidencia |
|---|---|---|---|---|
| `Tutoring.students / overview` | `GET /api/tutoring/students[/{id}]` | tutor actual, DIRECTOR | ✔ | smoke |
| `Tutoring.followUps` | `GET /api/tutoring/follow-ups` (paginado) | tutor actual, DIRECTOR | ✔ | G |
| `Tutoring.createFollowUp` | `POST /api/tutoring/follow-ups` (sin `next_review_date`) | solo tutor actual | ✔ UI | G |
| `Analytics.overview / group / alerts / alert` | `GET /api/analytics/overview|groups/{id}|alerts[/{id}]` | DIRECTOR, tutor del grupo | ✔ | H, smoke |
| `Analytics.recalculateAlerts` | `POST /api/analytics/alerts/recalculate` | DIRECTOR, tutor del grupo | ✔ idempotente | H |
| `Analytics.uncontracted*` (promedio, variaciones, series) | **sin contrato** | — | ✖ devuelven `null`/vacío en modo real | — |

## Discrepancias detectadas durante la integración
| Id | Descripción | Resolución |
|---|---|---|
| D-J1 | `GET /api/justifications` devuelve un resumen sin `evidence`/`reviews` | **Resuelta en el frontend (sin cambios de backend):** el listado ya no hace una petición por elemento; `JustificationDetailService` pide `GET /{id}` SOLO al seleccionar/abrir una solicitud (una vez por id, petición en curso compartida, cancelada al destruir la pantalla, caché invalidada al recargar el listado). Un fallo del detalle se marca y se reintenta al volver a seleccionar. |
| D-T1 | El backend no guarda «próxima revisión» de un seguimiento | Campo oculto y no enviado en modo real; indicadores derivados quedan vacíos. |
| D-A1 | Varios periodos activos simultáneos | `getActive` = el más reciente; pantallas del profesor consideran todos los activos; filtros por defecto «todos» si hay varios. |
| D-N1 | NFC sin contrato | Pestaña NFC solo en demo. |
| D-E1 | Figma exige evidencia obligatoria; el backend la hace opcional | Modo real: opcional (el servidor decide con `JUSTIFICATION_EVIDENCE_REQUIRED`). |
| D-I1 | Indicadores sin definición institucional (promedio, variaciones) | Modo real: no se inventan; se muestran vacíos/«no definido». Pendiente de decisión institucional. |
| D-Q1 | El payload QR del profesor es `{"s": sesión, "t": token}` (convención del frontend) | El backend solo recibe `token` + id de sesión en la URL; verificado extremo a extremo. |

## Cierre de la integración: contratos consumidos por las pantallas nuevas del Director
| Pantalla | Contratos (todos existentes; no se crearon ni modificaron endpoints) |
|---|---|
| Asignaciones de tutores | `GET /api/academic/terms`, `GET /api/academic/groups`, `GET /api/users` (directorio, Director), `GET /api/analytics/overview`, `PUT /api/academic/groups/{id}/tutor` (asignar/cambiar; 409 `term_closed` en periodos cerrados). **No se expone «quitar tutor»** (el contrato admite `null`, pero no se pidió). El cambio se refleja de inmediato en `GET /api/tutoring/students` del tutor (verificado) |
| Analytics | `GET /api/analytics/overview?academic_term_id=` (una consulta por periodo) y `GET /api/analytics/groups/{id}` (solo al elegir grupo). Sin promedios, tendencias ni severidades propios |
| Alertas | `GET /api/analytics/alerts` (filtros periodo/grupo/regla/estado) y `POST /api/analytics/alerts/recalculate` (grupo). Sin resolución manual ni edición de umbrales |
| Auditoría | **Sin contrato de lectura** (`internal/audit` es solo escritura). Permanece «Aún no disponible»; ver la decisión pendiente en `FULL_INTEGRATION_REPORT.md` |

Hallazgo: `GET /api/academic/terms` **no filtra por `status`** (solo `terms/relevant` lo hace); el frontend filtra en cliente.
