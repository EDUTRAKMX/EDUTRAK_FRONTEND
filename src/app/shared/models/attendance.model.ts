import { Person } from './academic.model';

/** `JUSTIFIED` solo lo decide el flujo de justificantes; el registro manual nunca lo acepta (422 `status_not_allowed`). */
export type AttendanceStatus = 'PRESENT' | 'LATE' | 'ABSENT' | 'JUSTIFIED';
/** Estados que un profesor puede capturar o corregir a mano. */
export type ManualAttendanceStatus = 'PRESENT' | 'LATE' | 'ABSENT';
export type AttendanceMethod = 'QR' | 'NFC' | 'MANUAL';
export type SessionStatus = 'OPEN' | 'CLOSED';

/** Schema `AttendanceSession`. */
export interface AttendanceSession {
  readonly id: string;
  readonly teaching_assignment_id: string;
  readonly schedule_id: string | null;
  /** `YYYY-MM-DD`. */
  readonly session_date: string;
  readonly status: SessionStatus;
  readonly opened_by: string;
  readonly opened_at: string;
  readonly closed_at: string | null;
  /** Minutos tras la apertura a partir de los cuales el check-in cuenta como retardo (por defecto 15). */
  readonly late_after_minutes: number;
  /** Retardos que equivalen a una falta como indicador (por defecto 3). */
  readonly lates_per_absence: number;
}

/** Schema `AttendanceRecord`. */
export interface AttendanceRecord {
  readonly id: string;
  readonly attendance_session_id: string;
  readonly subject_enrollment_id: string;
  readonly status: AttendanceStatus;
  readonly method: AttendanceMethod;
  readonly recorded_at: string;
  readonly recorded_by: string;
}

/** Schema `AttendanceCounts`. */
export interface AttendanceCountsDto {
  readonly present: number;
  readonly late: number;
  readonly absent: number;
  readonly justified: number;
}

/** Fila de `GET /api/attendance/sessions/{id}` (un alumno; `record` es null mientras no hay registro). */
export interface SessionStudentRow {
  readonly subject_enrollment_id: string;
  readonly student: Person;
  readonly record: AttendanceRecord | null;
}

/** Respuesta de `GET /api/attendance/sessions/{id}` (forma tomada del handler del backend). */
export interface SessionDetail {
  readonly session: AttendanceSession;
  readonly counts: AttendanceCountsDto;
  readonly pending: number;
  readonly students: readonly SessionStudentRow[];
}

/** Respuesta de `POST /api/attendance/sessions/{id}/qr/rotate`. */
export interface QrToken {
  readonly attendance_session_id: string;
  readonly token: string;
  readonly expires_at: string;
}

export interface OpenSessionRequest {
  readonly teaching_assignment_id: string;
  readonly schedule_id?: string;
  readonly late_after_minutes?: number;
  readonly lates_per_absence?: number;
}

export interface CloseSessionResult {
  readonly session: AttendanceSession;
  readonly absences_created: number;
}

/** Indicadores por alumno de `GET /api/attendance/teaching-assignments/{id}`. */
export interface StudentAttendanceIndicators extends AttendanceCountsDto {
  readonly attendance_pct: number | null;
  readonly absences_from_lates: number;
  readonly effective_absences: number;
}

export interface AssignmentAttendanceSummary {
  readonly teaching_assignment_id: string;
  readonly total_sessions: number;
  readonly sessions: readonly (AttendanceSession & { readonly counts: AttendanceCountsDto })[];
  readonly students: readonly {
    readonly subject_enrollment_id: string;
    readonly student: Person;
    readonly status: string;
    readonly attendance: StudentAttendanceIndicators;
  }[];
}

/** Contenido del QR que recomienda `FRONTEND_INTEGRATION.md`: `{"s": session_id, "t": token}`. */
export function qrPayload(token: QrToken): string {
  return JSON.stringify({ s: token.attendance_session_id, t: token.token });
}

/** Registro de `GET /api/attendance/students/{id}` (historial propio del alumno). */
export interface StudentAttendanceRecord {
  readonly id: string;
  readonly attendance_session_id: string;
  /** `YYYY-MM-DD`. */
  readonly session_date: string;
  readonly status: AttendanceStatus;
  readonly method: AttendanceMethod;
  readonly recorded_at: string;
}

/** Una materia (inscripción) del historial de asistencia de un alumno. */
export interface StudentAttendanceItem {
  readonly subject_enrollment_id: string;
  readonly teaching_assignment_id: string;
  readonly attempt_number: number;
  readonly academic_term: { readonly id: string; readonly name: string };
  readonly group_code: string;
  readonly subject: { readonly id: string; readonly code: string; readonly name: string };
  readonly attendance: StudentAttendanceIndicators;
  /** Más recientes primero. Solo existen los registros: el backend no lista las sesiones sin registro de un alumno. */
  readonly records: readonly StudentAttendanceRecord[];
}

export interface StudentAttendanceHistory {
  readonly student_id: string;
  readonly data: readonly StudentAttendanceItem[];
}

/** Textos para los errores del check-in (`POST /api/attendance/sessions/{id}/check-in`). */
export const CHECK_IN_ERROR_TEXT: Readonly<Record<string, string>> = {
  qr_token_required: 'Falta el contenido del código QR.',
  invalid_qr_payload: 'El contenido no es un código QR de EDUTRAK válido.',
  invalid_qr_token: 'El código QR no es válido o ya fue reemplazado. Escanea el que muestra el profesor ahora.',
  qr_expired: 'El código QR venció. Escanea el que muestra el profesor ahora.',
  attendance_session_not_found: 'La sesión de asistencia no existe.',
  session_closed: 'La sesión de asistencia ya está cerrada.',
  attendance_already_registered: 'Ya registraste tu asistencia en esta sesión.',
  not_enrolled: 'No estás inscrito en esta materia.',
  subject_enrollment_inactive: 'Tu inscripción a la materia no está activa.',
  term_closed: 'El periodo está cerrado.',
  network_not_allowed: 'Solo puedes registrar asistencia desde la red institucional.',
  forbidden: 'No tienes permiso para registrar asistencia.',
};
