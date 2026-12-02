import { Observable, of, throwError } from 'rxjs';
import { AuthError } from '../auth/auth.api';
import { BackupCodes, MfaEnrollment, RecoveryTicket, RecoveryVerified, SecuritySummary, SessionEntry, RecoveryMethod } from '../../shared/models/security.model';
import { SecurityApi } from './security.api';

const UNAVAILABLE = () => throwError(() => new AuthError(503, 'channel_unavailable', 'La seguridad avanzada no está disponible en el modo de demostración.'));

/**
 * `SecurityApi` del modo demo/mock: no hay backend que guarde secretos ni sesiones reales, así que las funciones se
 * muestran como NO disponibles en lugar de simular un autenticador que no existe.
 */
export class UnavailableSecurityApi implements SecurityApi {
  summary(): Observable<SecuritySummary> {
    return of({
      mfa: { available: false, enabled: false, enrollment_pending: false, required_by_policy: false, backup_codes_remaining: 0 },
      phone: { configured: false, hint: '', pending: false },
      secret_question: { configured: false, code: '' },
      recovery_methods: [],
      available_questions: [],
    });
  }
  beginMfaEnrollment(): Observable<MfaEnrollment> { return UNAVAILABLE(); }
  confirmMfa(): Observable<BackupCodes> { return UNAVAILABLE(); }
  disableMfa(): Observable<void> { return UNAVAILABLE(); }
  regenerateBackupCodes(): Observable<BackupCodes> { return UNAVAILABLE(); }
  sessions(): Observable<readonly SessionEntry[]> { return of([]); }
  revokeSession(): Observable<void> { return UNAVAILABLE(); }
  revokeOtherSessions(): Observable<void> { return UNAVAILABLE(); }
  startPhoneVerification(): Observable<void> { return UNAVAILABLE(); }
  confirmPhone(): Observable<void> { return UNAVAILABLE(); }
  removePhone(): Observable<void> { return UNAVAILABLE(); }
  setSecretQuestion(): Observable<void> { return UNAVAILABLE(); }
  removeSecretQuestion(): Observable<void> { return UNAVAILABLE(); }
  recoveryMethods(): Observable<readonly RecoveryMethod[]> { return of([]); }
  requestRecovery(): Observable<RecoveryTicket> { return UNAVAILABLE(); }
  verifyRecovery(): Observable<RecoveryVerified> { return UNAVAILABLE(); }
  resetPassword(): Observable<void> { return UNAVAILABLE(); }
}
