import { InjectionToken } from '@angular/core';
import { Observable } from 'rxjs';
import { AssignmentGradeTable, CaptureGradeRequest, Grade, StudentGradesSheet } from '../../shared/models/grades.model';

/**
 * Calificaciones (`/api/grades`, `/api/teaching-assignments/{id}/grades`). Reglas del backend:
 *  - Solo el docente responsable captura y corrige. Una calificación por (inscripción a materia, unidad):
 *    repetir `capture` → 409 `grade_exists` y nunca sobrescribe; se corrige con `correct` (PATCH).
 *  - `score` 0–100 con a lo sumo 2 decimales (422 `invalid_score` | `invalid_score_precision` | `score_out_of_range`); no se redondea.
 *  - Requiere inscripción ACTIVA y periodo no cerrado (409 `term_closed`). Una unidad sin calificación es `null` (nunca 0.00).
 *  - La categoría (NA < 80 · SA < 90 · DE < 100 · AU = 100) la calcula el backend.
 */
export interface GradesRepository {
  assignmentTable(assignmentId: string): Observable<AssignmentGradeTable>;
  /**
   * `GET /api/students/{id}/grades`: STUDENT solo el suyo (otro id → 403), TEACHER solo sus asignaciones, TUTOR sus grupos,
   * DIRECTOR cualquiera. Una unidad sin calificación es `grade: null` (nunca 0.00).
   */
  studentGrades(studentId: string): Observable<StudentGradesSheet>;
  capture(request: CaptureGradeRequest): Observable<Grade>;
  correct(gradeId: string, score: number): Observable<Grade>;
}

export const GRADES_REPOSITORY = new InjectionToken<GradesRepository>('GRADES_REPOSITORY');
