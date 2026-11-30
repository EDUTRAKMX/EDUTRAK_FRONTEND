import { Injectable, inject } from '@angular/core';
import { Observable, forkJoin, map, of, switchMap } from 'rxjs';
import { ANALYTICS_REPOSITORY, listAllAlerts } from '../../core/data/analytics.repository';
import { JUSTIFICATION_REPOSITORY } from '../../core/data/justification.repository';
import { TUTORING_REPOSITORY } from '../../core/data/tutoring.repository';
import { Person } from '../../shared/models/academic.model';
import { Alert } from '../../shared/models/analytics.model';
import { FollowUp } from '../../shared/models/tutoring.model';
import { addDaysIso, toIsoDate } from '../../shared/utils/date-utils';
import { caseLabel, severityOf } from '../../shared/utils/alert-presentation';

/** Una fila de «Mis alumnos»: datos reales de Tutoring y Analytics + indicadores simulados (promedio). */
export interface RosterRow {
  readonly student: Person;
  readonly groupId: string;
  readonly groupCode: string;
  readonly termName: string;
  readonly termActive: boolean;
  /** Asistencia ajustada por justificantes (contrato); `null` sin denominador. */
  readonly attendancePct: number | null;
  readonly unjustified: number;
  readonly naUnits: number;
  readonly pendingUnits: number;
  readonly openAlerts: number;
  readonly followUps: number;
  readonly lastFollowUp: string | null;
  /** «Próxima revisión» del último seguimiento (extensión demostrativa, sin contrato). */
  readonly nextReview: string | null;
  /** SIMULADOS (sin contrato). */
  readonly average: number | null;
}

export interface RosterGroup {
  readonly id: string;
  readonly code: string;
  readonly termName: string;
  readonly termActive: boolean;
}

export interface Roster {
  readonly groups: readonly RosterGroup[];
  readonly rows: readonly RosterRow[];
}

export interface CaseRow {
  readonly student: Person;
  readonly groupId: string;
  readonly label: string;
  readonly tone: 'danger' | 'warning';
}

export interface UpcomingFollowUp {
  readonly student: Person;
  readonly groupId: string;
  readonly date: string;
}

export interface TutorDashboard {
  readonly students: number;
  readonly groupCodes: readonly string[];
  readonly openAlerts: number;
  readonly highAlerts: number;
  readonly pendingJustifications: number;
  readonly upcomingCount: number;
  readonly cases: readonly CaseRow[];
  readonly upcoming: readonly UpcomingFollowUp[];
}

/**
 * Orquesta los repositorios compartidos para las pantallas del Tutor. No calcula indicadores propios: los conteos salen de
 * Analytics (alertas, asistencia), Tutoring (alumnos, seguimientos) y Justification, de modo que el Inicio coincide con los
 * listados. Solo el promedio, la severidad y «próxima revisión» son indicadores simulados (sin contrato).
 */
@Injectable({ providedIn: 'root' })
export class TutorDataService {
  private readonly tutoring = inject(TUTORING_REPOSITORY);
  private readonly analytics = inject(ANALYTICS_REPOSITORY);
  private readonly justifications = inject(JUSTIFICATION_REPOSITORY);

  /** Alumnos activos de los grupos que el actor tutora AHORA, con sus indicadores. */
  roster(): Observable<Roster> {
    return this.tutoring.students().pipe(
      switchMap((students) => {
        const ids = [...new Set(students.map((s) => s.group.id))];
        if (ids.length === 0) return of<Roster>({ groups: [], rows: [] });
        return forkJoin({
          perGroup: forkJoin(ids.map((id) => forkJoin({ group: this.analytics.group(id), indicators: this.analytics.uncontractedStudentIndicators(id) }))),
          followUps: this.tutoring.followUps({ limit: 200 }),
        }).pipe(
          map(({ perGroup, followUps }) => {
            const latest = new Map<string, FollowUp>();
            for (const f of followUps.data) {
              const key = `${f.student.id}|${f.group.id}`;
              const cur = latest.get(key);
              if (!cur || f.created_at > cur.created_at) latest.set(key, f);
            }
            const byGroup = new Map(ids.map((id, i) => [id, perGroup[i]]));
            const rows = students.map((s): RosterRow => {
              const data = byGroup.get(s.group.id);
              const row = data?.group.students.find((r) => r.student.id === s.student.id);
              const ind = data?.indicators.find((r) => r.student_id === s.student.id);
              return {
                student: s.student, groupId: s.group.id, groupCode: s.group.code, termName: s.academic_term.name, termActive: s.academic_term.status === 'active',
                attendancePct: row?.attendance_pct ?? null, unjustified: row?.unjustified_absences ?? 0, naUnits: row?.na_units ?? 0, pendingUnits: row?.pending_units ?? 0,
                openAlerts: row?.open_alerts ?? 0, followUps: s.followups_count, lastFollowUp: s.last_followup_date, nextReview: latest.get(`${s.student.id}|${s.group.id}`)?.next_review_date ?? null, average: ind?.average_score ?? null,
              };
            });
            const groups = ids.map((id) => {
              const s = students.find((x) => x.group.id === id) as (typeof students)[number];
              return { id, code: s.group.code, termName: s.academic_term.name, termActive: s.academic_term.status === 'active' };
            });
            return { groups, rows };
          }),
        );
      }),
    );
  }

  dashboard(): Observable<TutorDashboard> {
    return forkJoin({
      roster: this.roster(),
      alerts: listAllAlerts(this.analytics),
      pending: this.justifications.list({ status: 'PENDING_TUTOR' }),
      followUps: this.tutoring.followUps({ limit: 200 }),
    }).pipe(
      map(({ roster, alerts, pending, followUps }) => {
        const active = roster.rows.filter((r) => r.termActive);
        const activeIds = new Set(active.map((r) => r.student.id));
        const open = alerts.filter((a) => activeIds.has(a.student.id));
        const today = toIsoDate(new Date());
        const horizon = addDaysIso(today, 7);
        const latestPerStudent = new Map<string, FollowUp>();
        for (const f of followUps.data) {
          const cur = latestPerStudent.get(f.student.id);
          if (!cur || f.created_at > cur.created_at) latestPerStudent.set(f.student.id, f);
        }
        const upcoming = [...latestPerStudent.values()]
          .filter((f) => f.next_review_date !== null && f.next_review_date >= today && f.next_review_date <= horizon && activeIds.has(f.student.id))
          .sort((a, b) => (a.next_review_date as string).localeCompare(b.next_review_date as string));
        const byStudent = new Map<string, Alert[]>();
        for (const a of open) byStudent.set(a.student.id, [...(byStudent.get(a.student.id) ?? []), a]);
        const cases = [...byStudent.values()]
          .sort((x, y) => y.length - x.length || x[0].student.last_name.localeCompare(y[0].student.last_name))
          .slice(0, 3)
          .map((list): CaseRow => {
            const top = [...list].sort((p, q) => (severityOf(q) === 'Alta' ? 1 : 0) - (severityOf(p) === 'Alta' ? 1 : 0))[0];
            return { student: top.student, groupId: top.group.id, label: caseLabel(top), tone: severityOf(top) === 'Alta' ? 'danger' : 'warning' };
          });
        return {
          students: active.length,
          groupCodes: [...new Set(active.map((r) => r.groupCode))],
          openAlerts: open.length,
          highAlerts: open.filter((a) => severityOf(a) === 'Alta').length,
          pendingJustifications: pending.filter((j) => activeIds.has(j.student.id)).length,
          upcomingCount: upcoming.length,
          cases,
          upcoming: upcoming.slice(0, 3).map((f) => ({ student: f.student, groupId: f.group.id, date: f.next_review_date as string })),
        };
      }),
    );
  }
}
