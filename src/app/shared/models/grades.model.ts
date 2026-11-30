import { Person } from './academic.model';
import { GradeCategory } from './analytics.model';

/** Schema `SubjectUnit`. */
export interface SubjectUnit {
  readonly id: string;
  readonly subject_id: string;
  readonly unit_number: number;
  readonly name: string;
}

/** Schema `Grade`. `score` con máximo dos decimales; `category` la deriva el backend (el cliente no recategoriza). */
export interface Grade {
  readonly id: string;
  readonly subject_enrollment_id: string;
  readonly subject_unit_id: string;
  readonly score: number;
  readonly category: GradeCategory;
  readonly recorded_by: string;
  readonly recorded_at: string;
  readonly updated_at: string;
}

/** Cuerpo de `POST /api/grades`. `recorded_by` NO se envía (lo pone el servidor). */
export interface CaptureGradeRequest {
  readonly subject_enrollment_id: string;
  readonly subject_unit_id: string;
  readonly score: number;
}

/** Celda de la tabla de un grupo/materia: `grade` es null si aún no se captura (nunca 0.00). */
export interface UnitGradeCell {
  readonly subject_unit_id: string;
  readonly unit_number: number;
  readonly unit_name: string;
  readonly grade: { readonly id: string; readonly score: number; readonly category: GradeCategory; readonly updated_at: string } | null;
}

export interface GradeTableRow {
  readonly subject_enrollment_id: string;
  readonly student: Person;
  readonly attempt_number: number;
  readonly status: string;
  readonly units: readonly UnitGradeCell[];
}

/** Respuesta de `GET /api/teaching-assignments/{id}/grades` (forma tomada del handler del backend). */
export interface AssignmentGradeTable {
  readonly teaching_assignment_id: string;
  readonly group_id: string;
  readonly group_code: string;
  readonly subject: { readonly id: string; readonly code: string; readonly name: string };
  readonly units: readonly { readonly id: string; readonly unit_number: number; readonly name: string }[];
  readonly students: readonly GradeTableRow[];
}

/**
 * Valida una calificación como el backend: número entre 0 y 100 con a lo sumo dos decimales
 * (`invalid_score`, `invalid_score_precision`, `score_out_of_range`). Nunca redondea.
 */
export function parseScore(raw: string): { score: number } | { error: 'invalid_score' | 'invalid_score_precision' | 'score_out_of_range' } {
  const text = raw.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(text)) return { error: 'invalid_score' };
  const decimals = text.split('.')[1]?.length ?? 0;
  if (decimals > 2) return { error: 'invalid_score_precision' };
  const score = Number(text);
  if (score < 0 || score > 100) return { error: 'score_out_of_range' };
  return { score };
}

/** Categoría del backend (referencia para la interfaz; el valor definitivo lo devuelve la API): NA < 80, SA, DE, AU = 100. */
export function categoryOfScore(score: number): GradeCategory {
  if (score < 80) return 'NA';
  if (score < 90) return 'SA';
  if (score < 100) return 'DE';
  return 'AU';
}

/** Una materia de `GET /api/students/{id}/grades` (una unidad sin calificación es `grade: null`, nunca 0.00). */
export interface StudentSubjectGrades {
  readonly subject_enrollment_id: string;
  readonly teaching_assignment_id: string;
  readonly attempt_number: number;
  readonly status: string;
  readonly academic_term: { readonly id: string; readonly name: string };
  readonly group_code: string;
  readonly subject: { readonly id: string; readonly code: string; readonly name: string };
  readonly units: readonly {
    readonly subject_unit_id: string;
    readonly unit_number: number;
    readonly unit_name: string;
    readonly grade: { readonly id: string; readonly score: number; readonly category: GradeCategory; readonly updated_at: string } | null;
  }[];
}

export interface StudentGradesSheet {
  readonly student_id: string;
  readonly data: readonly StudentSubjectGrades[];
}
