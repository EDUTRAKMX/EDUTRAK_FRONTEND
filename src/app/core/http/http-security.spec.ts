import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Observable, of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthResult } from '../../shared/models/auth.model';
import { AUTH_API, AuthApi, AuthError } from '../auth/auth.api';
import { SessionStore } from '../auth/session.store';
import { APP_ENV } from '../config/app-config';
import { apiInterceptor } from './api.interceptor';
import { HttpAuthApi } from './http-auth.api';
import { HttpSecurityApi } from './http-security.api';

const result: AuthResult = {
  token_type: 'Bearer', access_token: 'tok', access_expires_at: new Date(Date.now() + 900_000).toISOString(),
  session_expires_at: new Date(Date.now() + 3_600_000).toISOString(),
  user: { id: 'u', institutional_number: '93000001', email: 'a@b', first_name: 'A', last_name: 'B', roles: ['STUDENT'], must_change_password: false },
};

function setup() {
  const refresh = vi.fn(() => of(result) as Observable<AuthResult>);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: '**', children: [] }]),
      provideHttpClient(withInterceptors([apiInterceptor])),
      provideHttpClientTesting(),
      { provide: APP_ENV, useValue: { production: false, demoMode: false, dataSource: 'http', mockAuth: false, apiBaseUrl: '' } },
      { provide: AUTH_API, useValue: { refresh, restoresFromCookie: true } as unknown as AuthApi },
      HttpSecurityApi,
      HttpAuthApi,
    ],
  });
  const store = TestBed.inject(SessionStore);
  store.set({ user: result.user, accessToken: 'tok', accessExpiresAt: Date.now() + 900_000, sessionExpiresAt: Date.now() + 3_600_000 });
  return { api: TestBed.inject(HttpSecurityApi), auth: TestBed.inject(HttpAuthApi), ctrl: TestBed.inject(HttpTestingController), http: TestBed.inject(HttpClient), refresh, router: TestBed.inject(Router) };
}

describe('HttpSecurityApi / MFA y recuperación', () => {
  beforeEach(() => TestBed.resetTestingModule());

  it('verifyMfa envía X-EduTrak-Client y credenciales, sin Bearer', () => {
    const { auth, ctrl } = setup();
    auth.verifyMfa({ challenge_token: 'c', code: '123456' }).subscribe();
    const req = ctrl.expectOne('/api/auth/mfa/verify');
    expect(req.request.method).toBe('POST');
    expect(req.request.headers.get('X-EduTrak-Client')).toBe('web');
    expect(req.request.headers.has('Authorization')).toBe(false);
    expect(req.request.withCredentials).toBe(true);
    expect(req.request.body).toEqual({ challenge_token: 'c', code: '123456' });
    req.flush(result);
  });

  it('login devuelve el desafío MFA tal cual (sin sesión)', () => {
    const { auth, ctrl } = setup();
    let got: unknown;
    auth.login({ institutional_number: '93000001', password: 'x' }).subscribe((r) => (got = r));
    ctrl.expectOne('/api/auth/login').flush({ mfa_required: true, challenge_token: 'ch', challenge_expires_at: '2030-01-01T00:00:00Z' });
    expect(got).toEqual({ mfa_required: true, challenge_token: 'ch', challenge_expires_at: '2030-01-01T00:00:00Z' });
  });

  it('los pasos anónimos de recuperación llevan la cabecera CSRF y ningún Bearer', () => {
    const { api, ctrl } = setup();
    api.requestRecovery('93000001', 'EMAIL').subscribe();
    api.verifyRecovery('rid', '12345678').subscribe();
    api.resetPassword('rt', 'una-contrasena-larga', 'respuesta').subscribe();
    for (const [path, body] of [
      ['/api/auth/recovery/request', { identifier: '93000001', method: 'EMAIL' }],
      ['/api/auth/recovery/verify', { recovery_id: 'rid', code: '12345678' }],
      ['/api/auth/recovery/reset', { reset_token: 'rt', new_password: 'una-contrasena-larga', secret_answer: 'respuesta' }],
    ] as const) {
      const req = ctrl.expectOne(path);
      expect(req.request.headers.get('X-EduTrak-Client')).toBe('web');
      expect(req.request.headers.has('Authorization')).toBe(false);
      expect(req.request.body).toEqual(body);
      req.flush({});
    }
  });

  it('el reset omite secret_answer cuando no hay pregunta', () => {
    const { api, ctrl } = setup();
    api.resetPassword('rt', 'una-contrasena-larga').subscribe();
    expect(ctrl.expectOne('/api/auth/recovery/reset').request.body).toEqual({ reset_token: 'rt', new_password: 'una-contrasena-larga' });
  });

  it('los endpoints autenticados llevan Bearer y las contraseñas solo van en el cuerpo, nunca en la URL', () => {
    const { api, ctrl } = setup();
    api.beginMfaEnrollment('mi-contrasena-secreta').subscribe();
    const req = ctrl.expectOne('/api/auth/mfa/enroll');
    expect(req.request.headers.get('Authorization')).toBe('Bearer tok');
    expect(req.request.urlWithParams).not.toContain('secreta');
    expect(req.request.body).toEqual({ password: 'mi-contrasena-secreta' });
    req.flush({ secret: 'S', otpauth_uri: 'otpauth://totp/x' });
  });

  it('un 401 por código MFA incorrecto NO renueva la sesión ni reintenta la escritura', () => {
    const { api, ctrl, refresh } = setup();
    let error: unknown;
    api.disableMfa('pw', '000000').subscribe({ error: (e) => (error = e) });
    ctrl.expectOne('/api/auth/mfa/disable').flush({ error: { code: 'invalid_mfa_code', message: 'x' } }, { status: 401, statusText: 'Unauthorized', headers: { 'WWW-Authenticate': 'Bearer' } });
    ctrl.verify();
    expect(refresh).not.toHaveBeenCalled();
    expect(error).toBeInstanceOf(AuthError);
    expect((error as AuthError).code).toBe('invalid_mfa_code');
  });

  it('conserva Retry-After del 429', () => {
    const { api, ctrl } = setup();
    let error: AuthError | undefined;
    api.confirmMfa('123456').subscribe({ error: (e) => (error = e) });
    ctrl.expectOne('/api/auth/mfa/confirm').flush({ error: { code: 'too_many_attempts', message: 'x' } }, { status: 429, statusText: 'Too Many', headers: { 'Retry-After': '42' } });
    expect(error?.status).toBe(429);
    expect(error?.retryAfter).toBe(42);
  });

  it('la lista de sesiones se desenvuelve de {data}', () => {
    const { api, ctrl } = setup();
    let got: unknown;
    api.sessions().subscribe((s) => (got = s));
    ctrl.expectOne('/api/auth/sessions').flush({ data: [{ id: 'a' }] });
    expect(got).toEqual([{ id: 'a' }]);
  });

  it('cerrar una sesión usa DELETE con el id codificado', () => {
    const { api, ctrl } = setup();
    api.revokeSession('a/b').subscribe();
    const req = ctrl.expectOne('/api/auth/sessions/a%2Fb');
    expect(req.request.method).toBe('DELETE');
    req.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('un 403 mfa_setup_required lleva a /seguridad una sola vez', () => {
    const { http, ctrl, router } = setup();
    const nav = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    http.get('/api/users').subscribe({ error: () => undefined });
    ctrl.expectOne('/api/users').flush({ error: { code: 'mfa_setup_required', message: 'x' } }, { status: 403, statusText: 'Forbidden' });
    expect(nav).toHaveBeenCalledWith(['/seguridad'], { queryParams: { motivo: 'mfa-obligatorio' } });
  });
});
