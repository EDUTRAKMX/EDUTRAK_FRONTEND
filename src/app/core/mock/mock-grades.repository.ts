import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiError } from '../data/api-error';
import { GradesRepository } from '../data/grades.repository';
import { TeachingAssignment } from '../../shared/models/academic.model';
import { AssignmentGradeTable, CaptureGradeRequest, Grade, StudentGradesSheet, categoryOfScore } from '../../shared/models/grades.model';
import { MockActor } from './mock-actor';
import { MockDatabase } from './mock-database';
import { mockCall } from './simulate-latency';

/** Valida el valor como el backend (el cliente ya lo valida, pero el servidor decide). */
function assertScore(score: number): void {
  if (typeof score !== 'number' || Number.isNaN(score)) throw new ApiError(422, 'invalid_score', 'score must be a number between 0 and 100 with at most two decimals');
  if (score < 0 || score > 100) throw new ApiError(422, 'score_out_of_range', 'score must be between 0.00 and 100.00');
  if (Math.abs(Math.round(score * 100) - score * 100) > 1e-9) throw new ApiError(422, 'invalid_score_precision', 'score cannot have more than two decimals');
}

/**
 * Calificaciones simuladas con las reglas del módulo Grades. Escriben en `MockDatabase`: Inicio y Grupos del Director
 * (conteos NA/SA/DE/AU y promedio simulado) se recalculan con la nueva calificación.
 */
@Injectable()
export class MockGradesRepository implements GradesRepository {
  private readonly db = inject(MockDatabase);
  private readonly actor = inject(MockActor);

  studentGrades(studentId: string): Observable<StudentGradesSheet> {
    return mockCall(() => {
      if (!this.db.students.some((s) => s.id === studentId)) throw new ApiError(404, 'student_not_found', 'student not found');
      const own = this.actor.isStudent && this.actor.userId === studentId;
      const assignmentOf = (id: string) => this.db.assignments.find((a) => a.id === id)!;
      const enrollments = this.db.subjectEnrollments.filter((se) => se.student_id === studentId && (this.actor.isDirector || own || this.actor.canSeeAssignment(assignmentOf(se.teaching_assignment_id))));
      if (!this.actor.isDirector && !own && enrollments.length === 0) this.actor.forbidden();
      if (this.actor.isStudentOnly && !own) this.actor.forbidden();
      const grades = new Map(this.db.grades.map((g) => [`${g.subject_enrollment_id}|${g.subject_unit_id}`, g]));
      const data = enrollments.map((se) => {
        const a = assignmentOf(se.teaching_assignment_id);
        const group = this.db.groups.find((g) => g.id === a.group_id)!;
        const units = this.db.units.filter((u) => u.subject_id === a.subject_id).sort((x, y) => x.unit_number - y.unit_number);
        return {
          subject_enrollment_id: se.id, teaching_assignment_id: a.id, attempt_number: se.attempt_number, status: se.status,
          academic_term: { id: group.academic_term_id, name: group.academic_term_name }, group_code: a.group_code,
          subject: { id: a.subject_id, code: a.subject_code, name: a.subject_name },
          units: units.map((u) => {
            const g = grades.get(`${se.id}|${u.id}`);
            return { subject_unit_id: u.id, unit_number: u.unit_number, unit_name: u.name, grade: g ? { id: g.id, score: g.score, category: categoryOfScore(g.score), updated_at: g.updated_at } : null };
          }),
        };
      });
      return { student_id: studentId, data };
    });
  }

  assignmentTable(assignmentId: string): Observable<AssignmentGradeTable> {
    return mockCall(() => {
      const a = this.assignment(assignmentId);
      if (!this.actor.ownsAssignment(a.teacher_id)) this.actor.forbidden();
      const units = this.db.units.filter((u) => u.subject_id === a.subject_id).sort((x, y) => x.unit_number - y.unit_number);
      const grades = new Map(this.db.grades.map((g) => [`${g.subject_enrollment_id}|${g.subject_unit_id}`, g]));
      return {
        teaching_assignment_id: a.id,
        group_id: a.group_id,
        group_code: a.group_code,
        subject: { id: a.subject_id, code: a.subject_code, name: a.subject_name },
        units: units.map((u) => ({ id: u.id, unit_number: u.unit_number, name: u.name })),
        students: this.db.subjectEnrollments
          .filter((se) => se.teaching_assignment_id === a.id && se.status === 'ACTIVE')
          .map((se) => ({
            subject_enrollment_id: se.id,
            student: se.student,
            attempt_number: se.attempt_number,
            status: se.status,
            units: units.map((u) => {
              const g = grades.get(`${se.id}|${u.id}`);
              return {
                subject_unit_id: u.id,
                unit_number: u.unit_number,
                unit_name: u.name,
                grade: g ? { id: g.id, score: g.score, category: g.category, updated_at: g.updated_at } : null,
              };
            }),
          }))
          .sort((x, y) => x.student.last_name.localeCompare(y.student.last_name) || x.student.first_name.localeCompare(y.student.first_name)),
      };
    });
  }

  capture(request: CaptureGradeRequest): Observable<Grade> {
    return mockCall(() => {
      const se = this.db.subjectEnrollments.find((x) => x.id === request.subject_enrollment_id);
      if (!se) throw new ApiError(404, 'subject_enrollment_not_found', 'subject enrollment not found');
      const a = this.assignment(se.teaching_assignment_id);
      this.actor.requireResponsibleTeacher(a.teacher_id);
      assertScore(request.score);
      if (se.status !== 'ACTIVE') throw new ApiError(409, 'subject_enrollment_not_active', 'the subject enrollment is not active');
      const unit = this.db.units.find((u) => u.id === request.subject_unit_id && u.subject_id === a.subject_id);
      if (!unit) throw new ApiError(422, 'unit_not_in_subject', 'the unit does not belong to the subject');
      this.assertTermOpen(a);
      if (this.db.grades.some((g) => g.subject_enrollment_id === se.id && g.subject_unit_id === unit.id)) {
        throw new ApiError(409, 'grade_exists', 'a grade already exists for this student attempt and unit; use PATCH to correct it');
      }
      const now = new Date().toISOString();
      const grade: Grade = {
        id: this.db.newId(), subject_enrollment_id: se.id, subject_unit_id: unit.id, score: request.score,
        category: categoryOfScore(request.score), recorded_by: this.actor.userId as string, recorded_at: now, updated_at: now,
      };
      this.db.grades = [...this.db.grades, grade];
      return grade;
    });
  }

  correct(gradeId: string, score: number): Observable<Grade> {
    return mockCall(() => {
      const grade = this.db.grades.find((g) => g.id === gradeId);
      if (!grade) throw new ApiError(404, 'grade_not_found', 'grade not found');
      const se = this.db.subjectEnrollments.find((x) => x.id === grade.subject_enrollment_id);
      const a = this.assignment(se?.teaching_assignment_id ?? '');
      this.actor.requireResponsibleTeacher(a.teacher_id);
      assertScore(score);
      this.assertTermOpen(a);
      if (grade.score === score) return grade; // igual al valor actual: no-op
      const updated: Grade = { ...grade, score, category: categoryOfScore(score), updated_at: new Date().toISOString() };
      this.db.grades = this.db.grades.map((g) => (g.id === gradeId ? updated : g));
      return updated;
    });
  }

  private assignment(id: string): TeachingAssignment {
    const a = this.db.assignments.find((x) => x.id === id);
    if (!a) throw new ApiError(404, 'teaching_assignment_not_found', 'teaching assignment not found');
    return a;
  }

  private assertTermOpen(a: TeachingAssignment): void {
    const group = this.db.groups.find((g) => g.id === a.group_id);
    if (this.db.terms.find((t) => t.id === group?.academic_term_id)?.status === 'closed') throw new ApiError(409, 'term_closed', 'the academic term is closed');
  }
}
