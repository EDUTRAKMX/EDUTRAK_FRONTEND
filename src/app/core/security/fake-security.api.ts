import { Observable, of, throwError } from 'rxjs';
import { AuthError } from '../auth/auth.api';
import {
  BackupCodes,
  MfaEnrollment,
  RecoveryMethod,
  RecoveryTicket,
  RecoveryVerified,
  SecuritySummary,
  SessionEntry,
} from '../../shared/models/security.model';
import { SecurityApi } from './security.api';

/** Doble de pruebas de `SecurityApi` (solo lo usan las pruebas; no se importa desde la aplicación). Registra las llamadas. */
export class FakeSecurityApi implements SecurityApi {
  calls: string[] = [];
  summaryValue: SecuritySummary = {
    mfa: { available: true, enabled: false, enrollment_pending: false, required_by_policy: false, backup_codes_remaining: 0 },
    phone: { configured: false, hint: '', pending: false },
    secret_question: { configured: false, code: '' },
    recovery_methods: ['EMAIL'],
    available_questions: [{ code: 'FIRST_BOOK', text: '¿Cuál fue el primer libro que leíste?' }],
  };
  sessionsValue: SessionEntry[] = [];
  methods: RecoveryMethod[] = ['EMAIL'];
  failNext: AuthError | null = null;
  verified: RecoveryVerified = { reset_token: 'reset-token-1', expires_at: '2030-01-01T00:00:00Z', secret_question: null };

  private run<T>(call: string, value: T): Observable<T> {
    this.calls.push(call);
    if (this.failNext) {
      const e = this.failNext;
      this.failNext = null;
      return throwError(() => e);
    }
    return of(value);
  }

  summary() { return this.run('summary', this.summaryValue); }
  beginMfaEnrollment(password: string): Observable<MfaEnrollment> {
    return this.run(`enroll:${password}`, { secret: 'JBSWY3DPEHPK3PXP', otpauth_uri: 'otpauth://totp/EDUTRAK:93000001?secret=JBSWY3DPEHPK3PXP&issuer=EDUTRAK' });
  }
  confirmMfa(code: string): Observable<BackupCodes> {
    return this.run(`confirm:${code}`, { backup_codes: Array.from({ length: 10 }, (_, i) => `aaaa-bbbb-cccc-${String(1000 + i)}`) });
  }
  disableMfa(password: string, code: string) { return this.run(`disable:${password}:${code}`, undefined as void); }
  regenerateBackupCodes(password: string, code: string): Observable<BackupCodes> {
    return this.run(`regenerate:${password}:${code}`, { backup_codes: ['new1-new1-new1-new1'] });
  }
  sessions() { return this.run('sessions', this.sessionsValue as readonly SessionEntry[]); }
  revokeSession(id: string) { return this.run(`revoke:${id}`, undefined as void); }
  revokeOtherSessions() { return this.run('revoke-others', undefined as void); }
  startPhoneVerification(password: string, phone: string) { return this.run(`phone:${password}:${phone}`, undefined as void); }
  confirmPhone(code: string) { return this.run(`phone-code:${code}`, undefined as void); }
  removePhone(password: string) { return this.run(`phone-remove:${password}`, undefined as void); }
  setSecretQuestion(password: string, q: string, a: string) { return this.run(`question:${password}:${q}:${a}`, undefined as void); }
  removeSecretQuestion(password: string) { return this.run(`question-remove:${password}`, undefined as void); }
  recoveryMethods() { return this.run('methods', this.methods as readonly RecoveryMethod[]); }
  requestRecovery(identifier: string, method: RecoveryMethod): Observable<RecoveryTicket> {
    return this.run(`request:${identifier}:${method}`, { recovery_id: 'rec-1', expires_at: '2030-01-01T00:00:00Z' });
  }
  verifyRecovery(id: string, code: string) { return this.run(`verify:${id}:${code}`, this.verified); }
  resetPassword(token: string, password: string, answer?: string) { return this.run(`reset:${token}:${password}:${answer ?? ''}`, undefined as void); }
}
