import { Injectable, NgZone, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, catchError, firstValueFrom, map, of, switchMap, tap } from 'rxjs';
import { AuthResult, ChangePasswordRequest, LoginRequest } from '../../shared/models/auth.model';
import { MfaRequired, MfaVerifyRequest, isMfaRequired } from '../../shared/models/security.model';
import { User } from '../../shared/models/user.model';
import { AUTH_API, AuthError } from './auth.api';
import { AUTH_PATHS } from './role-routing';
import { SESSION_PERSISTENCE } from './session-persistence';
import { SessionStore } from './session.store';

/** Se renueva el access token este tiempo antes de que expire. */
const REFRESH_LEAD_MS = 30_000;
/** Reintento de una renovación que falló por red (sin dar por revocada la sesión). */
const RETRY_AFTER_NETWORK_MS = 10_000;
const LOCK_NAME = 'edutrak-auth-refresh';
const CHANNEL_NAME = 'edutrak-auth';

export type SessionStatus = 'active' | 'none' | 'expired';
/** `ok` = nueva sesión aplicada · `rejected` = el servidor la rechazó (401): sesión terminada · `unavailable` = fallo de red/5xx: NO implica revocación. */
export type RenewOutcome = 'ok' | 'rejected' | 'unavailable';

/** Mensajes entre pestañas. NUNCA llevan tokens: solo avisan de que cambió el estado de la sesión. */
type TabMessage = { readonly type: 'logout' | 'login'; readonly from: string };

/**
 * Fachada de autenticación: orquesta el puerto `AUTH_API`, el store, la persistencia demo y la expiración. No sabe si detrás hay
 * un mock o HTTP.
 *
 * Coordinación de sesión (modo real):
 *  - UN refresh en vuelo por pestaña (`renew`), y entre pestañas serializado con Web Locks cuando el navegador los soporta
 *    (cada pestaña conserva su propio access token en memoria; la cookie la comparte el navegador). Sin Web Locks, un 401 de
 *    refresh se reintenta una vez tras una espera aleatoria corta (la cookie del ganador ya está en el navegador).
 *  - Un contador de generación (`epoch`) sube con cada login y logout: una respuesta tardía de una generación anterior se
 *    descarta, de modo que un refresh que llega después del logout no puede reactivar la sesión.
 *  - `BroadcastChannel` avisa a las demás pestañas de login/logout (sin tokens).
 *  - Un fallo de red al renovar no se trata como sesión revocada; solo un 401 definitivo la termina.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly api = inject(AUTH_API);
  private readonly store = inject(SessionStore);
  private readonly persistence = inject(SESSION_PERSISTENCE);
  private readonly router = inject(Router);
  private readonly zone = inject(NgZone);

  private timer: ReturnType<typeof setTimeout> | null = null;
  private epoch = 0;
  private inflight: Promise<RenewOutcome> | null = null;
  private readonly tabId = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : String(Math.random());
  private channel: BroadcastChannel | null = null;

  private readonly _signingOut = signal(false);
  readonly signingOut = this._signingOut.asReadonly();
  /** true si la restauración inicial no pudo contactar al servidor (distinto de «no hay sesión»). */
  readonly restoreUnavailable = signal(false);

  constructor() {
    this.openChannel();
  }

  /**
   * Primer paso del login. Devuelve el usuario si ya hay sesión, o el desafío MFA (sin sesión ni cookie) cuando la cuenta tiene
   * segundo factor: la pantalla debe completar el paso con `verifyMfa`.
   */
  login(request: LoginRequest): Observable<User | MfaRequired> {
    return this.api.login(request).pipe(
      map((result) => (isMfaRequired(result) ? result : this.openSession(result))),
    );
  }

  /** Segundo paso del login: canjea el desafío por la sesión. */
  verifyMfa(request: MfaVerifyRequest): Observable<User> {
    return this.api.verifyMfa(request).pipe(map((result) => this.openSession(result)));
  }

  private openSession(result: AuthResult): User {
    this.epoch++;
    this.start(result);
    this.broadcast('login');
    return result.user;
  }

  /**
   * Cierra la sesión: el estado local se limpia ANTES de avisar al servidor (así ninguna respuesta tardía lo restaura) y se
   * vuelve al login. Si el servidor no responde no se afirma que la sesión del servidor fue revocada: se informa.
   */
  signOut(): void {
    if (this._signingOut()) return;
    this._signingOut.set(true);
    this.epoch++;
    this.end();
    this.broadcast('logout');
    void this.router.navigateByUrl(AUTH_PATHS.login);
    this.api.logout().subscribe({
      next: () => this._signingOut.set(false),
      error: () => {
        this._signingOut.set(false);
        void this.router.navigate([AUTH_PATHS.login], { queryParams: { motivo: 'logout-sin-confirmar' } });
      },
    });
  }

  /** Sesión vencida o rechazada por el servidor: limpia el estado y lleva al login indicando el motivo. */
  expire(): void {
    this.epoch++;
    this.end();
    void this.router.navigate([AUTH_PATHS.login], { queryParams: { motivo: 'expirada' } });
  }

  /**
   * Estado actual de la sesión. Si venció (p. ej. el equipo estuvo suspendido y el temporizador no corrió), la limpia y lo
   * informa para que el guard redirija con el motivo correcto.
   */
  sessionStatus(): SessionStatus {
    const session = this.store.session();
    if (!session) return 'none';
    if (Date.now() >= session.sessionExpiresAt) {
      this.end();
      return 'expired';
    }
    return 'active';
  }

  /** PATCH /auth/password y luego /auth/me: así `must_change_password` queda limpio en la sesión. */
  changePassword(request: ChangePasswordRequest): Observable<void> {
    return this.api.changePassword(request).pipe(
      switchMap(() => this.api.me()),
      tap((user) => this.updateUser(user)),
      map(() => undefined),
    );
  }

  /**
   * Restauración al arrancar. Real: `refresh()` con la cookie (401 = no hay sesión; red caída = `restoreUnavailable`).
   * Demo: pista de sesión no secreta + `restore`.
   */
  restore(): Promise<void> {
    if (this.api.restoresFromCookie) {
      return this.renew().then((outcome) => {
        this.restoreUnavailable.set(outcome === 'unavailable');
      });
    }
    const hint = this.persistence.read();
    if (!hint || Date.parse(hint.refreshExpiresAt) <= Date.now()) {
      this.persistence.clear();
      return Promise.resolve();
    }
    return firstValueFrom(this.api.restore(hint).pipe(catchError(() => of(null)))).then((result) => {
      if (result) this.start(result);
      else this.persistence.clear();
    });
  }

  /**
   * Llamado por el interceptor tras un 401 con el access token `failedToken`. Si otra petición ya lo renovó, basta reintentar.
   * Devuelve `true` si hay un access token nuevo con el que reintentar UNA vez. Un rechazo definitivo (401) termina la sesión;
   * un fallo de red no.
   */
  renewAfterUnauthorized(failedToken: string): Promise<boolean> {
    const current = this.store.session()?.accessToken;
    if (!current) return Promise.resolve(false);
    if (current !== failedToken) return Promise.resolve(true);
    return this.renew().then((outcome) => {
      if (outcome === 'rejected') this.expireIfStill();
      return outcome === 'ok';
    });
  }

  /** Un único refresh en vuelo por pestaña; entre pestañas, serializado con Web Locks si existen. */
  renew(): Promise<RenewOutcome> {
    this.inflight ??= this.renewLocked().finally(() => (this.inflight = null));
    return this.inflight;
  }

  private async renewLocked(): Promise<RenewOutcome> {
    const generation = this.epoch;
    const locks = typeof navigator !== 'undefined' ? (navigator as Navigator & { locks?: LockManager }).locks : undefined;
    const attempt = (): Promise<RenewOutcome> => this.renewOnce(generation);
    let outcome = locks ? await locks.request(LOCK_NAME, attempt) : await attempt();
    if (!locks && outcome === 'rejected' && generation === this.epoch) {
      // Sin Web Locks otra pestaña pudo ganar la carrera de rotación: su cookie ya está en el navegador. Un reintento.
      await new Promise((r) => setTimeout(r, 200 + Math.random() * 300));
      if (generation === this.epoch) outcome = await attempt();
    }
    return outcome;
  }

  private async renewOnce(generation: number): Promise<RenewOutcome> {
    try {
      const result = await firstValueFrom(this.api.refresh());
      // Una respuesta tardía de una generación anterior (logout/login intermedio) se descarta: no reactiva la sesión.
      if (generation !== this.epoch) return 'rejected';
      this.start(result);
      return 'ok';
    } catch (e) {
      const status = e instanceof AuthError ? e.status : 0;
      return status === 401 || status === 403 ? 'rejected' : 'unavailable';
    }
  }

  private expireIfStill(): void {
    if (this.store.session()) this.expire();
  }

  private start(result: AuthResult): void {
    this.store.set({
      user: result.user,
      accessToken: result.access_token,
      accessExpiresAt: Date.parse(result.access_expires_at),
      sessionExpiresAt: Date.parse(result.session_expires_at),
    });
    this.persistHint();
    this.schedule();
  }

  private updateUser(user: User): void {
    this.store.updateUser(user);
    this.persistHint();
  }

  private persistHint(): void {
    const session = this.store.session();
    if (!session) return;
    this.persistence.write({
      userId: session.user.id,
      mustChangePassword: session.user.must_change_password,
      refreshExpiresAt: new Date(session.sessionExpiresAt).toISOString(),
    });
  }

  private end(): void {
    this.cancelTimer();
    this.store.clear();
    this.persistence.clear();
  }

  private cancelTimer(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  /** Programa la renovación silenciosa o, al final de la vida máxima, la expiración. */
  private schedule(delayOverride?: number): void {
    this.cancelTimer();
    const session = this.store.session();
    if (!session) return;
    const wakeAt =
      session.accessExpiresAt >= session.sessionExpiresAt
        ? session.sessionExpiresAt
        : Math.min(session.accessExpiresAt - REFRESH_LEAD_MS, session.sessionExpiresAt);
    const delay = delayOverride ?? Math.max(wakeAt - Date.now(), 0);
    // El temporizador corre fuera de la zona para no disparar detección de cambios; la renovación vuelve a entrar en ella.
    this.zone.runOutsideAngular(() => {
      this.timer = setTimeout(() => this.zone.run(() => this.onTimer()), delay);
    });
  }

  private onTimer(): void {
    const session = this.store.session();
    if (!session) return;
    if (Date.now() >= session.sessionExpiresAt) {
      this.expire();
      return;
    }
    if (!this.api.restoresFromCookie) {
      // Demo: el mock renueva con su «cookie» en memoria.
      this.api.refresh().subscribe({ next: (r) => this.start(r), error: () => this.expire() });
      return;
    }
    void this.renew().then((outcome) => {
      if (outcome === 'rejected') this.expireIfStill();
      else if (outcome === 'unavailable') this.schedule(RETRY_AFTER_NETWORK_MS);
    });
  }

  // ───────────── Entre pestañas (sin tokens) ─────────────

  private openChannel(): void {
    if (typeof BroadcastChannel === 'undefined') return;
    try {
      this.channel = new BroadcastChannel(CHANNEL_NAME);
    } catch {
      return;
    }
    this.channel.onmessage = (event: MessageEvent<TabMessage>) => {
      const msg = event.data;
      if (!msg || msg.from === this.tabId) return;
      this.zone.run(() => {
        if (msg.type === 'logout' && this.store.session()) {
          // Otra pestaña cerró sesión: esta también (y no se puede restaurar con una respuesta tardía).
          this.epoch++;
          this.end();
          void this.router.navigate([AUTH_PATHS.login], { queryParams: { motivo: 'cerrada-en-otra-pestana' } });
        } else if (msg.type === 'login' && !this.store.session() && this.api.restoresFromCookie) {
          // Otra pestaña inició sesión: esta, si estaba en el login, recupera la sesión con la cookie compartida.
          void this.renew().then(() => {
            if (this.store.session() && this.router.url.startsWith(AUTH_PATHS.login)) void this.router.navigateByUrl('/');
          });
        }
      });
    };
  }

  private broadcast(type: TabMessage['type']): void {
    try {
      this.channel?.postMessage({ type, from: this.tabId } satisfies TabMessage);
    } catch {
      /* canal cerrado: ignorado */
    }
  }
}
