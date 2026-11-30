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
