# Informe de pruebas de integración REAL (Angular + API Go + PostgreSQL)

> Todo lo de este informe se ejecutó en este equipo contra PostgreSQL 16 real (contenedor propio `edutrak-integration-pg`), la API Go y Angular servido con `ng serve --ssl` en Chromium (Playwright). Sin autenticación ni datos simulados. Cada paso indica si se hizo por la **interfaz** `[UI]` o por la **API directa** (siembra y comprobaciones negativas). Son verificaciones funcionales; **no** son pruebas unitarias ni miden cobertura de código. No se afirma que GitHub Actions haya pasado.

## 1. Resumen

| Suite (`scripts/e2e-real/`) | Resultado | Escenarios |
|---|---|---|
| `smoke.mjs` | 25/25 | recorrido de 25 pantallas de los 4 roles; ninguna respuesta de API con error |
| `scenario-auth.mjs` | 21/21 | **I** |
| `scenario-flows.mjs` | 95/95 | **A, B, D, E, F, G, H, K, L** (incluye las 5 pestañas del detalle de grupo del Director) |
| `scenario-qr.mjs` | 18/18 (~2.5 min: esperas reales del vencimiento y la tolerancia) | **C** |
| `scenario-persistence.mjs` | 8/8 | **J** |
| `responsive-a11y.mjs` | responsive 19/19 · axe: 19 páginas con `color-contrast` ×2–5 nodos (ver §7) | responsive y accesibilidad |

Los escenarios se ejecutaron repetidas veces durante el desarrollo; los fallos intermedios fueron de las propias pruebas (colisiones de datos entre ejecuciones, selectores) o hallazgos reales ya corregidos (§6). Resultados finales de la última ejecución sobre el código final: tabla de arriba.

## 2. Escenarios

| Esc. | Qué se comprobó | Pasos por interfaz | Pasos por API (siembra / negativos) |
|---|---|---|---|
| **A** Gestión académica | el Director crea un periodo **desde la UI** (fechas del calendario); lo activa (el backend admite **varios activos**); grupo con tutor, inscripciones, asignación y franja; franja solapada → 409; Profesor, Tutor y Alumno ven lo que les corresponde en SU interfaz; `terms/relevant` devuelve solo sus periodos | creación del periodo; lecturas de los 4 roles | alta de grupo/asignación/franja |
| **B** Calificaciones | el Profesor captura una nota **desde la UI** y persiste; recarga; el Alumno la ve en la UI; Tutor y Alumna leen el mismo dato; nota 101 → 422; cero ≠ «sin calificar»; otro alumno 403; profesor ajeno 403 | captura, recarga, vista del alumno | negativos |
| **C** Asistencia por QR | el Profesor inicia la sesión **desde la UI** (token del backend, QR dibujado); el Alumno escanea con **cámara simulada** (vídeo con el QR del token real); `PRESENT/QR` persistido; negativos: token inventado, duplicado, token anterior, alumno no inscrito, **red no autorizada**, token vencido, sesión cerrada, dentro de la tolerancia (PRESENT) y después (LATE) | inicio, escaneo | rotaciones de token y negativos |
| **D** Asistencia manual | el Profesor marca presente/falta y finaliza **desde la UI**; el Alumno ve la falta; el Tutor consulta el mismo registro; otro alumno 403; `JUSTIFIED` no se captura a mano (422) | marcado, cierre, vista del alumno | lecturas del Tutor |
| **E** Justificante aprobado | el Alumno solicita con un **PDF real** (multipart) desde la UI; nace `PENDING_TUTOR` con 1 evidencia; el Tutor **descarga** la evidencia (UI y API; es el PDF subido, `attachment`); ajenos 403; el Profesor no decide antes que el Tutor (409); el Tutor aprueba (UI); la falta sigue `ABSENT`; el Profesor aprueba (UI); `ABSENT` → `JUSTIFIED`; el Alumno lo ve | solicitud, descarga, ambas aprobaciones | descarga con tokens ajenos |
| **F** Rechazos | rechazo sin comentario → 422; el Tutor rechaza con comentario (UI) → `TUTOR_REJECTED` y la falta sigue `ABSENT`; el Profesor rechaza tras la aprobación del tutor → `TEACHER_REJECTED`; se puede volver a solicitar | rechazo del tutor | rechazo del profesor, nueva solicitud |
| **G** Seguimientos | el Tutor registra un seguimiento (UI); persiste y el historial anterior queda intacto (append-only); sin PATCH/DELETE (405); profesor y alumna 403; **el Director lee pero no escribe**; tutor ajeno no escribe | registro | negativos |
| **H** Alertas | recálculo por el Tutor (alertas persistidas con regla, mensaje y evidencia, explicables); segundo recálculo idempotente; `GET /analytics/groups/{id}` trae todos los alumnos en una llamada; Profesor/Alumno/tutor ajeno 403; el Tutor ve alertas en su UI; el Director abre las 5 pestañas del detalle de grupo (Materias, Profesores, Asistencia, Calificaciones, Alertas) con datos reales | vistas | recálculo y detalle |
| **I** Autenticación | login real por rol; cookie `HttpOnly; Secure; SameSite=Strict; Path=/api/auth`; **sin** tokens en `localStorage`/`sessionStorage`/`document.cookie`/IndexedDB; recarga restaura por `refresh`; alumno en `/director/*` → acceso denegado; 2.ª pestaña restaura; logout borra la cookie y cierra la otra pestaña (BroadcastChannel); tras logout recargar no restaura; credenciales incorrectas (mensaje genérico); rate limit (429); CSRF (sin Origin, origen ajeno, sin cabecera → 403); contraseña temporal → cambio obligatorio que sobrevive a recargas | todo salvo reset/CSRF directo | reset ADMIN, CSRF |
| **J** Persistencia | se reinician la **API y el contenedor PostgreSQL** (volumen intacto); periodos, notas, seguimientos y justificantes siguen igual; la sesión del navegador se restaura al recargar (las sesiones viven en PostgreSQL) | recarga/restauración | lecturas antes/después |
| **K** Autorización negativa | 10 casos de rol, IDOR de justificante, inyección SQL en el directorio (200 con 0 resultados), id no-UUID → 404, evidencia con contenido no válido rechazada por contenido | — | todas |
| **L** Errores de red | con la API inaccesible la UI muestra un estado de error recuperable (no datos mock ni pantalla en blanco) y **no cierra la sesión**; al volver la conectividad y «Reintentar» muestra los datos reales; respuesta lenta: carga y luego datos | todas | — |

**Cámara:** el escáner se probó con la cámara virtual de Chromium (`--use-file-for-fake-video-capture`, vídeo y4m con el QR del token real): ejercita `getUserMedia`, la decodificación (jsQR) y el envío; **no** sustituye una prueba con un teléfono físico (pendiente de validar). **NFC:** fuera de alcance; la pestaña NFC solo existe en demo.

## 3. Regresiones

| Suite | Resultado |
|---|---|
| Demo e2e (mocks) `auth` / `director` / `professor` / `tutor` / `student` / `hardening` | 191 / 155 / 208 / 257 / 235 / 38 = **1084/1084** (idéntico a la referencia) |
| Vitest | **24/24** (11 previas + 13 nuevas: mapeo de errores, interceptor, refresh único, respuesta tardía tras logout, fallo de red) |
| `npm run audit:imports` | 0 ciclos; el único «huérfano» es `environment.local.ts` (se usa por `fileReplacements`); 6 usos de `any` preexistentes |
| `npm audit` / `npm audit --omit=dev` | 0 vulnerabilidades en ambos |
| Backend | ver `docs/PHASE9_1_VALIDATION_REPORT.md` del backend y §8 (sin cambios de Go en esta integración) |

## 4. Seguridad (comprobada en navegador y por HTTP)
Cookies reales en Chromium con HTTPS (Secure, HttpOnly, SameSite=Strict, Path, host-only); CSRF (403 sin Origin/cabecera/origen autorizado); CORS no necesario (mismo origen por proxy); expiración y rotación; refresh único por pestaña y respuesta tardía descartada tras logout (vitest); logout con limpieza local previa; logout fallido por red informa sin restaurar; sin tokens en el almacenamiento web; evidencias solo vía endpoint autorizado (403 a ajenos); inyección SQL; IDOR; escritura prohibida por rol; red institucional **no desactivada** (rechazo real `network_not_allowed`). El interceptor solo adjunta credenciales a `/api/` del origen configurado (vitest). No hay secretos en Git (claves ficticias solo en `scripts/integration/env.sh`).

**No verificado:** cookies `Secure` con el dominio y TLS de producción; rate limiting de refresh/logout; carga; ataques de XSS dirigidos (se usa el sanitizador por defecto de Angular y no hay `innerHTML` nuevo).

## 5. Responsive (9 anchos)
320, 375, 390, 430, 440, 768, 1024, 1440 y 1920 px en 19 pantallas de los 4 roles con datos reales: **sin desbordamiento horizontal** (19/19). El flujo del escáner QR del alumno se ejecutó con viewport de 390 px (escenario C); el formulario de justificantes solo se ejercitó a 1440 px (pendiente revisarlo en móvil). No se hizo revisión visual comparada con Figma píxel a píxel en esta etapa.

## 6. Hallazgos corregidos durante la integración
1. Listado de justificantes sin `evidence`/`reviews` rompía la plantilla → se completa con `GET /{id}` (D-J1).
2. Con varios periodos activos, pantallas del profesor ocultaban asignaciones de los demás → se consideran todos los activos; filtros por defecto «todos» si hay varios; `getActive` = el más reciente.
3. Pestaña NFC visible en modo real → solo demo.
4. «Próxima revisión» del seguimiento (sin contrato) → oculta en real.
5. Promedio, estado y «al corriente» (sin definición institucional) se calculaban en el navegador con datos reales → en modo real se muestran como «—» y solo se conserva la categoría por unidad que da el backend.
6. `role="student"` como atributo ARIA inválido en `edu-schedule-view` (axe `aria-roles`).

## 7. Accesibilidad (automatizada, no WCAG completo)
axe-core (WCAG 2.0/2.1 A y AA) sobre 19 pantallas: **sin** violaciones `serious/critical` salvo **`color-contrast`** (2 a 5 nodos por pantalla, p. ej. el verde primario `#029a7b` sobre blanco en texto pequeño, ratio ≈ 3.5:1 < 4.5:1, y textos secundarios sobre fondos pastel). Son **tokens de color del diseño de Figma**: no se modificaron (Figma es la referencia visual oficial); queda como **decisión de diseño pendiente**. No se hizo revisión manual completa con lector de pantalla; el diálogo del escáner usa `role`/`aria-label`, mensajes `role=status/alert` y alternativa de entrada manual.

## 8. Limitaciones
- (Corregido en el cierre) La rotación del QR ya se detiene cuando el backend confirma el cierre de la sesión.
- Una pestaña sin sesión provoca un `401` esperado en `POST /api/auth/refresh` (se ve como error de red en la consola del navegador).
- Teléfono físico, navegador de producción con dominio TLS y carga: pendientes.

## 9. Cierre definitivo — estado de las pruebas (honesto)
Se distinguen tres grupos. **No se declara aprobado nada que no terminó.**

### 9.1 Aprobadas ANTES de las últimas correcciones (etapa anterior; no repetidas)
Suites reales `smoke` 25/25 · `scenario-auth` 21/21 · `scenario-flows` 95/95 · `scenario-qr` 18/18 · `scenario-persistence` 8/8 · demo `professor` 208 · `tutor` 257 · `student` 235 · `hardening` 38 (referencia 1084/1084 en total). Backend: línea base de la Fase 9.1 (999 pruebas) sin cambios de Go.

### 9.2 Aprobadas DESPUÉS de las últimas correcciones (ejecutadas en esta etapa)
| Prueba | Resultado |
|---|---|
| Vitest (`npx ng test --watch=false`) | **32/32** (4 archivos; nuevas: reintento de escrituras con/sin `WWW-Authenticate`, 403 sin renovación, respuesta tardía tras cambio de cuenta, detalle de justificantes bajo demanda) |
| Demo e2e `auth` | **191/191** |
| Demo e2e `director` | **155/155** |
| Real `scenario-director` (M: asignación de tutor reflejada en el alcance del Tutor, Analytics, Alertas, Auditoría no disponible, 403 de Tutor, 409 `term_closed`) | **25/25** |
| Real `scenario-qr-rotation` (N: cierre externo → rotación se detiene; red caída → no se declara cerrada y se recupera) | **8/8** |
| Real `responsive-a11y` (tras los cambios de contraste, con 22 pantallas incl. las 3 nuevas) | **44/44**: 22 sin desbordamiento + 22 axe sin violaciones serias/críticas (antes: `color-contrast` en 19 pantallas) |
| `npm run audit:imports` | ejecutado (sin ciclos nuevos reportados en la salida vista) |
| `npm run build` (producción) | OK, inicial **381.76 kB** (< 600 kB); 0 marcadores de mocks/credenciales demo en el artefacto |
| `npx ng build -c demo` | OK, inicial **387.60 kB** |
| `npm audit` (frontend) | 0 vulnerabilidades |

### 9.3 OMITIDAS por falta de tiempo y memoria (autorizado por el usuario)
- Demo e2e `professor`, `tutor`, `student`, `hardening`: **no terminaron** (el sistema detuvo el proceso por memoria). **Sin resultado tras las últimas correcciones.** Riesgo conocido: `hardening.mjs` y `director.mjs` se adaptaron al nuevo marcador único «Pronto» (Auditoría); los cambios de periodos activos (Alumno/Horario) y del detalle de justificantes no se re-verificaron con esas suites demo.
- Real `smoke`, `scenario-auth`, `scenario-flows`, `scenario-qr`, `scenario-persistence` **no se repitieron** sobre el código final (incluye la comprobación de justificantes E/F tras eliminar el N+1 y el filtrado de periodos en cliente).
- `npm audit` del backend, `go vet/build/test/-race`, pruebas PostgreSQL y validación OpenAPI: no se repitieron (sin cambios de Go; solo se añadieron scripts `.ps1` y guardas en `env.sh`). Los scripts `.ps1` se ejercitaron en la práctica (`db-up`, `seed`, `api`) pero `stop.ps1` y `db-reset.ps1` **no** se ejecutaron.
- Teléfono físico, navegadores distintos de Chromium, carga y GitHub Actions: pendientes.
