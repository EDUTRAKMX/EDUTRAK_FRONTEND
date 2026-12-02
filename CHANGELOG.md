# Changelog

All notable changes to the EDUTRAK frontend are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow [Semantic Versioning](https://semver.org/).
Release process: `docs/PROCESO_DE_LIBERACION.md` in the organization repository.

## [Unreleased]

Candidate for `v1.0.0-rc.1` together with the backend (a proposal: no tag has been published and nothing has been validated in production).
Requires the backend migration `0014_mfa_sessions_recovery.sql` and `api/openapi.yaml` with 95 operations.

### Added
- Two-step login: after the password, accounts with MFA enter a TOTP or backup code (`POST /api/auth/mfa/verify`).
- Account security page for the four roles (`/{role}/seguridad`): TOTP enrolment with QR and manual key, one-time backup codes
  (copy/download), regenerate/disable, device list with remote revocation, recovery phone (SMS-verified) and secret question.
- Password recovery page (`/recuperar-contrasena`): e-mail, SMS and call channels (only those the deployment offers), generic
  messages that never reveal whether an account exists.
- Handling of `403 mfa_setup_required` (role policy): redirects to the security page.
- `SecurityApi` port with HTTP and "unavailable" (demo) implementations; contracts in `shared/models/security.model.ts`.
- 23 Vitest tests and the real-browser scenario `scripts/e2e-real/scenario-security.mjs` (39 checks).
- `frontend-ci.yml` GitHub Actions workflow and a pull request template.

### Changed
- `AuthApi.login` may return an MFA challenge instead of a session; `AuthService.login` returns `User | MfaRequired`.
- Navigation: a "Seguridad" entry (group "Cuenta") for every role.
- Initial bundle (production, raw): 381.76 kB → 401.47 kB (+19.71 kB; transfer 97.80 → 103.05 kB) measured against `master` at `53b2163`.

### Security
- TOTP secret, backup codes, challenge and reset tokens live only in component memory; verified absent from `localStorage`,
  `sessionStorage` and the URL by the real-browser scenario.
- Endpoints that carry a password or code opt out of the automatic 401 session renewal.

### Not verified
- Real delivery of SMS and voice calls (no provider account); the SMTP path was exercised only with the development console adapter.
- The new GitHub Actions workflow has not run yet.
- The primary button measures 4.42:1 contrast in its `:hover` state (white on the hover colour); this predates the change and is outside its scope.

## [0.x] - before this change
Phases 1-9 (shell, mock and real data sources, role screens, real integration). See `docs/` and the repository history.
