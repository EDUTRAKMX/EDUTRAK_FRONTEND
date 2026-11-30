import { Person } from './academic.model';
import { GradeCategory } from './analytics.model';

/**
 * Tutoría (`/api/tutoring`). Los seguimientos son un historial APPEND-ONLY: no se editan ni se borran; una nueva intervención
 * es un nuevo registro. El autor sale del token (nunca de la petición) y se conserva aunque el grupo cambie de tutor.
 */
export interface FollowUp {
  readonly id: string;
  readonly student: Person;
  readonly group: { readonly id: string; readonly code: string };
  readonly academic_term: { readonly id: string; readonly name: string };
  readonly author: { readonly id: string; readonly name: string };
  /** `YYYY-MM-DD`: entre el inicio del periodo y hoy (nunca futura). */
  readonly followup_date: string;
  readonly note: string;
  readonly created_at: string;
  /**
   * EXTENSIÓN DEMOSTRATIVA, SIN CONTRATO: Figma pide «Próxima revisión», pero el backend solo guarda `followup_date` (pasada)
   * y `note`. Solo el mock la conserva; una implementación HTTP la devolverá siempre `null`.
   */
  readonly next_review_date: string | null;
}

/** Cuerpo de `POST /api/tutoring/follow-ups`. `tutor_id` NO se envía (lo pone el servidor). */
export interface CreateFollowUpRequest {
  readonly student_id: string;
  readonly group_id: string;
  /** Por defecto hoy en la zona horaria institucional. */
  readonly followup_date?: string;
  readonly note: string;
  /** Solo mock (ver `FollowUp.next_review_date`). */
  readonly next_review_date?: string | null;
}

/** Una línea de `GET /api/tutoring/students` (una inscripción de un alumno en un grupo). */
export interface TutoringStudent {
  readonly student: Person;
  readonly group: { readonly id: string; readonly code: string; readonly level: number };
  readonly career: { readonly id: string; readonly code: string; readonly name: string };
  readonly academic_term: { readonly id: string; readonly name: string; readonly status: string };
  readonly enrollment_status: 'ACTIVE' | 'WITHDRAWN';
  readonly followups_count: number;
  readonly last_followup_date: string | null;
}

export interface TutoringUnitGrade {
  readonly subject_unit_id: string;
  readonly unit_number: number;
  readonly unit_name: string;
  /** `null` = aún no capturada (NUNCA 0). */
  readonly grade: { readonly score: number; readonly category: GradeCategory } | null;
}

export interface TutoringSubject {
  readonly subject_enrollment_id: string;
  readonly teaching_assignment_id: string;
  readonly subject: { readonly code: string; readonly name: string };
  readonly teacher: { readonly name: string };
  readonly attempt_number: number;
  readonly status: 'ACTIVE' | 'WITHDRAWN';
  readonly grades: { readonly units_total: number; readonly units_graded: number; readonly units: readonly TutoringUnitGrade[] };
  readonly attendance: {
    readonly present: number;
    readonly late: number;
    readonly absent: number;
    readonly justified: number;
    readonly total: number;
    readonly lates_per_absence: number | null;
    readonly absences_from_lates: number;
    readonly effective_absences: number;
  };
  readonly justifications: { readonly pending: number; readonly approved: number; readonly rejected: number };
}

/** `GET /api/tutoring/students/{id}`: resumen académico leído de Academic, Grades, Attendance y Justifications (sin promedios ni predicciones). */
export interface StudentOverview {
  readonly enrollment: TutoringStudent;
  readonly subjects: readonly TutoringSubject[];
}

/** Secciones de la nota (Figma pide tres campos; el backend guarda UN texto libre `note`, de 1 a 4000 caracteres). */
export interface NoteSections {
  readonly observation: string;
  readonly action: string;
  readonly agreement: string;
}

const PREFIX = { observation: 'Observación: ', action: 'Acción realizada: ', agreement: 'Acuerdo: ' } as const;
export const MAX_NOTE_LENGTH = 4000;

/** Compone el texto único `note` a partir de las tres secciones del formulario. */
export function composeNote(s: NoteSections): string {
  return [PREFIX.observation + s.observation.trim(), PREFIX.action + s.action.trim(), PREFIX.agreement + s.agreement.trim()].join('\n');
}

/** Separa una nota compuesta; las notas antiguas (texto libre) se devuelven completas como observación. */
export function parseNote(note: string): NoteSections {
  const lines = note.split('\n');
  const get = (prefix: string) => lines.find((l) => l.startsWith(prefix))?.slice(prefix.length).trim() ?? '';
  const parsed = { observation: get(PREFIX.observation), action: get(PREFIX.action), agreement: get(PREFIX.agreement) };
  return parsed.observation || parsed.action || parsed.agreement ? parsed : { observation: note.trim(), action: '', agreement: '' };
}

/** Códigos de error del módulo Tutoring. */
export const TUTORING_ERROR_TEXT: Readonly<Record<string, string>> = {
  forbidden: 'Solo el tutor actual del grupo puede registrar seguimientos.',
  student_not_found: 'No se encontró al alumno.',
  enrollment_not_found: 'El alumno no tiene inscripción en ese grupo.',
  student_not_enrolled: 'El alumno no está inscrito en ese grupo.',
  note_required: 'Escribe la observación.',
  note_too_long: 'La nota supera los 4000 caracteres.',
  invalid_followup_date: 'La fecha no es válida.',
  followup_date_in_future: 'La fecha del seguimiento no puede ser futura.',
  followup_date_before_term: 'La fecha no puede ser anterior al inicio del periodo.',
  term_closed: 'El periodo está cerrado: ya no admite seguimientos.',
  enrollment_inactive: 'La inscripción del alumno no está activa.',
};
