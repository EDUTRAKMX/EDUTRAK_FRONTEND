import { Person } from './academic.model';
import { AttendanceStatus } from './attendance.model';

/** Flujo real: Alumno → Tutor (`PENDING_TUTOR`) → Profesor (`PENDING_TEACHER`) → `JUSTIFIED`; rechazos terminan el flujo. */
export type JustificationStatus = 'PENDING_TUTOR' | 'PENDING_TEACHER' | 'TUTOR_REJECTED' | 'TEACHER_REJECTED' | 'JUSTIFIED';
export type Stage = 'TUTOR' | 'TEACHER';

export interface JustificationEvidence {
  readonly id: string;
  readonly original_filename: string;
  readonly mime_type: 'application/pdf' | 'image/jpeg' | 'image/png';
  readonly size_bytes: number;
  readonly created_at: string;
}

export interface JustificationReview {
  readonly id: string;
  readonly stage: Stage;
  readonly decision: 'APPROVED' | 'REJECTED';
  readonly comment: string;
  readonly reviewer: { readonly id: string; readonly name: string };
  readonly reviewed_at: string;
}

/** Schema `Justification`. */
export interface Justification {
  readonly id: string;
  readonly attendance_record_id: string;
  readonly teaching_assignment_id: string;
  readonly status: JustificationStatus;
  readonly awaiting_stage: Stage | null;
  readonly reason: string;
  readonly student: Person;
  readonly absence: {
    readonly session_date: string;
    readonly attendance_status: AttendanceStatus;
    readonly group_code: string;
    readonly subject: { readonly code: string; readonly name: string };
    readonly academic_term: string;
  };
  readonly evidence_count: number;
  readonly created_at: string;
  readonly updated_at: string;
  readonly evidence: readonly JustificationEvidence[];
  readonly reviews: readonly JustificationReview[];
}

/** Cuerpo de las decisiones (`POST …/tutor-decision` y `…/teacher-decision`). `comment` es obligatorio al rechazar. */
export interface DecisionRequest {
  readonly decision: 'APPROVED' | 'REJECTED';
  readonly comment?: string;
}

export const JUSTIFICATION_STATUS_LABEL: Readonly<Record<JustificationStatus, string>> = {
  PENDING_TUTOR: 'Pendiente de tutor',
  PENDING_TEACHER: 'Pendiente de profesor',
  TUTOR_REJECTED: 'Rechazado por tutor',
  TEACHER_REJECTED: 'Rechazado por profesor',
  JUSTIFIED: 'Justificado',
};

/** Límites del backend para la solicitud (`internal/justifications/domain`): motivo ≤ 2000, ≤ 5 archivos PDF/JPG/PNG de ≤ 10 MiB. */
export const MAX_REASON_LENGTH = 2000;
export const MAX_EVIDENCE_FILES = 5;
export const MAX_EVIDENCE_BYTES = 10 * 1024 * 1024;
export const EVIDENCE_MIME_TYPES: readonly JustificationEvidence['mime_type'][] = ['application/pdf', 'image/jpeg', 'image/png'];

/**
 * Metadatos de una evidencia seleccionada. DEMOSTRACIÓN: el contenido del archivo NUNCA se guarda (ni en memoria compartida,
 * ni en el almacenamiento del navegador); la implementación HTTP real enviará `multipart/form-data` (`attendance_record_id`
 * y `reason` ANTES de los archivos del campo `evidence`).
 */
export interface EvidenceDraft {
  readonly original_filename: string;
  readonly mime_type: JustificationEvidence['mime_type'];
  readonly size_bytes: number;
  /** Archivo real seleccionado por la persona. Solo el repositorio HTTP lo envía (multipart); el mock lo ignora. */
  readonly file?: File;
}

/** Cuerpo de `POST /api/justifications` (el alumno sale del token: `student_id` NO se envía). */
export interface CreateJustificationRequest {
  readonly attendance_record_id: string;
  readonly reason: string;
  readonly evidence?: readonly EvidenceDraft[];
}

export const JUSTIFICATION_ERROR_TEXT: Readonly<Record<string, string>> = {
  reason_required: 'Escribe el motivo de la solicitud.',
  reason_too_long: 'El motivo supera los 2000 caracteres.',
  attendance_record_not_found: 'La falta seleccionada no existe.',
  absence_not_eligible: 'Solo una falta registrada (no un retardo ni una asistencia) puede justificarse.',
  justification_exists: 'Esta falta ya tiene una solicitud abierta o aprobada.',
  subject_enrollment_inactive: 'Tu inscripción a la materia no está activa.',
  term_closed: 'El periodo está cerrado.',
  too_many_files: 'Puedes adjuntar hasta 5 archivos.',
  evidence_too_large: 'Cada archivo puede pesar hasta 10 MB.',
  unsupported_evidence_type: 'La evidencia debe ser PDF, JPG o PNG.',
  empty_evidence: 'El archivo está vacío.',
  forbidden: 'No tienes permiso para esta acción.',
  justification_finalized: 'La solicitud ya fue resuelta.',
  wrong_review_stage: 'La solicitud no espera esta etapa de revisión.',
  comment_required: 'Escribe el motivo del rechazo.',
};
