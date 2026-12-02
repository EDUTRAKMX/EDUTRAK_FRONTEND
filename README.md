<div align="center">

# EDUTRAK · Frontend

### Interfaz web de seguimiento académico y acompañamiento tutorial

[![Angular](https://img.shields.io/badge/Framework-Angular-DD0031?logo=angular&logoColor=white)](https://angular.dev/)
![TypeScript](https://img.shields.io/badge/Lenguaje-TypeScript-3178C6?logo=typescript&logoColor=white)
![Estado](https://img.shields.io/badge/Estado-Arquitectura%20propuesta%20%2F%20desarrollo-orange)

**[Organización](https://github.com/EDUTRAKMX)** · **[Backend](https://github.com/EDUTRAKMX/EDUTRAK_BACKEND)** · **[Prototipos Figma](https://www.figma.com/design/6XQ9NdLBIaU6ncl1KT32LF/EDUTRAK?node-id=0-1)**

</div>

> **Aviso de alcance:** este repositorio está destinado al frontend Angular de EDUTRAK. La arquitectura, rutas y estructura detalladas a continuación son **especificaciones de la Unidad 2**, no afirmaciones de que el código ya exista. Actualizar este README conforme se implementen y prueben los módulos.

## 1. Propósito

Construir la interfaz web de EDUTRAK para que **Alumnos, Profesores, Tutores, Directores de Carrera y Administradores** puedan utilizar los procesos académicos de acuerdo con sus permisos. El frontend se encargará de presentación, navegación, formularios, retroalimentación y comunicación con la API del backend Go.

La **autorización real siempre pertenece al backend**; ocultar botones o proteger rutas en Angular no reemplaza verificar permisos en el servidor.

## 2. Stack elegido y enfoque

| Área | Tecnología / decisión |
| --- | --- |
| Framework | **Angular** con TypeScript. |
| Componentes | **Standalone components** y reutilización. |
| Organización | Arquitectura **feature-based**. |
| Navegación | Angular Router, rutas por funcionalidad y carga diferida. |
| Formularios | **Reactive Forms** con validación cliente. |
| HTTP | `HttpClient` y contratos tipados con la API Go. |
| Estado | Estado local y **Signals** cuando corresponda; **RxJS** para procesos asíncronos. |
| UI/UX | Sistema visual documentado en Figma; responsive escritorio/móvil. |
| Pruebas | Tests de componentes, servicios, guards y validaciones (herramienta concreta por definir al crear el proyecto). |

No se ha fijado una versión exacta de Angular ni una librería global de estado; se documentarán tras crear y validar el proyecto.

## 3. Diseño y prototipos

**[Ver diseño de EDUTRAK en Figma](https://www.figma.com/design/6XQ9NdLBIaU6ncl1KT32LF/EDUTRAK?node-id=0-1)**

La implementación debe mantener la identidad de los prototipos. La guía preliminar documentada en la Unidad 1 incluye:

| Token | Valor propuesto |
| --- | --- |
| Primario | `#029A7B` |
| Primario claro | `#6CC8B4` |
| Burgundy / acento | `#8A2D40` |
| Fondo | `#F6F8F8` |
| Superficie | `#FFFFFF` |
| Texto principal | `#17201F` |
| Borde | `#D9E3E0` |
| Tipografía | **Inter** |
| H1 / H2 | **32 px Bold** / **24 px Semibold** |
| Cuerpo / caption | **14 px Regular** / **12 px Medium** |
| Iconos | **Lucide**, según los prototipos. |

Estas decisiones provienen del **kit de diseño propuesto**; cualquier cambio debe contrastarse con Figma y registrarse en la documentación. Verificar responsive al menos a **375, 390 y 430 px**, además de escritorio.

## 4. Módulos y vistas previstas

| Feature | Vistas / responsabilidades |
| --- | --- |
| `identity` | Inicio de sesión, perfil, cambio de contraseña, acceso denegado. |
| `academic` | Periodos, grupos, materias, asignaciones y horarios según rol. |
| `attendance` | Sesiones, visualización QR, lectura NFC cuando aplique, registro manual, estados y resumen. |
| `grades` | Captura y consulta de notas por unidad, promedios y categorías NA/SA/DE/AU. |
| `justifications` | Solicitudes, adjuntos, historial, revisión del Tutor y resolución del Profesor. |
| `tutoring` | Alumnos, observaciones, acuerdos, seguimiento y alertas. |
| `analytics` | Dashboards e indicadores explicables. |

**Roles:** Administrador, Director de Carrera, Profesor, Tutor y Alumno. Cada perfil tendrá navegación y pantallas específicas basadas en permisos y relación con los recursos.

## 5. Arquitectura frontend propuesta

Se organizará el proyecto **por funcionalidades**, separando configuración transversal, elementos reutilizables y procesos académicos. La estructura es una propuesta inicial a ajustar al código real:

```text
src/
└── app/
    ├── core/
    │   ├── auth/             # Estado de sesión, guards y permisos de navegación
    │   ├── http/             # Interceptores, errores y cliente API
    │   └── config/           # Configuración de la aplicación
    ├── shared/
    │   ├── components/       # Cards, botones, inputs, tablas, estados vacíos
    │   ├── pipes/
    │   └── utils/
    ├── layouts/              # Shell y navegación por rol, escritorio y móvil
    ├── features/
    │   ├── identity/
    │   ├── academic/
    │   ├── attendance/
    │   ├── grades/
    │   ├── justifications/
    │   ├── tutoring/
    │   └── analytics/
    ├── app.routes.ts
    └── app.config.ts
```

Dentro de una feature se podrán usar `pages/`, `components/`, `services/`, `models/` y `state/` **solo cuando el módulo lo necesite**. Evitar dependencias directas entre features; mover a `shared/` únicamente las piezas que realmente sean reutilizables.

```mermaid
flowchart LR
    A[Página o componente Angular] --> B[Servicio de feature]
    B --> C[HttpClient / interceptores]
    C --> D[API REST Go]
    D --> E[(PostgreSQL)]
    F[Guard de navegación] --> A
    G[Tokens de diseño / componentes shared] --> A
```

## 6. Reglas de presentación y validación

### Identidad y seguridad

- Redirigir según sesión y permisos comunicados por la API.
- Gestionar correctamente **401** (sesión no válida), **403** (sin permisos), **404** y fallos generales.
- No guardar contraseñas ni secretos en el código; no suponer que un guard protege recursos del servidor.
- Limitar la información visible a los perfiles autorizados; el backend confirma la autorización.

### Asistencia

- Mostrar sesiones abiertas o cerradas y el método disponible: **QR dinámico**, **manual** y **NFC** opcional.
- El Alumno escanea QR desde su propia sesión; el Profesor inicia y controla la sesión.
- Comunicar errores de QR expirado, inscripción no válida o fallo de red; no confirmar asistencia si la API la rechazó.
- Prevenir visualmente envíos repetidos y actualizar estados desde el resultado real del servidor.

### Calificaciones

- Aceptar notas decimales en el rango **0.00–100.00** y conservar el valor ingresado.
- Mostrar categorías **NA <80**, **SA [80,90)**, **DE [90,100)** y **AU = 100**, **sin redondear para clasificar**.
- La categoría presentada debe ser consistente con la respuesta autoritativa de Go.

### Justificantes

- Validar motivo y descripción; archivos **PDF/JPG/JPEG/PNG** hasta **10 MB por archivo**.
- Mostrar estado de la solicitud y revisiones en el orden **Alumno → Tutor → Profesor**.
- Tratar los documentos como privados; evitar URLs públicas sin autorización.

### Accesibilidad y responsive

- Usar elementos semánticos, etiquetas de campos, foco visible y mensajes de error claros.
- Mantener zonas táctiles utilizables y tablas/listas accesibles desde móvil.
- No perder columnas, estados o acciones relevantes en la adaptación responsive.
- Mantener el sistema visual de Figma, no sustituirlo por un diseño genérico.

## 7. Integración con el backend

El frontend consume la **API HTTP/JSON en Go** ([EDUTRAK_BACKEND](https://github.com/EDUTRAKMX/EDUTRAK_BACKEND), contrato en `api/openapi.yaml` de ese repositorio) con PostgreSQL. Hay **dos modos separados**:

- **Real:** `HttpAuthApi` + repositorios HTTP (`src/app/core/http/**`, cargados de forma diferida), cookie de refresh `HttpOnly`, access token solo en memoria, interceptor con Bearer/CSRF y un único reintento ante 401. Nunca se sustituye una respuesta fallida por datos simulados.
- **Demo:** `MockAuthApi` + `MockDatabase` (solo en `npm start` y `ng build -c demo`). El build de producción no los contiene.

Documentos: [`docs/FULL_INTEGRATION_REPORT.md`](docs/FULL_INTEGRATION_REPORT.md), [`docs/API_CONTRACT_MATRIX.md`](docs/API_CONTRACT_MATRIX.md), [`docs/REAL_INTEGRATION_TEST_REPORT.md`](docs/REAL_INTEGRATION_TEST_REPORT.md), [`docs/LOCAL_SETUP.md`](docs/LOCAL_SETUP.md), [`docs/PRODUCTION_DEPLOYMENT_REQUIREMENTS.md`](docs/PRODUCTION_DEPLOYMENT_REQUIREMENTS.md), [`docs/FULL_INTEGRATION_PROGRESS.md`](docs/FULL_INTEGRATION_PROGRESS.md).

### Seguridad de la cuenta (Unidad 3)

Pantallas nuevas, con el sistema visual existente y para los 4 roles:

| Pantalla | Ruta | Qué hace |
|---|---|---|
| Login con segundo factor | `/login` | Tras la contraseña, si la cuenta tiene MFA muestra el campo de código (TOTP de 6 dígitos o código de respaldo). El desafío se canjea en `POST /api/auth/mfa/verify`; **no hay sesión ni cookie** antes de ese paso. |
| Seguridad de la cuenta | `/{rol}/seguridad` (menú «Seguridad»; `/seguridad` redirige al rol principal) | Activar MFA con código QR y clave manual, 10 códigos de respaldo (copiar/descargar, un solo uso), regenerarlos, desactivar (contraseña + código); lista de dispositivos con cierre remoto y «cerrar las demás»; teléfono de recuperación verificado por SMS y pregunta secreta (complemento). |
| Recuperar contraseña | `/recuperar-contrasena` | Identificar la cuenta → código recibido por el canal elegido → nueva contraseña (con respuesta secreta si la cuenta la tiene). Solo ofrece los canales que el despliegue puede entregar. La interfaz nunca afirma que la cuenta existe. |

Decisiones: el secreto TOTP, los códigos de respaldo y los tokens de recuperación viven solo en memoria mientras el diálogo/pantalla está abierto (nunca en almacenamiento, URL ni registros); los endpoints que reciben contraseña o código usan `NO_SESSION_RETRY` para que un 401 por dato incorrecto no dispare una renovación de sesión; un `403 mfa_setup_required` (política por rol) lleva a `/seguridad`; en modo demo (`mockAuth`) estas funciones se declaran **no disponibles** en lugar de simular un autenticador. Contrato: `src/app/shared/models/security.model.ts` y `docs/API_CONTRACT_MATRIX.md`.

## 8. Instalación y ejecución local

Node 24 / npm 11, Angular 22. `npm ci`. Tres formas de ejecutar (detalle y cuentas ficticias en [`docs/LOCAL_SETUP.md`](docs/LOCAL_SETUP.md)):

- **Real (Angular + Go + PostgreSQL):** levantar PostgreSQL y la API con los scripts `scripts/integration/` del backend y luego `npm run start:local` → `https://localhost:4200` (HTTPS con proxy `/api` de mismo origen).
- **Demo con mocks:** `npm start` → `http://localhost:4200`.
- **Builds:** `npm run build` (producción, sin mocks), `npx ng build -c demo`, `npm run build:local`.

No subir `.env` con secretos. Las cuentas y claves de la guía son ficticias y solo locales.

## 9. Pruebas y calidad (propuesta original; estado actual al final de esta sección)

Las pruebas unitarias se ubicarán junto a sus componentes o servicios, normalmente en archivos `*.spec.ts`:

- `core/auth/`: navegación por roles, guards y fallos 401/403.
- `features/attendance/`: estados de sesión, manejo de errores y prevención de doble envío.
- `features/grades/`: decimales, 0/100, valores fuera de rango y categorías visibles.
- `features/justifications/`: validación de formularios y archivos, estados y errores.
- Servicios HTTP: petición, respuestas y manejo de errores mediante dobles de prueba.

**Meta interna sugerida:** 70 % de cobertura en servicios y lógica relevante de formularios; no es una exigencia de la rúbrica ni una cobertura medida.

**CI:** `.github/workflows/frontend-ci.yml` (Node 24; `npm ci` → auditoría de imports → `ng test` → build de producción → tamaño del bundle → comprobación de que el build de producción no contiene la autenticación simulada → build demo → `npm audit --omit=dev --audit-level=high`) en cada PR y push a `master`. **Aún no se ha ejecutado en GitHub**: se ejecutará con el Pull Request de esta rama; no hay lint configurado.

**Estado actual de pruebas (medido localmente, Unidad 3):** 65 pruebas Vitest en 8 archivos (23 nuevas de MFA, sesiones y recuperación) y la suite de integración real con navegador (`smoke` 25, `auth` 21, `security` 39, `flows` 95, `qr` 18, `persistence` 8 comprobaciones). No se mide cobertura de código del frontend (no hay herramienta de cobertura configurada).

## 10. Flujo Git, commits y PR

- Trabajar en ramas desde `main`: `feat/<modulo>-<tema>`, `fix/<modulo>-<tema>`, `docs/<tema>` o `chore/<tema>`.
- Utilizar **Conventional Commits**: `feat(attendance): add QR view`, `fix(grades): preserve decimals`, `test(auth): add guard tests`.
- Abrir PR hacia `main` con alcance, ticket/requisito, capturas de interfaz, pruebas y posibles cambios de contrato API.
- Solicitar revisión de al menos otro integrante cuando sea posible.
- No fusionar si las validaciones configuradas fallan; preferir **Squash Merge** y borrar la rama integrada.
- No subir datos reales de estudiantes, documentos de justificantes ni credenciales.

## 11. Estado y próximos hitos

- [x] Selección de Angular y arquitectura propuesta por funcionalidades (documentación).
- [x] Prototipos y guía visual de referencia en Figma (diseño académico).
- [ ] Inicializar proyecto Angular y fijar versiones.
- [ ] Implementar shell responsive, navegación y autenticación.
- [ ] Conectar los módulos a contratos reales de API.
- [ ] Implementar pruebas y configurar GitHub Actions.
- [ ] Verificar accesibilidad y funcionamiento escritorio/móvil.

## 12. Equipo y referencias

**Responsable principal de frontend y UX:** Daniela Cabello González.  
**Integración de asistencia:** Juan Pablo González Juárez.  
**Arquitectura y contratos API:** Jaret Eduardo González Carrasco.  
**QA y validación de datos:** Ernesto Herrera Martínez.

- [Organización EDUTRAKMX](https://github.com/EDUTRAKMX)
- [Repositorio backend](https://github.com/EDUTRAKMX/EDUTRAK_BACKEND)
- [Prototipos oficiales del equipo en Figma](https://www.figma.com/design/6XQ9NdLBIaU6ncl1KT32LF/EDUTRAK?node-id=0-1)

---

**Proyecto académico de la Universidad Tecnológica de Torreón.** Este README documenta decisiones y objetivos, no certifica implementación ni despliegue.

## Verificación y herramientas de desarrollo (Fase 7)

- `npm start` — servidor de desarrollo con datos simulados.
- `npm run build` — build de producción (**no incluye mocks ni credenciales demo**; autenticación y repositorios HTTP reales). `npx ng build -c demo` — build de demostración con mocks. `npm run start:local` — integración real con HTTPS y proxy.
- `npm run e2e:real` / `node scripts/e2e-real/<escenario>.mjs` — suite de integración REAL (requiere PostgreSQL + API + `start:local`). `scenario-security.mjs` cubre MFA TOTP, códigos de respaldo, cierre remoto de sesiones y recuperación de contraseña; necesita el backend con `DATA_ENCRYPTION_KEY` y `RECOVERY_DEV_CONSOLE=true` (`scripts/integration/env.sh` del backend ya los define) y lee los códigos del log de la API (`API_LOG`, por defecto `../EDUTRAK BACK/tmp/api.log`). El escenario `persistence` acepta `GIT_BASH` y `BACKEND_DIR` si Git/el backend están en otra ruta.
- `npx ng test --watch=false` — pruebas unitarias (Vitest).
- `npm run e2e:auth|director|professor|tutor|student|hardening` — verificaciones funcionales con Playwright (requieren `npm start` y `npx playwright install chromium`; **no son pruebas unitarias ni miden cobertura**).
- `npm run icons:generate` — regenera `src/app/shared/icons/lucide-icons.ts` al usar un icono nuevo. `npm run audit:imports` — ciclos, archivos huérfanos y `any`.
- Informes: `docs/FRONTEND_HARDENING_REPORT.md`, `docs/FRONTEND_VALIDATION_REPORT.md`, `docs/BACKEND_CONTRACT_GAP_ANALYSIS.md`, `docs/HTTP_INTEGRATION_PLAN.md`.

## Integración real en Windows
Guía completa en `docs/LOCAL_SETUP.md` (PowerShell: `scripts/integration/*.ps1` del backend + `npm run start:local`). Destinos del Director: Asignaciones de tutores, Analytics y Alertas con datos reales; Auditoría aún no disponible.
