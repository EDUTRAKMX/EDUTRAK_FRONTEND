import { HttpClient, provideHttpClient, withInterceptors, HttpErrorResponse } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, Subject, of, throwError } from 'rxjs';
import { describe, expect, it, beforeEach } from 'vitest';
import { AuthResult } from '../../shared/models/auth.model';
import { User } from '../../shared/models/user.model';
import { AUTH_API, AuthApi, AuthError } from '../auth/auth.api';
import { AuthService } from '../auth/auth.service';
import { SessionStore } from '../auth/session.store';
import { APP_ENV } from '../config/app-config';
import { ApiError } from '../data/api-error';
import { ApiClient } from './api-client';
import { apiInterceptor } from './api.interceptor';
import { toApiError } from './error-mapper';
import { COOKIE_AUTH_REQUEST } from './http-context';
import { HttpContext } from '@angular/common/http';

const user = { id: 'u1', institutional_number: '93000001', email: 'x@y', first_name: 'A', last_name: 'B', roles: ['STUDENT'] as const, must_change_password: false };
const result = (token: string, session = Date.now() + 3_600_000): AuthResult => ({
  token_type: 'Bearer', access_token: token, access_expires_at: new Date(Date.now() + 900_000).toISOString(), session_expires_at: new Date(session).toISOString(), user: { ...user, roles: [...user.roles] },
});

class FakeAuthApi implements AuthApi {
  readonly restoresFromCookie = true;
  refreshes: Subject<AuthResult>[] = [];
  logoutResult: Observable<void> = of(undefined);
  login() { return of(result('login-token')); }
  verifyMfa() { return of(result('mfa-token')); }
  refresh(): Observable<AuthResult> { const s = new Subject<AuthResult>(); this.refreshes.push(s); return s; }
  logout() { return this.logoutResult; }
  me(): Observable<User> { return of(user as unknown as User); }
  changePassword() { return of(undefined); }
  restore() { return of(null); }
}

function setup(api: FakeAuthApi = new FakeAuthApi()) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: '**', children: [] }]),
      provideHttpClient(withInterceptors([apiInterceptor])),
      provideHttpClientTesting(),
      { provide: APP_ENV, useValue: { production: false, demoMode: false, dataSource: 'http', mockAuth: false, apiBaseUrl: '' } },
      { provide: AUTH_API, useValue: api },
    ],
  });
  return { api, http: TestBed.inject(HttpClient), ctrl: TestBed.inject(HttpTestingController), auth: TestBed.inject(AuthService), store: TestBed.inject(SessionStore) };
}

describe('toApiError', () => {
  it('conserva el código del backend y no expone el cuerpo crudo', () => {
    const e = toApiError(new HttpErrorResponse({ status: 409, error: { error: { code: 'term_closed', message: 'SELECT * FROM secret' } } }));
    expect(e).toBeInstanceOf(ApiError);
    expect(e.status).toBe(409);
    expect(e.code).toBe('term_closed');
    expect(e.message).not.toContain('SELECT');
  });
  it('mapea fallo de red, 5xx y errores sin cuerpo con mensajes genéricos', () => {
    expect(toApiError(new HttpErrorResponse({ status: 0 })).code).toBe('network_error');
    const s = toApiError(new HttpErrorResponse({ status: 500, error: 'stack trace…' }));
    expect(s.code).toBe('server_error');
    expect(s.message).not.toContain('stack');
  });
});

describe('apiInterceptor', () => {
  beforeEach(() => TestBed.resetTestingModule());

  it('añade Bearer solo a la API y nunca a destinos externos', () => {
    const { http, ctrl, auth, store } = setup();
    auth.login({ institutional_number: '93000001', password: 'x' }).subscribe();
    expect(store.session()?.accessToken).toBe('login-token');
    http.get('/api/users').subscribe();
    expect(ctrl.expectOne('/api/users').request.headers.get('Authorization')).toBe('Bearer login-token');
    http.get('https://externo.example.com/api/x').subscribe();
    expect(ctrl.expectOne('https://externo.example.com/api/x').request.headers.has('Authorization')).toBe(false);
  });

  it('las rutas con cookie llevan X-EduTrak-Client y credenciales, y nunca Bearer', () => {
    const { http, ctrl, auth } = setup();
    auth.login({ institutional_number: '1', password: 'x' }).subscribe();
    http.post('/api/auth/refresh', null, { context: new HttpContext().set(COOKIE_AUTH_REQUEST, true) }).subscribe();
    const req = ctrl.expectOne('/api/auth/refresh').request;
    expect(req.headers.get('X-EduTrak-Client')).toBe('web');
    expect(req.withCredentials).toBe(true);
    expect(req.headers.has('Authorization')).toBe(false);
  });

  it('ante un 401 renueva UNA vez y reintenta con el token nuevo', async () => {
    const { http, ctrl, auth, api } = setup();
    auth.login({ institutional_number: '1', password: 'x' }).subscribe();
    let body: unknown;
    http.get('/api/justifications').subscribe((b) => (body = b));
    ctrl.expectOne('/api/justifications').flush({}, { status: 401, statusText: 'Unauthorized' });
    await Promise.resolve();
    expect(api.refreshes.length).toBe(1);
    api.refreshes[0].next(result('renovado'));
    await new Promise((r) => setTimeout(r, 0));
    const retry = ctrl.expectOne('/api/justifications');
    expect(retry.request.headers.get('Authorization')).toBe('Bearer renovado');
    retry.flush({ data: [] });
    expect(body).toEqual({ data: [] });
  });

  it('no entra en bucle: un segundo 401 tras renovar se propaga', async () => {
    const { http, ctrl, auth, api } = setup();
    auth.login({ institutional_number: '1', password: 'x' }).subscribe();
    let error: unknown;
    http.get('/api/grades/1').subscribe({ error: (e) => (error = e) });
    ctrl.expectOne('/api/grades/1').flush({}, { status: 401, statusText: 'Unauthorized' });
    await Promise.resolve();
    api.refreshes[0].next(result('otro'));
    await new Promise((r) => setTimeout(r, 0));
    ctrl.expectOne('/api/grades/1').flush({}, { status: 401, statusText: 'Unauthorized' });
    await new Promise((r) => setTimeout(r, 0));
    expect(api.refreshes.length).toBe(1);
    expect((error as HttpErrorResponse).status).toBe(401);
  });

  it('una ESCRITURA con 401 del middleware (WWW-Authenticate: Bearer) se reintenta una vez con el token nuevo', async () => {
    const { http, ctrl, auth, api } = setup();
    auth.login({ institutional_number: '1', password: 'x' }).subscribe();
    let body: unknown;
    http.post('/api/grades', { score: 90 }).subscribe((b) => (body = b));
    ctrl.expectOne('/api/grades').flush({}, { status: 401, statusText: 'Unauthorized', headers: { 'WWW-Authenticate': 'Bearer' } });
    await Promise.resolve();
    api.refreshes[0].next(result('nuevo'));
    await new Promise((r) => setTimeout(r, 0));
    const retry = ctrl.expectOne('/api/grades');
    expect(retry.request.headers.get('Authorization')).toBe('Bearer nuevo');
    retry.flush({ id: 'g1' });
    expect(body).toEqual({ id: 'g1' });
  });

  it('una ESCRITURA con 401 SIN WWW-Authenticate no se reintenta (no se puede garantizar que no tuvo efectos)', async () => {
    const { http, ctrl, auth, api } = setup();
    auth.login({ institutional_number: '1', password: 'x' }).subscribe();
    let error: unknown;
    http.patch('/api/grades/1', { score: 80 }).subscribe({ error: (e) => (error = e) });
    ctrl.expectOne('/api/grades/1').flush({}, { status: 401, statusText: 'Unauthorized' });
    await new Promise((r) => setTimeout(r, 0));
    expect(api.refreshes.length).toBe(0);
    ctrl.expectNone('/api/grades/1');
    expect((error as HttpErrorResponse).status).toBe(401);
  });

  it('un 403 no dispara renovación ni reintento', async () => {
    const { http, ctrl, auth, api } = setup();
    auth.login({ institutional_number: '1', password: 'x' }).subscribe();
    http.get('/api/users').subscribe({ error: () => undefined });
    ctrl.expectOne('/api/users').flush({}, { status: 403, statusText: 'Forbidden' });
    await new Promise((r) => setTimeout(r, 0));
    expect(api.refreshes.length).toBe(0);
  });

  it('un fallo de red NO se reintenta (una escritura pudo ejecutarse)', () => {
    const { http, ctrl, auth, api } = setup();
    auth.login({ institutional_number: '1', password: 'x' }).subscribe();
    let error: unknown;
    http.post('/api/grades', { score: 90 }).subscribe({ error: (e) => (error = e) });
    ctrl.expectOne('/api/grades').error(new ProgressEvent('error'), { status: 0 });
    expect(api.refreshes.length).toBe(0);
    expect(error).toBeTruthy();
  });

  it('varias peticiones con 401 simultáneas comparten un único refresh', async () => {
    const { http, ctrl, auth, api } = setup();
    auth.login({ institutional_number: '1', password: 'x' }).subscribe();
    for (const p of ['/api/a', '/api/b', '/api/c']) http.get(p).subscribe();
    for (const p of ['/api/a', '/api/b', '/api/c']) ctrl.expectOne(p).flush({}, { status: 401, statusText: 'Unauthorized' });
    await Promise.resolve();
    expect(api.refreshes.length).toBe(1);
  });
});

describe('AuthService: sesión y respuestas tardías', () => {
  beforeEach(() => TestBed.resetTestingModule());

  it('una respuesta tardía de un login anterior no sobrescribe la sesión de otra cuenta', async () => {
    const { auth, store, api } = setup();
    auth.login({ institutional_number: '1', password: 'x' }).subscribe();
    const pending = auth.renew(); // refresh de la cuenta A en vuelo
    await new Promise((r) => setTimeout(r, 0));
    auth.signOut();
    auth.login({ institutional_number: '2', password: 'y' }).subscribe(); // otra cuenta inicia sesión (nueva generación)
    expect(store.session()?.accessToken).toBe('login-token');
    api.refreshes[0].next(result('de-la-cuenta-anterior'));
    await pending;
    expect(store.session()?.accessToken).toBe('login-token');
  });

  it('el aviso entre pestañas no lleva tokens (el canal solo anuncia login/logout)', () => {
    const src = AuthService.toString();
    expect(src).not.toMatch(/postMessage\([^)]*(access|token)/i);
  });

  it('una respuesta de refresh que llega DESPUÉS del logout no reactiva la sesión', async () => {
    const { auth, store, api } = setup();
    auth.login({ institutional_number: '1', password: 'x' }).subscribe();
    const pending = auth.renew();
    await new Promise((r) => setTimeout(r, 0));
    auth.signOut();
    expect(store.session()).toBeNull();
    api.refreshes[0].next(result('tardio'));
    await pending;
    expect(store.session()).toBeNull();
  });

  it('el logout limpia primero el estado local y, si el servidor no responde, lo informa sin restaurar la sesión', async () => {
    const api = new FakeAuthApi();
    api.logoutResult = throwError(() => new AuthError(0, 'network_error', 'sin red'));
    const { auth, store } = setup(api);
    auth.login({ institutional_number: '1', password: 'x' }).subscribe();
    auth.signOut();
    expect(store.session()).toBeNull();
    await new Promise((r) => setTimeout(r, 0));
    expect(store.session()).toBeNull();
    expect(auth.signingOut()).toBe(false);
  });

  it('un 401 definitivo del refresh termina la sesión; un fallo de red no', async () => {
    const { auth, store, api } = setup();
    auth.login({ institutional_number: '1', password: 'x' }).subscribe();
    const net = auth.renew();
    await new Promise((r) => setTimeout(r, 0));
    api.refreshes[0].error(new AuthError(0, 'network_error', 'x'));
    expect(await net).toBe('unavailable');
    expect(store.session()).not.toBeNull();
    const rejected = auth.renew();
    await new Promise((r) => setTimeout(r, 0));
    api.refreshes[1].error(new AuthError(401, 'unauthenticated', 'x'));
    // Sin Web Locks (como en este entorno de pruebas) un 401 se reintenta UNA vez tras una espera aleatoria corta.
    await new Promise((r) => setTimeout(r, 700));
    api.refreshes[2]?.error(new AuthError(401, 'unauthenticated', 'x'));
    expect(await rejected).toBe('rejected');
  });

  it('un solo refresh en vuelo por pestaña', () => {
    const { auth, api } = setup();
    auth.login({ institutional_number: '1', password: 'x' }).subscribe();
    void auth.renew();
    void auth.renew();
    void auth.renew();
    expect(api.refreshes.length).toBe(1);
  });

  it('ApiClient solo reconoce como API las URL /api/ del origen configurado', () => {
    const { } = setup();
    const client = TestBed.inject(ApiClient);
    expect(client.isApiUrl('/api/users')).toBe(true);
    expect(client.isApiUrl('https://evil.example.com/api/users')).toBe(false);
    expect(client.isApiUrl('/otra-ruta')).toBe(false);
  });
});
