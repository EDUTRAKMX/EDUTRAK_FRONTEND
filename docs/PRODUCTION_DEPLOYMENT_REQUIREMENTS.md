# Requisitos pendientes para producción (AWS, NGINX, HTTPS, CI/CD)

> La integración local correcta **no** garantiza un despliegue seguro. Este documento no modifica Terraform, Ansible ni workflows (trabajo de otros integrantes): lista lo que debe coordinarse. Base: lectura de `infra/` y `.github/workflows/infra-aws.yml` del backend (ver `docs/HTTP_AUTH_IMPLEMENTATION.md` §14.5 del backend). **No se desplegó nada en AWS.**

## 1. Bloqueos (la aplicación no funcionaría hasta resolverlos)
| # | Requisito | Detalle |
|---|---|---|
| 1 | **`AUTH_ALLOWED_ORIGINS`** | La API con `APP_ENV=production` no arranca sin ella y solo acepta `https`. Hoy `infra/ansible/roles/servidor_web/defaults/main.yml` fija `APP_ENV: production` y no define la variable. Debe valer el origen público exacto (`https://<dominio>`), sin barra final. |
| 2 | **HTTPS y dominio** | La entrada actual es HTTP (puerto 80, sin dominio). El navegador **no guarda** la cookie `__Secure-edutrak_refresh` (`Secure`) recibida por HTTP: el inicio de sesión no persistiría. Hace falta certificado TLS y dominio en el balanceador. No existe excepción para producción (`AUTH_COOKIE_INSECURE_DEV` se rechaza). |
| 3 | **Angular y API bajo el mismo origen** | Los NGINX actuales envían todo `/` a la API Go. Hay que servir el build de Angular (`ng build` → `dist/edutrak/browser`) y reenviar solo `/api/` (y `/healthz`) a Go, con `try_files … /index.html` para las rutas de Angular. Mismo esquema, host y puerto: así no hay CORS y la cookie es de primera parte. |
| 4 | **Migración 0013** | `auth_sessions.absolute_expires_at` es `NOT NULL`: migrar y actualizar **todos** los nodos en la misma ventana (un binario antiguo falla al crear sesiones tras migrar; uno nuevo falla antes de migrar). |

## 2. Configuración del backend (producción)
`APP_ENV=production` (valor exacto; otro valor impide arrancar) · `AUTH_ALLOWED_ORIGINS=https://…` · `SESSION_ABSOLUTE_TTL` opcional (≤ 720h) · `JWT_SECRET` real y compartido por todos los nodos · `ALLOWED_NETWORKS` = IP(s) públicas de egreso reales de la institución (no `/0`; la validación de red del QR no se desactiva) · `TRUSTED_PROXIES` = direcciones de NGINX/balanceador (la cadena `X-Forwarded-For` se interpreta de derecha a izquierda; el balanceador debe **reemplazar** la cabecera) · `STORAGE_DIR` absoluto y privado (EFS) · `CORS_ALLOWED_ORIGINS` vacío (mismo origen) · `LOG_LEVEL`. Sin `AUTH_COOKIE_INSECURE_DEV`.

## 3. NGINX
- `proxy_pass` de `/api/` a Go sin reescribir `Origin`; `proxy_set_header X-Forwarded-For $remote_addr` en el primer salto.
- `client_max_body_size`: hoy 12m; las evidencias admiten hasta 10 MiB por archivo y **5 archivos** (multipart ≈ 51 MiB). Decidir el tope real (≥ 52m para el máximo del backend).
- Cabeceras de seguridad y **HSTS** en el balanceador TLS; `Cache-Control: no-store` ya lo emite la API (no sobrescribir).
- Servir Angular con caché larga para `*.js/*.css` con hash y `no-cache` para `index.html`.
- Tiempos: lectura del cuerpo de evidencias lenta en móviles (la API da 2 min solo a esa ruta).

## 4. Datos, almacenamiento y operación
- PostgreSQL privado (sin exposición pública), `sslmode=verify-full` (ya previsto en Ansible), usuario de aplicación sin DDL y usuario migrador separado, **backups** y restauración probada.
- Evidencias privadas: directorio absoluto fuera de cualquier web root, respaldado como la base de datos; **nunca** servirlas con NGINX directamente (solo vía `GET /api/justifications/{id}/evidence/{evidenceId}`).
- Depuración periódica de `auth_sessions` caducadas (no existe todavía; ver `docs/HTTP_AUTH_IMPLEMENTATION.md` §14.6).
- **Limitación de tasa distribuida** (login por nodo hoy en memoria): `limit_req` en el balanceador y, si se requiere exactitud entre nodos, tabla `UNLOGGED` en PostgreSQL (estrategia en el backend §14.6). Nunca bloquear por IP compartida (NAT institucional).
- Rotación de `JWT_SECRET` invalida todas las sesiones (planificar ventana).

## 5. Frontend
- Build de producción: `npx ng build` (`environment.ts`: `dataSource: 'http'`, `mockAuth: false`, `apiBaseUrl: ''`). Verificado: **sin** `MockDatabase`, semillas, repositorios mock, cuentas demo ni herramientas de demostración (ver `REAL_INTEGRATION_TEST_REPORT.md`).
- La cámara del QR exige **contexto seguro (HTTPS)**; sin HTTPS el navegador no ofrece `getUserMedia` (la interfaz lo detecta y ofrece escribir el código).
- Política CSP del sitio: permitir `worker`/`media` de la cámara no requiere dominios externos (jsQR se empaqueta localmente).

## 6. CI/CD
- Backend (`backend-ci.yml`): gofmt, `go mod tidy`, vet, build, pruebas con `-race` y PostgreSQL, migraciones dos veces, `seed demo`, `docker build`. **No se ha ejecutado sobre estos cambios**: no se afirma que pase en GitHub Actions.
- Frontend: `.github/workflows/frontend-ci.yml` (añadido en la Unidad 3; **aún no ejecutado en GitHub**) con `npm ci`, `npm run audit:imports`, `ng build`, `ng build -c demo`, `ng test --watch=false` y `npm audit`. Las suites Playwright reales necesitan PostgreSQL, la API y `ng serve --ssl` (ver `LOCAL_SETUP.md`); son candidatas a un job aparte.
- Secretos: nunca en Git; SSM Parameter Store (ya usado por `infra/scripts/secretos_lab.py`).

## 7. No verificado / decisiones pendientes
Cookie y flujo `Secure` en navegador **de producción** (solo HTTPS local con `ng serve --ssl`); prueba con teléfono físico del escáner QR (solo cámara simulada); WCAG completo; rendimiento con volumen real; reglas institucionales de promedio y alertas (umbrales del MVP no validados); alta/baja de cuentas ADMIN sin interfaz.

## Adiciones del cierre definitivo
- Los scripts `scripts/integration/*` (.sh/.ps1) son SOLO locales: se niegan a cargar con `APP_ENV` distinto de `development` o una `DATABASE_URL` no local. No se usan en despliegue.
- Auditoría de solo lectura para el Director: requiere decisión institucional previa (eventos, campos, retención, PII) antes de exponer un endpoint.
- Reintento de escrituras tras 401: depende de que el backend siga emitiendo `WWW-Authenticate: Bearer` solo desde el middleware de autenticación; no cambiar este comportamiento sin revisar `api.interceptor.ts`.
- Prueba del escáner con teléfono físico y HTTPS real: pendiente (procedimiento en `LOCAL_SETUP.md`).

## Unidad 3 — MFA, sesiones y recuperación (adiciones)
- **Rutas SPA nuevas** que el servidor web debe resolver con el `index.html` (mismo *fallback* que el resto): `/recuperar-contrasena`, `/seguridad` y `/{rol}/seguridad`.
- **Proxy `/api`:** las rutas nuevas (`/api/auth/mfa/*`, `/api/auth/sessions*`, `/api/auth/phone*`, `/api/auth/secret-question*`, `/api/auth/recovery/*`) pasan por la misma regla de mismo origen; los pasos anónimos de MFA y recuperación exigen `Origin` y `X-EduTrak-Client: web` (el navegador los envía; el proxy no debe eliminarlos). El `Path` de la cookie de refresh sigue siendo `/api/auth`.
- **Dependencias del backend:** migración `0014`, `DATA_ENCRYPTION_KEY` (sin ella la pantalla de seguridad declara el MFA «no disponible» y la recuperación no ofrece métodos) y, para cada canal, credenciales SMTP/Twilio del backend. **Sin credenciales reales, el canal no se ofrece**: esta interfaz no simula entregas.
- **Qué sigue pendiente de validar en despliegue:** entrega real de correo/SMS/llamada y la política `MFA_REQUIRED_ROLES` con usuarios reales (ver el repositorio de documentación de la organización).
