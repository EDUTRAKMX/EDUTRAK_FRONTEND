import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiError } from '../data/api-error';
import { FollowUpFilter, TutoringRepository, TutoringStudentFilter } from '../data/tutoring.repository';
import { Enrollment, Group } from '../../shared/models/academic.model';
import { Paginated } from '../../shared/models/api.model';
import { categoryOf } from './analytics-calc';
import {
  CreateFollowUpRequest,
  FollowUp,
  MAX_NOTE_LENGTH,
  StudentOverview,
  TutoringStudent,
  TutoringSubject,
} from '../../shared/models/tutoring.model';
import { toIsoDate } from '../../shared/utils/date-utils';
import { MockActor } from './mock-actor';
import { MockDatabase } from './mock-database';
import { mockCall } from './simulate-latency';

/**
 * Tutoría simulada con las reglas de autorización del backend: TUTOR solo ve los grupos que tutora AHORA (si el Director
 * cambia al tutor, el acceso cambia al instante); DIRECTOR lee todo pero no escribe; cualquier otro rol recibe 403.
 * Lee de las MISMAS colecciones que Profesor y Director (nada se copia): calificaciones, asistencias y justificantes.
 * Los seguimientos son append-only: solo existe `createFollowUp`; no hay editar ni borrar.
 */
@Injectable()
export class MockTutoringRepository implements TutoringRepository {
  private readonly db = inject(MockDatabase);
  private readonly actor = inject(MockActor);

  private call<T>(fn: () => T): Observable<T> {
    return mockCall(() => {
      if (!this.actor.isTutorOrDirector) this.actor.forbidden();
      return fn();
    });
  }

  /** ¿Puede el actor leer este grupo? (DIRECTOR: todos; TUTOR: los que tutora ahora.) */
  private canAccess(group: Group | undefined): boolean {
    if (!group) return false;
    return !this.actor.isTutorOnly || group.tutor_id === this.actor.userId;
  }

  students(filter?: TutoringStudentFilter): Observable<readonly TutoringStudent[]> {
    return this.call(() => {
      const status = filter?.status ?? 'ACTIVE';
      return this.db.enrollments
        .filter((e) => e.status === status && (!filter?.group_id || e.group_id === filter.group_id))
        .map((e) => ({ e, g: this.db.groups.find((x) => x.id === e.group_id) }))
        .filter(({ g }) => this.canAccess(g) && (!filter?.academic_term_id || g?.academic_term_id === filter.academic_term_id))
        .map(({ e, g }) => this.toStudent(e, g as Group))
        .sort((a, b) => a.group.code.localeCompare(b.group.code) || a.student.last_name.localeCompare(b.student.last_name) || a.student.first_name.localeCompare(b.student.first_name));
    });
  }

  overview(studentId: string, groupId?: string): Observable<StudentOverview> {
    return this.call(() => {
      const mine = this.db.enrollments.filter((e) => e.student_id === studentId);
      if (mine.length === 0) throw new ApiError(404, 'student_not_found', 'student not found');
      const candidates = groupId ? mine.filter((e) => e.group_id === groupId) : mine;
      if (candidates.length === 0) throw new ApiError(404, 'enrollment_not_found', 'the student has no enrollment in that group');
      const accessible = candidates.filter((e) => this.canAccess(this.db.groups.find((g) => g.id === e.group_id)));
      if (accessible.length === 0) this.actor.forbidden();
      // Sin group_id: la inscripción accesible más reciente (por inicio del periodo).
      const start = (e: Enrollment) => this.db.terms.find((t) => t.id === this.db.groups.find((g) => g.id === e.group_id)?.academic_term_id)?.start_date ?? '';
      const enrollment = [...accessible].sort((a, b) => start(b).localeCompare(start(a)))[0];
      const group = this.db.groups.find((g) => g.id === enrollment.group_id) as Group;
      return { enrollment: this.toStudent(enrollment, group), subjects: this.subjectsOf(studentId, group.id) };
    });
  }

  followUps(filter?: FollowUpFilter): Observable<Paginated<FollowUp>> {
    return this.call(() => {
      const matching = this.db.followUps
        .filter((f) => this.canAccess(this.db.groups.find((g) => g.id === f.group.id)))
        .filter(
          (f) =>
            (!filter?.student_id || f.student.id === filter.student_id) &&
            (!filter?.group_id || f.group.id === filter.group_id) &&
            (!filter?.academic_term_id || f.academic_term.id === filter.academic_term_id) &&
            (!filter?.from || f.followup_date >= filter.from) &&
            (!filter?.to || f.followup_date <= filter.to),
        )
        .sort((a, b) => b.followup_date.localeCompare(a.followup_date) || b.created_at.localeCompare(a.created_at));
      const limit = filter?.limit ?? 50;
      const offset = filter?.offset ?? 0;
      if (limit < 1 || limit > 200 || offset < 0) throw new ApiError(422, 'invalid_paging', 'limit must be 1-200 and offset >= 0');
      return { data: matching.slice(offset, offset + limit), total: matching.length, limit, offset };
    });
  }

  createFollowUp(request: CreateFollowUpRequest): Observable<FollowUp> {
    return mockCall(() => {
      if (!this.actor.isTutor) this.actor.forbidden('only the tutor of the group can write'); // el Director supervisa, no escribe
      const note = request.note.trim();
      if (!note) throw new ApiError(422, 'note_required', 'the note is required');
      if ([...note].length > MAX_NOTE_LENGTH) throw new ApiError(422, 'note_too_long', 'the note is too long');
      const group = this.db.groups.find((g) => g.id === request.group_id);
      const student = this.db.students.find((s) => s.id === request.student_id);
      if (!student) throw new ApiError(422, 'student_not_found', 'student not found');
      if (!group) throw new ApiError(422, 'group_not_found', 'group not found');
      const enrollment = this.db.enrollments.find((e) => e.student_id === student.id && e.group_id === group.id);
      if (!enrollment) throw new ApiError(422, 'student_not_enrolled', 'the student is not enrolled in that group');
      if (group.tutor_id !== this.actor.userId) this.actor.forbidden('only the current tutor of the group can write');
      const term = this.db.terms.find((t) => t.id === group.academic_term_id);
      if (term?.status === 'closed') throw new ApiError(409, 'term_closed', 'the academic term is closed');
      if (enrollment.status !== 'ACTIVE') throw new ApiError(409, 'enrollment_inactive', "the student's enrollment in that group is not active");
      const today = toIsoDate(new Date());
      const date = request.followup_date ?? today;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) throw new ApiError(422, 'invalid_followup_date', 'followup_date must be a valid date (YYYY-MM-DD)');
      if (date > today) throw new ApiError(422, 'followup_date_in_future', 'the follow-up date cannot be in the future');
      if (term && date < term.start_date) throw new ApiError(422, 'followup_date_before_term', 'the follow-up date cannot precede the start of the academic term');
      const person = this.db.tutors.find((t) => t.id === this.actor.userId);
      const created: FollowUp = {
        id: this.db.newId(), student, group: { id: group.id, code: group.code }, academic_term: { id: group.academic_term_id, name: group.academic_term_name },
        author: { id: this.actor.userId ?? '', name: person ? `${person.first_name} ${person.last_name}` : 'Tutor' },
        followup_date: date, note, created_at: new Date().toISOString(), next_review_date: request.next_review_date ?? null,
      };
      this.db.followUps = [created, ...this.db.followUps]; // append-only: se REEMPLAZA el arreglo, nunca se edita un registro
      return created;
    });
  }

  private toStudent(e: Enrollment, g: Group): TutoringStudent {
    const term = this.db.terms.find((t) => t.id === g.academic_term_id);
    const own = this.db.followUps.filter((f) => f.student.id === e.student_id && f.group.id === g.id);
    const last = own.map((f) => f.followup_date).sort().at(-1) ?? null;
    return {
      student: e.student,
      group: { id: g.id, code: g.code, level: g.level },
      career: { id: g.career_id, code: g.career_code, name: g.career_name },
      academic_term: { id: g.academic_term_id, name: g.academic_term_name, status: term?.status ?? 'closed' },
      enrollment_status: e.status,
      followups_count: own.length,
      last_followup_date: last,
    };
  }

  private subjectsOf(studentId: string, groupId: string): TutoringSubject[] {
    const assignmentById = new Map(this.db.assignments.map((a) => [a.id, a]));
    const gradeOf = new Map(this.db.grades.map((g) => [`${g.subject_enrollment_id}|${g.subject_unit_id}`, g]));
    return this.db.subjectEnrollments
      .filter((se) => se.student_id === studentId && assignmentById.get(se.teaching_assignment_id)?.group_id === groupId)
      .map((se) => {
        const a = assignmentById.get(se.teaching_assignment_id)!;
        const units = this.db.units.filter((u) => u.subject_id === a.subject_id).sort((x, y) => x.unit_number - y.unit_number);
        const unitRows = units.map((u) => {
          const g = gradeOf.get(`${se.id}|${u.id}`);
          return { subject_unit_id: u.id, unit_number: u.unit_number, unit_name: u.name, grade: g ? { score: g.score, category: categoryOf(g.score) } : null };
        });
        const closed = this.db.sessions.filter((s) => s.teaching_assignment_id === a.id && s.status === 'CLOSED');
        const sessionIds = new Set(closed.map((s) => s.id));
        const records = this.db.records.filter((r) => r.subject_enrollment_id === se.id && sessionIds.has(r.attendance_session_id));
        const count = (st: string) => records.filter((r) => r.status === st).length;
        const present = count('PRESENT');
        const late = count('LATE');
        const absent = count('ABSENT');
        const justified = count('JUSTIFIED');
        const latest = [...this.db.sessions.filter((s) => s.teaching_assignment_id === a.id)].sort((x, y) => y.opened_at.localeCompare(x.opened_at))[0];
        const perAbsence = latest?.lates_per_absence ?? null;
        const fromLates = perAbsence ? Math.floor(late / perAbsence) : 0;
        const recordIds = new Set(records.map((r) => r.id));
        const requests = this.db.justifications.filter((j) => recordIds.has(j.attendance_record_id));
        return {
          subject_enrollment_id: se.id, teaching_assignment_id: a.id, subject: { code: a.subject_code, name: a.subject_name },
          teacher: { name: a.teacher_name }, attempt_number: se.attempt_number, status: se.status,
          grades: { units_total: units.length, units_graded: unitRows.filter((u) => u.grade).length, units: unitRows },
          attendance: { present, late, absent, justified, total: records.length, lates_per_absence: perAbsence, absences_from_lates: fromLates, effective_absences: absent + fromLates },
          justifications: {
            pending: requests.filter((j) => j.status === 'PENDING_TUTOR' || j.status === 'PENDING_TEACHER').length,
            approved: requests.filter((j) => j.status === 'JUSTIFIED').length,
            rejected: requests.filter((j) => j.status === 'TUTOR_REJECTED' || j.status === 'TEACHER_REJECTED').length,
          },
        } satisfies TutoringSubject;
      })
      .sort((x, y) => x.subject.code.localeCompare(y.subject.code));
  }
}
