import { HttpClient, HttpContext, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, throwError, timeout } from 'rxjs';
import { AuthApi, AuthError } from '../auth/auth.api';
import { AuthResult, ChangePasswordRequest, LoginRequest } from '../../shared/models/auth.model';
import { LoginResponse, MfaVerifyRequest } from '../../shared/models/security.model';
import { User } from '../../shared/models/user.model';
import { ApiClient } from './api-client';
import { errorBody, retryAfterSeconds } from './error-mapper';
import { COOKIE_AUTH_REQUEST, NO_SESSION_RETRY } from './http-context';

const TIMEOUT_MS = 20_000;

/**
 * Implementación REAL de `AuthApi` (contrato de la Fase 9.1). El refresh token viaja únicamente en la cookie `HttpOnly`
 * que gestiona el navegador: aquí nunca se lee, se guarda ni se envía a mano. El access token llega en el cuerpo y vive solo
 * en memoria (`SessionStore`). Login/refresh/logout llevan `X-EduTrak-Client: web` y credenciales (lo añade el interceptor
 * por el contexto `COOKIE_AUTH_REQUEST`); el `Origin` real lo pone el navegador.
 */
@Injectable()
export class HttpAuthApi implements AuthApi {
  private readonly http = inject(HttpClient);
  private readonly api = inject(ApiClient);
  readonly restoresFromCookie = true;

  private readonly cookie = () => new HttpContext().set(COOKIE_AUTH_REQUEST, true);
  private readonly bearer = () => new HttpContext().set(NO_SESSION_RETRY, false);

  login(request: LoginRequest): Observable<LoginResponse> {
    return this.http.post<LoginResponse>(this.api.url('/api/auth/login'), request, { context: this.cookie() }).pipe(this.guard());
  }

  verifyMfa(request: MfaVerifyRequest): Observable<AuthResult> {
    return this.http.post<AuthResult>(this.api.url('/api/auth/mfa/verify'), request, { context: this.cookie() }).pipe(this.guard());
  }

  refresh(): Observable<AuthResult> {
    return this.http.post<AuthResult>(this.api.url('/api/auth/refresh'), null, { context: this.cookie() }).pipe(this.guard());
  }

  logout(): Observable<void> {
    return this.http.post<void>(this.api.url('/api/auth/logout'), null, { context: this.cookie() }).pipe(this.guard());
  }

  me(): Observable<User> {
    return this.http.get<User>(this.api.url('/api/auth/me'), { context: this.bearer() }).pipe(this.guard());
  }

  changePassword(request: ChangePasswordRequest): Observable<void> {
    return this.http.patch<void>(this.api.url('/api/auth/password'), request).pipe(this.guard());
  }

  /** Con el backend real la restauración es un refresh con la cookie; no hay pista que usar. */
  restore(): Observable<AuthResult | null> {
    throw new Error('HttpAuthApi restaura la sesión con refresh(); no usa restore(hint).');
  }

  private guard<T>() {
    return (source: Observable<T>): Observable<T> =>
      source.pipe(timeout(TIMEOUT_MS), catchError((e: unknown) => throwError(() => toAuthError(e))));
  }
}

function toAuthError(e: unknown): AuthError {
  if (e instanceof HttpErrorResponse) {
    if (e.status === 0) return new AuthError(0, 'network_error', 'No se pudo conectar con el servidor.');
    const body = errorBody(e);
    return new AuthError(e.status, body?.code ?? 'error', body?.message || 'Error de autenticación.', retryAfterSeconds(e));
  }
  return new AuthError(0, 'timeout', 'El servidor tardó demasiado en responder.');
}
