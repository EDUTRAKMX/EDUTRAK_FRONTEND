import { InjectionToken } from '@angular/core';
import { Observable } from 'rxjs';
import {
  BackupCodes,
  MfaEnrollment,
  RecoveryMethod,
  RecoveryTicket,
  RecoveryVerified,
  SecuritySummary,
  SessionEntry,
} from '../../shared/models/security.model';

/**
 * Puerto de seguridad de la cuenta: MFA, sesiones, datos de recuperación y recuperación de contraseña.
 * Los errores son `AuthError` (estado HTTP + código del backend). Las contraseñas y códigos viajan solo en el cuerpo de la
 * petición; nunca se guardan, registran ni se ponen en una URL.
 */
export interface SecurityApi {
  /** GET /api/auth/security */
  summary(): Observable<SecuritySummary>;
  /** POST /api/auth/mfa/enroll (contraseña). 409 si ya hay un autenticador activo; 503 `channel_unavailable` sin clave de cifrado. */
  beginMfaEnrollment(password: string): Observable<MfaEnrollment>;
  /** POST /api/auth/mfa/confirm. Activa el MFA, devuelve los códigos de respaldo y cierra las demás sesiones. */
  confirmMfa(code: string): Observable<BackupCodes>;
  /** POST /api/auth/mfa/disable (contraseña + código TOTP o de respaldo). */
  disableMfa(password: string, code: string): Observable<void>;
  /** POST /api/auth/mfa/backup-codes (contraseña + código): invalida los anteriores. */
  regenerateBackupCodes(password: string, code: string): Observable<BackupCodes>;

  /** GET /api/auth/sessions */
  sessions(): Observable<readonly SessionEntry[]>;
  /** DELETE /api/auth/sessions/{id} */
  revokeSession(id: string): Observable<void>;
  /** DELETE /api/auth/sessions: cierra todas menos la actual. */
  revokeOtherSessions(): Observable<void>;

  /** PUT /api/auth/phone (contraseña + teléfono E.164): envía un código por SMS al número nuevo. */
  startPhoneVerification(password: string, phone: string): Observable<void>;
  /** POST /api/auth/phone/verify */
  confirmPhone(code: string): Observable<void>;
  /** POST /api/auth/phone/remove (contraseña) */
  removePhone(password: string): Observable<void>;
  /** PUT /api/auth/secret-question */
  setSecretQuestion(password: string, questionCode: string, answer: string): Observable<void>;
  /** POST /api/auth/secret-question/remove (contraseña) */
  removeSecretQuestion(password: string): Observable<void>;

  /** GET /api/auth/recovery/methods (público): solo los canales que este despliegue puede entregar. */
  recoveryMethods(): Observable<readonly RecoveryMethod[]>;
  /** POST /api/auth/recovery/request: respuesta genérica (no revela si la cuenta existe). */
  requestRecovery(identifier: string, method: RecoveryMethod): Observable<RecoveryTicket>;
  /** POST /api/auth/recovery/verify */
  verifyRecovery(recoveryId: string, code: string): Observable<RecoveryVerified>;
  /** POST /api/auth/recovery/reset */
  resetPassword(resetToken: string, newPassword: string, secretAnswer?: string): Observable<void>;
}

export const SECURITY_API = new InjectionToken<SecurityApi>('SECURITY_API');
