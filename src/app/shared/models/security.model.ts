import { AuthResult } from './auth.model';

/** Schemas de seguridad de api/openapi.yaml (backend, migración 0014). Los nombres de campo se conservan (snake_case). */

/** Respuesta de login cuando la cuenta tiene MFA: aún NO hay sesión, tokens ni cookie. */
export interface MfaRequired {
  readonly mfa_required: true;
  readonly challenge_token: string;
  /** RFC 3339 UTC. */
  readonly challenge_expires_at: string;
}

export type LoginResponse = AuthResult | MfaRequired;

export function isMfaRequired(response: LoginResponse): response is MfaRequired {
  return (response as MfaRequired).mfa_required === true;
}

export interface MfaVerifyRequest {
  readonly challenge_token: string;
  /** Código TOTP de 6 dígitos o código de respaldo (xxxx-xxxx-xxxx-xxxx). */
  readonly code: string;
}

export interface MfaEnrollment {
  /** Secreto Base32 para captura manual; se muestra una sola vez. */
  readonly secret: string;
  /** URI `otpauth://totp/...` para dibujar el QR. */
  readonly otpauth_uri: string;
}

export interface BackupCodes {
  readonly backup_codes: readonly string[];
}

export interface SecurityQuestion {
  readonly code: string;
  readonly text: string;
}

export type RecoveryMethod = 'EMAIL' | 'SMS' | 'CALL';

export interface SecuritySummary {
  readonly mfa: {
    readonly available: boolean;
    readonly enabled: boolean;
    readonly enrollment_pending: boolean;
    readonly required_by_policy: boolean;
    readonly backup_codes_remaining: number;
  };
  readonly phone: { readonly configured: boolean; readonly hint: string; readonly pending: boolean };
  readonly secret_question: { readonly configured: boolean; readonly code: string };
  readonly recovery_methods: readonly RecoveryMethod[];
  readonly available_questions: readonly SecurityQuestion[];
}

export interface SessionDevice {
  readonly browser: string;
  readonly os: string;
  readonly kind: 'desktop' | 'mobile' | 'unknown';
}

/** Un dispositivo (inicio de sesión). `id` es estable aunque el refresh token rote. */
export interface SessionEntry {
  readonly id: string;
  readonly current: boolean;
  readonly started_at: string;
  readonly last_active_at: string;
  readonly expires_at: string;
  readonly device: SessionDevice;
  /** Red aproximada (/24 o /48), nunca la IP completa. */
  readonly ip_hint: string;
}

export interface RecoveryTicket {
  readonly recovery_id: string;
  readonly expires_at: string;
}

export interface RecoveryVerified {
  readonly reset_token: string;
  readonly expires_at: string;
  readonly secret_question: SecurityQuestion | null;
}
