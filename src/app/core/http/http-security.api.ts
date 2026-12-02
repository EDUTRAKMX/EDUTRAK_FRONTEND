import { HttpClient, HttpContext, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, throwError, timeout } from 'rxjs';
import { AuthError } from '../auth/auth.api';
import { SecurityApi } from '../security/security.api';
import {
  BackupCodes,
  MfaEnrollment,
  RecoveryMethod,
  RecoveryTicket,
  RecoveryVerified,
  SecuritySummary,
  SessionEntry,
} from '../../shared/models/security.model';
import { ApiClient } from './api-client';
import { errorBody, retryAfterSeconds } from './error-mapper';
import { COOKIE_AUTH_REQUEST, NO_SESSION_RETRY } from './http-context';

const TIMEOUT_MS = 20_000;

/**
 * Implementación REAL de `SecurityApi`.
 *  - Pasos anónimos de la recuperación (`request|verify|reset`): `COOKIE_AUTH_REQUEST` solo para enviar `X-EduTrak-Client: web`
 *    (defensa CSRF que el backend exige); el interceptor no añade Bearer ni reintenta.
 *  - Endpoints autenticados con contraseña o código en el cuerpo: `NO_SESSION_RETRY`, así un 401 por contraseña/código
 *    equivocado jamás dispara una renovación de sesión ni un reintento (los intentos erróneos cuentan en el servidor).
 */
@Injectable()
export class HttpSecurityApi implements SecurityApi {
  private readonly http = inject(HttpClient);
  private readonly api = inject(ApiClient);

  private readonly anon = () => new HttpContext().set(COOKIE_AUTH_REQUEST, true);
  private readonly noRetry = () => new HttpContext().set(NO_SESSION_RETRY, true);

  summary(): Observable<SecuritySummary> {
    return this.http.get<SecuritySummary>(this.api.url('/api/auth/security')).pipe(this.guard());
  }

  beginMfaEnrollment(password: string): Observable<MfaEnrollment> {
    return this.http.post<MfaEnrollment>(this.api.url('/api/auth/mfa/enroll'), { password }, { context: this.noRetry() }).pipe(this.guard());
  }

  confirmMfa(code: string): Observable<BackupCodes> {
    return this.http.post<BackupCodes>(this.api.url('/api/auth/mfa/confirm'), { code }, { context: this.noRetry() }).pipe(this.guard());
  }

  disableMfa(password: string, code: string): Observable<void> {
    return this.http.post<void>(this.api.url('/api/auth/mfa/disable'), { password, code }, { context: this.noRetry() }).pipe(this.guard());
  }

  regenerateBackupCodes(password: string, code: string): Observable<BackupCodes> {
    return this.http.post<BackupCodes>(this.api.url('/api/auth/mfa/backup-codes'), { password, code }, { context: this.noRetry() }).pipe(this.guard());
  }

  sessions(): Observable<readonly SessionEntry[]> {
    return this.http.get<{ data: SessionEntry[] }>(this.api.url('/api/auth/sessions')).pipe(map((r) => r.data), this.guard());
  }

  revokeSession(id: string): Observable<void> {
    return this.http.delete<void>(this.api.url(`/api/auth/sessions/${encodeURIComponent(id)}`)).pipe(this.guard());
  }

  revokeOtherSessions(): Observable<void> {
    return this.http.delete<void>(this.api.url('/api/auth/sessions')).pipe(this.guard());
  }

  startPhoneVerification(password: string, phone: string): Observable<void> {
    return this.http.put<void>(this.api.url('/api/auth/phone'), { password, phone }, { context: this.noRetry() }).pipe(this.guard());
  }

  confirmPhone(code: string): Observable<void> {
    return this.http.post<void>(this.api.url('/api/auth/phone/verify'), { code }, { context: this.noRetry() }).pipe(this.guard());
  }

  removePhone(password: string): Observable<void> {
    return this.http.post<void>(this.api.url('/api/auth/phone/remove'), { password }, { context: this.noRetry() }).pipe(this.guard());
  }

  setSecretQuestion(password: string, questionCode: string, answer: string): Observable<void> {
    return this.http
      .put<void>(this.api.url('/api/auth/secret-question'), { password, question_code: questionCode, answer }, { context: this.noRetry() })
      .pipe(this.guard());
  }

  removeSecretQuestion(password: string): Observable<void> {
    return this.http.post<void>(this.api.url('/api/auth/secret-question/remove'), { password }, { context: this.noRetry() }).pipe(this.guard());
  }

  recoveryMethods(): Observable<readonly RecoveryMethod[]> {
    return this.http.get<{ methods: RecoveryMethod[] }>(this.api.url('/api/auth/recovery/methods')).pipe(map((r) => r.methods), this.guard());
  }

  requestRecovery(identifier: string, method: RecoveryMethod): Observable<RecoveryTicket> {
    return this.http.post<RecoveryTicket>(this.api.url('/api/auth/recovery/request'), { identifier, method }, { context: this.anon() }).pipe(this.guard());
  }

  verifyRecovery(recoveryId: string, code: string): Observable<RecoveryVerified> {
    return this.http.post<RecoveryVerified>(this.api.url('/api/auth/recovery/verify'), { recovery_id: recoveryId, code }, { context: this.anon() }).pipe(this.guard());
  }

  resetPassword(resetToken: string, newPassword: string, secretAnswer?: string): Observable<void> {
    const body: Record<string, string> = { reset_token: resetToken, new_password: newPassword };
    if (secretAnswer) body['secret_answer'] = secretAnswer;
    return this.http.post<void>(this.api.url('/api/auth/recovery/reset'), body, { context: this.anon() }).pipe(this.guard());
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
    return new AuthError(e.status, body?.code ?? 'error', body?.message || 'Error.', retryAfterSeconds(e));
  }
  return new AuthError(0, 'timeout', 'El servidor tardó demasiado en responder.');
}
