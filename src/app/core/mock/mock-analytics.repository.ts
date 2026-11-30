import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { AlertFilter, AnalyticsRepository } from '../data/analytics.repository';
import { ApiError } from '../data/api-error';
import { Group } from '../../shared/models/academic.model';
import { Paginated } from '../../shared/models/api.model';
import {
  Alert,
  AlertRecalcResult,
  AssignmentAnalytics,
  GroupAnalytics,
  GroupOverview,
  GroupStudentRow,
  UncontractedIndicators,
  UncontractedGroupSeries,
  UncontractedStudentIndicator,
} from '../../shared/models/analytics.model';
import { attendancePct, round2 } from '../../shared/utils/attendance';
import { toIsoDate } from '../../shared/utils/date-utils';
import { evaluateGroup, reconcileAlerts } from './alert-rules';
import { attendanceDeltaPp, attendanceSummary, averageScores, gradesSummary } from './analytics-calc';
import { SubjectEnrollmentFact } from './facts';
import { MockActor } from './mock-actor';
import { MockDatabase } from './mock-database';
import { mockCall } from './simulate-latency';

const UNRESOLVED = new Set(['OPEN', 'ACKNOWLEDGED']);

/**
 * Analytics simulado: calcula SIEMPRE a partir de los hechos de MockDatabase (calificaciones y asistencias),
 * nunca con valores sueltos, para que Inicio, Grupos y Detalle coincidan entre sí.
 */
@Injectable()
export class MockAnalyticsRepository implements AnalyticsRepository {
  private readonly db = inject(MockDatabase);
  private readonly actor = inject(MockActor);

  /** Analytics es solo de DIRECTOR y TUTOR del grupo: cualquier otro rol (docente, alumno) recibe 403. */
  private call<T>(fn: () => T): Observable<T> {
    return mockCall(() => {
      if (!this.actor.isTutorOrDirector) this.actor.forbidden();
      return fn();
    });
  }

  /** Un TUTOR solo accede a los grupos que tutora AHORA; el DIRECTOR, a todos. */
  private inScope(group: Group | undefined): boolean {
    return !!group && (!this.actor.isTutorOnly || group.tutor_id === this.actor.userId);
  }

  private requireGroup(groupId: string): Group {
    const group = this.db.groups.find((g) => g.id === groupId);
    if (!group) throw new ApiError(404, 'group_not_found', 'group not found');
    if (!this.inScope(group)) this.actor.forbidden();
    return group;
  }

  overview(filter?: { readonly academic_term_id?: string }): Observable<readonly GroupOverview[]> {
    return this.call(() =>
      this.db.groups
        .filter((g) => this.inScope(g) && (!filter?.academic_term_id || g.academic_term_id === filter.academic_term_id))
        .map((g) => this.overviewOf(g)),
    );
  }

  group(groupId: string): Observable<GroupAnalytics> {
    return this.call(() => {
      const group = this.requireGroup(groupId);
      const facts = this.factsOf(groupId);
      const activeIds = new Set(
        this.db.enrollments.filter((e) => e.group_id === groupId && e.status === 'ACTIVE').map((e) => e.student_id),
      );
      const by_assignment: AssignmentAnalytics[] = this.db.assignments
        .filter((a) => a.group_id === groupId)
        .map((a) => {
          const own = facts.filter((f) => f.teaching_assignment_id === a.id);
          return {
            teaching_assignment_id: a.id,
            subject: { code: a.subject_code, name: a.subject_name },
            active_subject_enrollments: own.length,
            grades: gradesSummary(own),
            attendance: attendanceSummary(own),
          };
        });
      const students: GroupStudentRow[] = this.db.enrollments
        .filter((e) => e.group_id === groupId && activeIds.has(e.student_id))
        .map((e) => {
          const own = facts.filter((f) => f.student_id === e.student_id);
          const grades = gradesSummary(own);
          const att = attendanceSummary(own);
          return {
            student: e.student,
            attendance_pct: att.attendance_pct,
            unjustified_absences: att.unjustified_absences,
            na_units: grades.na,
            pending_units: grades.units_pending,
            open_alerts: this.db.alerts.filter(
              (a) => a.group.id === groupId && a.student.id === e.student_id && UNRESOLVED.has(a.status),
            ).length,
          };
        });
      return { ...this.overviewOf(group), by_assignment, students };
    });
  }

  alerts(filter?: AlertFilter): Observable<Paginated<Alert>> {
    return this.call(() => {
      const status = filter?.status ?? '';
      const matching = this.db.alerts.filter(
        (a) =>
          this.inScope(this.db.groups.find((g) => g.id === a.group.id)) &&
          (!filter?.student_id || a.student.id === filter.student_id) &&
          (!filter?.academic_term_id || a.academic_term.id === filter.academic_term_id) &&
          (!filter?.group_id || a.group.id === filter.group_id) &&
          (!filter?.rule || a.rule === filter.rule) &&
          (status === 'ALL' || (status === '' ? UNRESOLVED.has(a.status) : a.status === status)),
      );
      const limit = filter?.limit ?? 50;
      const offset = filter?.offset ?? 0;
      return { data: matching.slice(offset, offset + limit), total: matching.length, limit, offset };
    });
  }

  alert(id: string): Observable<Alert> {
    return this.call(() => {
      const alert = this.db.alerts.find((a) => a.id === id);
      if (!alert) throw new ApiError(404, 'alert_not_found', 'alert not found');
      if (!this.inScope(this.db.groups.find((g) => g.id === alert.group.id))) this.actor.forbidden();
      return alert;
    });
  }

  recalculateAlerts(groupId: string, studentId?: string): Observable<AlertRecalcResult> {
    return this.call(() => {
      const group = this.requireGroup(groupId);
      const term = this.db.terms.find((t) => t.id === group.academic_term_id);
      if (term?.status === 'closed') throw new ApiError(409, 'term_closed', 'the academic term is closed');
      if (studentId && !this.db.enrollments.some((e) => e.student_id === studentId && e.group_id === groupId)) {
        throw new ApiError(404, 'enrollment_not_found', 'the student has no enrollment in that group');
      }
      const now = new Date().toISOString();
      const candidates = evaluateGroup(this.db, groupId, undefined, studentId);
      const out = reconcileAlerts(this.db.alerts, candidates, group, term, studentId, now, () => this.db.newId());
      this.db.alerts = out.alerts; // se REEMPLAZA el arreglo (los hechos y las vistas dependen de la identidad)
      const open: Record<string, number> = {};
      for (const a of this.db.alerts) if (a.group.id === groupId && UNRESOLVED.has(a.status)) open[a.rule] = (open[a.rule] ?? 0) + 1;
      return { group_id: groupId, student_id: studentId ?? null, evaluated_at: now, created: out.created, updated: out.updated, resolved: out.resolved, unchanged: out.unchanged, open_alerts: open };
    });
  }

  uncontractedIndicators(termId: string, groupId?: string): Observable<UncontractedIndicators> {
    return this.call(() => {
      const ids = new Set(
        this.db.groups.filter((g) => g.academic_term_id === termId && (!groupId || g.id === groupId)).map((g) => g.id),
      );
      const facts = this.db.facts().filter((f) => ids.has(f.group_id));
      const { average, delta } = averageScores(facts);
      return { average_score: average, average_delta: delta, attendance_delta_pp: attendanceDeltaPp(facts) };
    });
  }

  uncontractedStudentIndicators(groupId: string): Observable<readonly UncontractedStudentIndicator[]> {
    return this.call(() => {
      this.requireGroup(groupId);
      const facts = this.factsOf(groupId);
      const unitNo = new Map(this.db.units.map((u) => [u.id, u.unit_number]));
      const unitScores = new Map<string, Map<number, number[]>>(); // alumno → unidad → calificaciones de todas sus materias
      for (const se of this.db.subjectEnrollments) {
        for (const g of this.db.grades.filter((x) => x.subject_enrollment_id === se.id)) {
          const perUnit = unitScores.get(se.student_id) ?? new Map<number, number[]>();
          const n = unitNo.get(g.subject_unit_id) ?? 0;
          perUnit.set(n, [...(perUnit.get(n) ?? []), g.score]);
          unitScores.set(se.student_id, perUnit);
        }
      }
      const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
      const ids = [...new Set(facts.map((f) => f.student_id))];
      return ids.map((id): UncontractedStudentIndicator => {
        const own = facts.filter((f) => f.student_id === id);
        const { average } = averageScores(own);
        const perUnit = unitScores.get(id);
        const units = perUnit ? [...perUnit.keys()].sort((a, b) => a - b) : [];
        const last = units.at(-1) ?? null;
        const prev = units.at(-2);
        const sumOf = (key: 'recent' | 'previous') => own.reduce((acc, f) => ({ p: acc.p + f[key].present, l: acc.l + f[key].late, a: acc.a + f[key].absent }), { p: 0, l: 0, a: 0 });
        const rp = sumOf('recent');
        const pp = sumOf('previous');
        return {
          student_id: id,
          average_score: average,
          average_delta: last !== null && prev !== undefined && perUnit ? round2(mean(perUnit.get(last) as number[]) - mean(perUnit.get(prev) as number[])) : null,
          last_unit: last,
          attendance_recent_pct: attendancePct(rp.p, rp.l, rp.a),
          attendance_previous_pct: attendancePct(pp.p, pp.l, pp.a),
        };
      });
    });
  }

  uncontractedGroupSeries(groupId: string): Observable<UncontractedGroupSeries> {
    return this.call(() => {
      const group = this.requireGroup(groupId);
      const assignments = this.db.assignments.filter((a) => a.group_id === groupId);
      const activeSe = new Set(this.db.subjectEnrollments.filter((se) => se.status === 'ACTIVE').map((se) => se.id));
      const sessions = this.db.sessions.filter((s) => s.status === 'CLOSED' && assignments.some((a) => a.id === s.teaching_assignment_id));
      const mondayOf = (iso: string): string => {
        const d = new Date(`${iso}T00:00:00`);
        d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
        return toIsoDate(d);
      };
      const weeks = new Map<string, { present: number; late: number; absent: number; justified: number }>();
      const weekOf = new Map(sessions.map((s) => [s.id, mondayOf(s.session_date)]));
      for (const r of this.db.records) {
        const week = weekOf.get(r.attendance_session_id);
        if (!week || !activeSe.has(r.subject_enrollment_id)) continue;
        const w = weeks.get(week) ?? { present: 0, late: 0, absent: 0, justified: 0 };
        if (r.status === 'PRESENT') w.present++;
        else if (r.status === 'LATE') w.late++;
        else if (r.status === 'ABSENT') w.absent++;
        else w.justified++;
        weeks.set(week, w);
      }
      const weekly = [...weeks.entries()].sort(([a], [b]) => a.localeCompare(b)).slice(-5).map(([week_start, w]) => ({ week_start, ...w }));
      const subjects = assignments.map((a) => {
        const ids = new Set(this.db.subjectEnrollments.filter((se) => se.teaching_assignment_id === a.id && se.status === 'ACTIVE').map((se) => se.id));
        const scores = this.db.grades.filter((g) => ids.has(g.subject_enrollment_id)).map((g) => g.score);
        return { assignment_id: a.id, code: a.subject_code, name: a.subject_name, average: scores.length ? round2(scores.reduce((x, y) => x + y, 0) / scores.length) : null, graded: scores.length };
      });
      return { group_id: groupId, group_code: group.code, weekly, subjects };
    });
  }

  private factsOf(groupId: string): readonly SubjectEnrollmentFact[] {
    const withdrawn = new Set(
      this.db.enrollments.filter((e) => e.group_id === groupId && e.status === 'WITHDRAWN').map((e) => e.student_id),
    );
    return this.db.facts().filter((f) => f.group_id === groupId && !withdrawn.has(f.student_id));
  }

  private justificationCounts(groupId: string): GroupOverview['justifications'] {
    const ids = new Set(this.db.assignments.filter((a) => a.group_id === groupId).map((a) => a.id));
    const mine = this.db.justifications.filter((j) => ids.has(j.teaching_assignment_id));
    return {
      requests_total: mine.length,
      pending_tutor: mine.filter((j) => j.status === 'PENDING_TUTOR').length,
      pending_teacher: mine.filter((j) => j.status === 'PENDING_TEACHER').length,
    };
  }

  private tutoringCounts(groupId: string, active: number): GroupOverview['tutoring'] {
    const activeIds = new Set(this.db.enrollments.filter((e) => e.group_id === groupId && e.status === 'ACTIVE').map((e) => e.student_id));
    const withFollowUp = new Set(this.db.followUps.filter((f) => f.group.id === groupId && activeIds.has(f.student.id)).map((f) => f.student.id)).size;
    return { students_with_followup: withFollowUp, students_without_followup: active - withFollowUp };
  }

  private overviewOf(group: Group): GroupOverview {
    const term = this.db.terms.find((t) => t.id === group.academic_term_id);
    const facts = this.factsOf(group.id);
    const active = this.db.enrollments.filter((e) => e.group_id === group.id && e.status === 'ACTIVE').length;
    const att = attendanceSummary(facts);
    return {
      group: { id: group.id, code: group.code, level: group.level },
      career: { id: group.career_id, code: group.career_code, name: group.career_name },
      academic_term: { id: group.academic_term_id, name: group.academic_term_name, status: term?.status ?? 'closed' },
      active_students: active,
      grades: gradesSummary(facts),
      attendance: { ...att, attendance_pct: attendancePct(att.present, att.late, att.absent) },
      justifications: this.justificationCounts(group.id),
      tutoring: this.tutoringCounts(group.id, active),
      open_alerts: this.db.alerts.filter((a) => a.group.id === group.id && UNRESOLVED.has(a.status)).length,
    };
  }
}
