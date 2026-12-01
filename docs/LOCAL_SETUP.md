# Entorno local de integración real (Angular + Go + PostgreSQL)

> Reproducible desde un clon limpio. Todo es **ficticio y local**: no uses estas contraseñas, claves ni la red de pruebas fuera de tu equipo. No toca producción, AWS ni la infraestructura de otros integrantes. Los scripts viven en el repositorio del backend (`scripts/integration/`).

## 0. Requisitos
Node 24 y npm 11, Go 1.27, Docker Desktop y Chromium de Playwright (`npx playwright install chromium`). **Windows:** todo se hace desde **PowerShell** con `scripts/integration/*.ps1` (equivalentes a los `.sh`); Git Bash solo hace falta si prefieres los `.sh` (y para `scenario-persistence.mjs`). Si PowerShell bloquea scripts: `powershell -NoProfile -ExecutionPolicy Bypass -File <script>`. Angular usa un certificado autofirmado de `ng serve --ssl` (acepta la advertencia del navegador una vez; no hace falta OpenSSL).

Rutas usadas en esta guía (ajusta las tuyas): frontend `C:\Users\jaret\Documents\Escuela\EDUTRAK_FRONTEND`, backend `C:\Users\jaret\Documents\Escuela\EDUTRAK BACK`.

## Arranque rápido en Windows (PowerShell)
```powershell
# Terminal 1 — backend
cd "C:\Users\jaret\Documents\Escuela\EDUTRAK BACK"
.\scripts\integration\db-up.ps1      # PostgreSQL 127.0.0.1:5545 (volumen edutrak_integration_pgdata)
.\scripts\integration\seed.ps1       # primer ADMIN + datos demo ficticios (idempotente)
.\scripts\integration\api.ps1        # compila, migra y ejecuta la API en :8080 (primer plano)
# Terminal 2 — frontend
cd "C:\Users\jaret\Documents\Escuela\EDUTRAK_FRONTEND"
npm run start:local                  # https://localhost:4200 con proxy /api -> 127.0.0.1:8080
# Detener: Ctrl+C en cada terminal, o (en el backend) .\scripts\integration\stop.ps1  (el volumen NO se borra)
```
`env.ps1`/`env.sh` **se niegan a cargar** si `APP_ENV` no es `development` o `DATABASE_URL` no apunta a 127.0.0.1/localhost, y `seed demo` se niega con `APP_ENV=production`: no pueden ejecutarse contra una base de producción. `db-reset.ps1` borra SOLO `edutrak-integration-pg` y `edutrak_integration_pgdata`. Los bloques `bash` de abajo son para **Git Bash**; en PowerShell usa el `.ps1` equivalente.

### Probar el escáner QR con un teléfono (procedimiento manual; no automatizado ni probado en esta etapa)
1. PC y teléfono en la misma Wi‑Fi. Frontend: `npx ng serve --configuration local --ssl --host 0.0.0.0` (HTTPS es obligatorio para la cámara). Backend: añade `https://<IP-del-PC>:4200` a `AUTH_ALLOWED_ORIGINS` y la IP del teléfono a `ALLOWED_NETWORKS` (la validación de red NO se desactiva).
2. En el teléfono abre `https://<IP-del-PC>:4200`, acepta el certificado e inicia sesión como Alumno; en el PC, como Profesor, inicia la asistencia por QR.
3. En el Alumno pulsa «Escanear QR», concede la cámara y apunta al código del PC: debe registrarse `PRESENT`/`QR`. Anota navegador/modelo y resultado.

## 1. PostgreSQL (contenedor y volumen PROPIOS)
```bash
cd "<backend>"
bash scripts/integration/db-up.sh        # contenedor edutrak-integration-pg, volumen edutrak_integration_pgdata, 127.0.0.1:5545
```
No usa ningún otro contenedor ni volumen. Los datos **persisten** entre reinicios. Para empezar de cero (borra SOLO ese contenedor y volumen): `bash scripts/integration/db-reset.sh`.

## 2. Migraciones, semilla y API Go
```bash
cd "<backend>"
source scripts/integration/env.sh                 # variables de integración (ver §6)
go build -o tmp/edutrak-migrate ./cmd/migrate && ./tmp/edutrak-migrate    # 13 migraciones (incluye 0013)
go build -o tmp/edutrak-seed ./cmd/seed
./tmp/edutrak-seed                               # primer ADMIN (número 10000001)
./tmp/edutrak-seed demo                          # datos académicos ficticios (idempotente; se niega con APP_ENV=production)
bash scripts/integration/api.sh                  # compila y ejecuta la API en http://127.0.0.1:8080 (migra antes de arrancar)
curl http://127.0.0.1:8080/readyz                # {"status":"ready"}
```

## 3. Angular con HTTPS y proxy de mismo origen
```bash
cd "<frontend>"
npm ci
npm run start:local        # ng serve --configuration local --ssl --port 4200  →  https://localhost:4200
```
La configuración `local` usa `environment.local.ts` (`dataSource: 'http'`, `mockAuth: false`, **sin** mocks en el bundle) y `proxy.conf.json`, que reenvía `/api` y `/healthz` a `http://127.0.0.1:8080` con `X-Forwarded-For`. Navegador y API quedan bajo el mismo origen (como detrás de NGINX en producción), la cookie `__Secure-edutrak_refresh` se emite con `Secure` sobre HTTPS y la API recibe el `Origin` real `https://localhost:4200`. El certificado de `ng serve --ssl` es autofirmado: acéptalo en el navegador (Playwright usa `ignoreHTTPSErrors`).

Modos de Angular (no los mezcles):
| Comando | Datos | Auth |
|---|---|---|
| `npm run start:local` | API Go + PostgreSQL | real (cookie HttpOnly) |
| `npm start` (development) | mocks | simulada (demo) |
| `npx ng build -c demo` | mocks (build optimizado de demostración) | simulada |
| `npx ng build` (production) | HTTP | real; **sin** mocks ni cuentas demo |

## 4. Cuentas ficticias locales
Contraseña de la semilla demo: `demo-passphrase-2026` (variable `DEMO_PASSWORD`). ADMIN: `10000001` / `admin-local-passphrase-2026` (solo para pruebas de reset; el ADMIN no tiene interfaz).

| Rol | Número institucional | Notas |
|---|---|---|
| DIRECTOR | 90000001 | Dirección Demostración |
| TUTOR | 91000001 / 91000002 | grupos 2A / 2B |
| TEACHER | 92000001 / 92000002 | MAT1 / PRO1 del grupo 2A |
| STUDENT | 93000001 … 93000006 | Ana, Beto, Carla, Diego, Elena, Fabián |

## 5. Pruebas
```bash
# Frontend (unitarias)
npx ng test --watch=false
# Regresión del modo DEMO (requiere `npm start`, http://localhost:4200 con mocks): 
npm run e2e:auth ; npm run e2e:director ; npm run e2e:professor ; npm run e2e:tutor ; npm run e2e:student ; npm run e2e:hardening
# Integración REAL (requiere PostgreSQL + API + `npm run start:local`):
node scripts/e2e-real/smoke.mjs                 # recorre las pantallas de los 4 roles
node scripts/e2e-real/scenario-auth.mjs         # I  autenticación real
node scripts/e2e-real/scenario-flows.mjs        # A,B,D,E,F,G,H,K,L
node scripts/e2e-real/scenario-qr.mjs           # C  QR con cámara simulada (~2.5 min: espera el vencimiento del token y la tolerancia)
node scripts/e2e-real/scenario-director.mjs     # M  Asignaciones de tutores, Analytics, Alertas, Auditoría (no disponible)
node scripts/e2e-real/scenario-qr-rotation.mjs  # N  rotación del QR: cierre externo y pérdida de conectividad (~1.5 min)
node scripts/e2e-real/scenario-persistence.mjs  # J  reinicia la API y PostgreSQL
node scripts/e2e-real/responsive-a11y.mjs       # responsive 9 anchos + axe
# Backend
cd "<backend>" && go vet ./... && go build ./... && TEST_DATABASE_URL=… go test ./...
```
Las capturas y resultados de la suite real se guardan en `.design-reference/full-integration/` (ignorada por Git; no contienen tokens ni contraseñas).

## 6. Configuración del backend para integración (`scripts/integration/env.sh`)
`APP_ENV=development`; `AUTH_ALLOWED_ORIGINS=https://localhost:4200,http://localhost:4200` (CSRF); `ALLOWED_NETWORKS=127.0.0.1/32,::1/128` y `TRUSTED_PROXIES=127.0.0.1/32,::1/128` (red institucional de PRUEBAS explícita: la validación **no** se desactiva; una IP de cliente distinta, vía `X-Forwarded-For` del proxy de confianza, se rechaza con 403 `network_not_allowed`); `STORAGE_DIR=./tmp/integration-evidence` (privado, fuera del web root). `AUTH_COOKIE_INSECURE_DEV` **no** se usa: la cookie `Secure` se valida de verdad sobre HTTPS.

## 7. Detener
```bash
# API: cerrar el proceso que escucha en :8080 (o Ctrl+C si corre en primer plano)
# Angular: Ctrl+C en `npm run start:local`
docker stop edutrak-integration-pg        # los datos se conservan en el volumen
```

## 8. Problemas frecuentes
- `403 csrf_*` en login: el origen del navegador no está en `AUTH_ALLOWED_ORIGINS`, o la petición no pasa por el proxy.
- La API de producción no arranca sin `AUTH_ALLOWED_ORIGINS` https: es intencional (ver `PRODUCTION_DEPLOYMENT_REQUIREMENTS.md`).
- Cuenta bloqueada tras varios intentos fallidos: espera el `Retry-After` (15 min) o reinicia la API (el limitador está en memoria).
- El primer `401` de `/api/auth/refresh` al abrir la aplicación sin sesión es **esperado** (no hay cookie): el navegador lo muestra como error de red en la consola.
