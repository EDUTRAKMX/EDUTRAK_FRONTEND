import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiError } from '../data/api-error';
import { JustificationRepository } from '../data/justification.repository';
import { DecisionRequest, Justification, JustificationReview, JustificationStatus } from '../../shared/models/justification.model';
import { MockActor } from './mock-actor';
import { MockDatabase } from './mock-database';
import { mockCall } from './simulate-latency';

/**
 * Justificantes simulados con el flujo del backend (Alumno → Tutor → Profesor). Al aprobar como profesor, el registro de
 * asistencia pasa de ABSENT a JUSTIFIED en la MISMA base compartida: la asistencia del Director/Tutor/Alumno lo refleja.
 */
@Injectable()
export class MockJustificationRepository implements JustificationRepository {
  private readonly db = inject(MockDatabase);
  private readonly actor = inject(MockActor);

  list(filter?: { readonly status?: JustificationStatus }): Observable<readonly Justification[]> {
    return mockCall(() =>
      this.db.justifications
        .filter((j) => (!filter?.status || j.status === filter.status) && this.visible(j))
        .sort((a, b) => b.created_at.localeCompare(a.created_at)),
    );
  }

  getById(id: string): Observable<Justification> {
    return mockCall(() => {
      const j = this.find(id);
      if (!this.visible(j)) this.actor.forbidden();
      return j;
    });
  }

  teacherDecision(id: string, request: DecisionRequest): Observable<Justification> {
    return mockCall(() => {
      const j = this.find(id);
      const assignment = this.db.assignments.find((a) => a.id === j.teaching_assignment_id);
      this.actor.requireResponsibleTeacher(assignment?.teacher_id ?? '');
      if (j.status !== 'PENDING_TEACHER') throw new ApiError(409, 'justification_not_pending', 'the request is not waiting for the teacher');
      this.assertComment(request);
      const now = new Date().toISOString();
      const review = this.review('TEACHER', request, now);
      if (request.decision === 'REJECTED') return this.save({ ...j, status: 'TEACHER_REJECTED', awaiting_stage: null, reviews: [...j.reviews, review], updated_at: now });
      // Aprobar: en una sola operación el justificante pasa a JUSTIFIED y la falta ABSENT → JUSTIFIED.
      const record = this.db.records.find((r) => r.id === j.attendance_record_id);
      if (!record || record.status !== 'ABSENT') throw new ApiError(409, 'absence_not_eligible', 'the absence is no longer ABSENT; nothing changed');
      this.db.records = this.db.records.map((r) => (r.id === record.id ? { ...r, status: 'JUSTIFIED' as const } : r));
      return this.save({ ...j, status: 'JUSTIFIED', awaiting_stage: null, reviews: [...j.reviews, review], updated_at: now, absence: { ...j.absence, attendance_status: 'JUSTIFIED' } });
    });
  }

  tutorDecision(id: string, request: DecisionRequest): Observable<Justification> {
    return mockCall(() => {
      const j = this.find(id);
      const group = this.db.groups.find((g) => g.id === this.db.assignments.find((a) => a.id === j.teaching_assignment_id)?.group_id);
      if (!group || group.tutor_id !== this.actor.userId) this.actor.forbidden('only the current tutor of the group can decide');
      if (j.status !== 'PENDING_TUTOR') throw new ApiError(409, 'justification_not_pending', 'the request is not waiting for the tutor');
      this.assertComment(request);
      const now = new Date().toISOString();
      const review = this.review('TUTOR', request, now);
      return this.save(
        request.decision === 'REJECTED'
          ? { ...j, status: 'TUTOR_REJECTED', awaiting_stage: null, reviews: [...j.reviews, review], updated_at: now }
          : { ...j, status: 'PENDING_TEACHER', awaiting_stage: 'TEACHER', reviews: [...j.reviews, review], updated_at: now },
      );
    });
  }

  private find(id: string): Justification {
    const j = this.db.justifications.find((x) => x.id === id);
    if (!j) throw new ApiError(404, 'justification_not_found', 'justification request not found');
    return j;
  }

  /** DIRECTOR: todas; TEACHER: las de sus asignaciones; TUTOR: las de los grupos que tutora AHORA; otro rol: ninguna. */
  private visible(j: Justification): boolean {
    if (this.actor.isDirector) return true;
    const assignment = this.db.assignments.find((a) => a.id === j.teaching_assignment_id);
    if (this.actor.isTeacherOnly) return assignment?.teacher_id === this.actor.userId;
    if (this.actor.isTutorOnly) return this.db.groups.find((g) => g.id === assignment?.group_id)?.tutor_id === this.actor.userId;
    return false;
  }

  private assertComment(request: DecisionRequest): void {
    if (request.decision === 'REJECTED' && !request.comment?.trim()) throw new ApiError(422, 'comment_required', 'a comment is required when rejecting');
  }

  private review(stage: 'TUTOR' | 'TEACHER', request: DecisionRequest, at: string): JustificationReview {
    const user = this.actor.userId ?? '';
    const person = [...this.db.teachers, ...this.db.tutors].find((p) => p.id === user);
    return {
      id: this.db.newId(), stage, decision: request.decision, comment: request.comment?.trim() ?? '',
      reviewer: { id: user, name: person ? `${person.first_name} ${person.last_name}` : 'Usuario' }, reviewed_at: at,
    };
  }

  private save(updated: Justification): Justification {
    this.db.justifications = this.db.justifications.map((j) => (j.id === updated.id ? updated : j));
    return updated;
  }
}
