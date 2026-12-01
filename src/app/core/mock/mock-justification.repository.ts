import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiError } from '../data/api-error';
import { JustificationRepository } from '../data/justification.repository';
import {
  CreateJustificationRequest,
  DecisionRequest,
  EVIDENCE_MIME_TYPES,
  Justification,
  JustificationReview,
  JustificationStatus,
  MAX_EVIDENCE_BYTES,
  MAX_EVIDENCE_FILES,
  MAX_REASON_LENGTH,
  Stage,
} from '../../shared/models/justification.model';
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

  /**
   * Solicitud del alumno (`POST /api/justifications`). Reglas del backend: solo STUDENT; la falta debe existir, ser PROPIA
   * y estar en ABSENT con inscripción ACTIVA y periodo abierto; una falta no admite una segunda solicitud abierta o aprobada.
   * Nace en `PENDING_TUTOR` y NO cambia la asistencia. La evidencia es solo metadatos (nunca se guarda el archivo).
   */
  create(request: CreateJustificationRequest): Observable<Justification> {
    return mockCall(() => {
      if (!this.actor.isStudent) this.actor.forbidden();
      const reason = request.reason.trim();
      if (!reason) throw new ApiError(422, 'reason_required', 'the reason is required');
      if ([...reason].length > MAX_REASON_LENGTH) throw new ApiError(422, 'reason_too_long', 'the reason is too long');
      const record = this.db.records.find((r) => r.id === request.attendance_record_id);
      if (!record) throw new ApiError(422, 'attendance_record_not_found', 'attendance record not found');
      const se = this.db.subjectEnrollments.find((x) => x.id === record.subject_enrollment_id)!;
      if (se.student_id !== this.actor.userId) this.actor.forbidden(); // falta ajena
      if (record.status !== 'ABSENT') throw new ApiError(409, 'absence_not_eligible', 'only an ABSENT attendance record can be justified');
      if (se.status !== 'ACTIVE') throw new ApiError(409, 'subject_enrollment_inactive', 'the subject enrollment is not active');
      const session = this.db.sessions.find((x) => x.id === record.attendance_session_id)!;
      const assignment = this.db.assignments.find((a) => a.id === session.teaching_assignment_id)!;
      const group = this.db.groups.find((g) => g.id === assignment.group_id)!;
      if (this.db.terms.find((t) => t.id === group.academic_term_id)?.status === 'closed') throw new ApiError(409, 'term_closed', 'the academic term is closed');
      if (this.db.justifications.some((j) => j.attendance_record_id === record.id && j.status !== 'TUTOR_REJECTED' && j.status !== 'TEACHER_REJECTED')) {
        throw new ApiError(409, 'justification_exists', 'this absence already has an open or approved justification request');
      }
      const files = request.evidence ?? [];
      if (files.length > MAX_EVIDENCE_FILES) throw new ApiError(422, 'too_many_files', 'too many evidence files');
      for (const f of files) {
        if (!EVIDENCE_MIME_TYPES.includes(f.mime_type)) throw new ApiError(415, 'unsupported_evidence_type', 'evidence must be a PDF, JPG or PNG file');
        if (f.size_bytes <= 0) throw new ApiError(422, 'empty_evidence', 'the evidence file is empty');
        if (f.size_bytes > MAX_EVIDENCE_BYTES) throw new ApiError(413, 'evidence_too_large', 'the evidence file exceeds the maximum size');
      }
      const now = new Date().toISOString();
      const created: Justification = {
        id: this.db.newId(), attendance_record_id: record.id, teaching_assignment_id: assignment.id, status: 'PENDING_TUTOR', awaiting_stage: 'TUTOR',
        reason, student: se.student,
        absence: { session_date: session.session_date, attendance_status: record.status, group_code: group.code, subject: { code: assignment.subject_code, name: assignment.subject_name }, academic_term: group.academic_term_name },
        evidence_count: files.length, created_at: now, updated_at: now,
        evidence: files.map((f) => ({ id: this.db.newId(), original_filename: f.original_filename, mime_type: f.mime_type, size_bytes: f.size_bytes, created_at: now })),
        reviews: [],
      };
      this.db.justifications = [created, ...this.db.justifications];
      return created;
    });
  }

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

  /** DEMO: marcador de texto; jamás un documento real. */
  downloadEvidence(): Observable<Blob> {
    return mockCall(() => new Blob(['EVIDENCIA DEMO. Este archivo es un marcador de demostración; no contiene el documento original.'], { type: 'text/plain' }));
  }

  teacherDecision(id: string, request: DecisionRequest): Observable<Justification> {
    return mockCall(() => {
      const j = this.find(id);
      const assignment = this.db.assignments.find((a) => a.id === j.teaching_assignment_id);
      this.actor.requireResponsibleTeacher(assignment?.teacher_id ?? '');
      this.assertStage(j, 'TEACHER');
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
      this.assertStage(j, 'TUTOR');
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

  /** 409 `justification_finalized` si ya se resolvió; 409 `wrong_review_stage` si espera la otra etapa. */
  private assertStage(j: Justification, stage: Stage): void {
    if (j.status === 'JUSTIFIED' || j.status === 'TUTOR_REJECTED' || j.status === 'TEACHER_REJECTED') throw new ApiError(409, 'justification_finalized', 'the justification has already been finalized');
    if (j.awaiting_stage !== stage) throw new ApiError(409, 'wrong_review_stage', 'the justification is not waiting for this review stage');
  }

  private find(id: string): Justification {
    const j = this.db.justifications.find((x) => x.id === id);
    if (!j) throw new ApiError(404, 'justification_not_found', 'justification request not found');
    return j;
  }

  /** DIRECTOR: todas; TEACHER: las de sus asignaciones; TUTOR: las de los grupos que tutora AHORA; STUDENT: solo las propias. */
  private visible(j: Justification): boolean {
    if (this.actor.isDirector) return true;
    const assignment = this.db.assignments.find((a) => a.id === j.teaching_assignment_id);
    if (this.actor.isTeacherOnly) return assignment?.teacher_id === this.actor.userId;
    if (this.actor.isTutorOnly) return this.db.groups.find((g) => g.id === assignment?.group_id)?.tutor_id === this.actor.userId;
    return this.actor.isStudent && j.student.id === this.actor.userId;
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
