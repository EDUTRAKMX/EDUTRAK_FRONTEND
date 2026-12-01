import { APP_ENV } from '../../core/config/app-config';
import { Injectable, inject } from '@angular/core';
import { Observable, forkJoin, map } from 'rxjs';
import { SessionStore } from '../../core/auth/session.store';
import { GRADES_REPOSITORY } from '../../core/data/grades.repository';
import { GROUP_REPOSITORY } from '../../core/data/group.repository';
import { JUSTIFICATION_REPOSITORY } from '../../core/data/justification.repository';
import { SCHEDULE_REPOSITORY } from '../../core/data/schedule.repository';
import { STUDENT_ATTENDANCE_REPOSITORY } from '../../core/data/student-attendance.repository';
import { TERM_REPOSITORY } from '../../core/data/term.repository';
import { ScheduleDetail } from '../../shared/models/academic.model';
import { AttendanceStatus, StudentAttendanceHistory } from '../../shared/models/attendance.model';
import { StudentGradesSheet, StudentSubjectGrades } from '../../shared/models/grades.model';
import { Justification } from '../../shared/models/justification.model';
import { attendancePct, round2 } from '../../shared/utils/attendance';
import { toIsoDate } from '../../shared/utils/date-utils';
import { dayOfWeekOf, toMinutes } from '../../shared/utils/schedule-utils';

export type ClassState = 'past' | 'current' | 'next' | 'later';
export interface TodayClass {
  readonly id: string;
  readonly subject: string;
  readonly start: string;
  readonly end: string;
  readonly minutes: number;
  readonly classroom: string | null;
  readonly state: ClassState;
  readonly startsInMin: number | null;
}
export interface Notice {
  readonly title: string;
  readonly detail: string;
  readonly link: string;
  readonly tone: 'warning' | 'danger' | 'info';
}
export interface StudentDashboard {
  readonly groupCode: string;
  readonly termName: string;
  /** SIMULADOS (sin contrato): promedio de las calificaciones capturadas y variación entre las dos últimas unidades. */
  readonly average: number | null;
  readonly averageDelta: number | null;
  /** Contrato: asistencia ajustada por justificantes; `null` sin denominador. */
  readonly attendancePct: number | null;
  readonly absences: number;
  readonly eligibleAbsences: number;
  readonly subjects: number;
  /** `null` con el backend real: «al corriente» no tiene definición institucional. */
  readonly subjectsOnTrack: number | null;
  readonly pendingJustifications: number;
  readonly pendingLabel: string;
  readonly classes: readonly TodayClass[];
  readonly totalMinutes: number;
  readonly notices: readonly Notice[];
}

/** Promedio simulado de unas calificaciones (1 decimal) o `null` sin capturas. */
export function averageOf(scores: readonly number[]): number | null {
  return scores.length ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10 : null;
}

/** ¿Tiene la falta una solicitud abierta o aprobada? (las rechazadas permiten solicitar de nuevo, como el backend). */
export function hasActiveRequest(recordId: string, justifications: readonly Justification[]): boolean {
  return justifications.some((j) => j.attendance_record_id === recordId && j.status !== 'TUTOR_REJECTED' && j.status !== 'TEACHER_REJECTED');
}

/**
 * Reúne los repositorios compartidos para las pantallas del Alumno. El alumno autenticado es SIEMPRE el consultado: el id sale
 * de la sesión (nunca de la URL) y cada repositorio vuelve a comprobarlo (403 ante otro id). No calcula indicadores propios
 * salvo los simulados indicados (promedio, variación, «al corriente»).
 */
@Injectable({ providedIn: 'root' })
export class StudentDataService {
  private readonly session = inject(SessionStore);
  private readonly grades = inject(GRADES_REPOSITORY);
  private readonly attendance = inject(STUDENT_ATTENDANCE_REPOSITORY);
  private readonly justifications = inject(JUSTIFICATION_REPOSITORY);
  private readonly schedules = inject(SCHEDULE_REPOSITORY);
  private readonly groups = inject(GROUP_REPOSITORY);
  private readonly terms = inject(TERM_REPOSITORY);
  /** Indicadores derivados en el navegador (solo demostración). */
  private readonly derived = inject(APP_ENV).dataSource !== 'http';

  get studentId(): string {
    return this.session.user()?.id ?? '';
  }

  sheet(): Observable<StudentGradesSheet> {
    return this.grades.studentGrades(this.studentId);
  }
  history(): Observable<StudentAttendanceHistory> {
    return this.attendance.history(this.studentId);
  }
  requests(): Observable<readonly Justification[]> {
    return this.justifications.list();
  }

  dashboard(): Observable<StudentDashboard> {
    return forkJoin({
      sheet: this.sheet(), history: this.history(), requests: this.requests(), slots: this.schedules.list(), assignments: this.groups.listAllAssignments(), terms: this.terms.list(),
    }).pipe(
      map(({ sheet, history, requests, slots, assignments, terms }) => {
        // El backend permite varios periodos activos: se consideran TODOS (no se oculta ninguna materia válida). La etiqueta muestra el
        // más reciente (la lista llega ordenada) y, si hay más de uno, cuántos son.
        const activeTerms = terms.filter((t) => t.status === 'active');
        const activeIds = new Set(activeTerms.map((t) => t.id));
        const term = activeTerms[0] ?? null;
        const subjects = sheet.data.filter((s) => activeIds.has(s.academic_term.id) && s.status === 'ACTIVE');
        const att = history.data.filter((h) => activeIds.has(h.academic_term.id));
        const scores = subjects.flatMap((s) => s.units.flatMap((u) => (u.grade ? [u.grade.score] : [])));
        const perUnit = new Map<number, number[]>();
        for (const s of subjects) for (const u of s.units) if (u.grade) perUnit.set(u.unit_number, [...(perUnit.get(u.unit_number) ?? []), u.grade.score]);
        const units = [...perUnit.keys()].sort((a, b) => a - b);
        const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
        const delta = units.length >= 2 ? round2(mean(perUnit.get(units.at(-1) as number) as number[]) - mean(perUnit.get(units.at(-2) as number) as number[])) : null;
        const counts = att.reduce((c, h) => ({ p: c.p + h.attendance.present, l: c.l + h.attendance.late, a: c.a + h.attendance.absent }), { p: 0, l: 0, a: 0 });
        const records = att.flatMap((h) => h.records.map((r) => ({ ...r, subject: h.subject.name })));
        const absent = records.filter((r) => r.status === 'ABSENT');
        const eligible = absent.filter((r) => !hasActiveRequest(r.id, requests)).length;
        const pending = requests.filter((j) => j.status === 'PENDING_TUTOR' || j.status === 'PENDING_TEACHER');
        const onlyTutor = pending.length > 0 && pending.every((j) => j.status === 'PENDING_TUTOR');
        const now = new Date();
        const classes = this.today(slots, new Set(assignments.map((a) => a.id)), now);
        return {
          groupCode: sheet.data[0]?.group_code ?? '', termName: activeTerms.length > 1 ? `${activeTerms.length} periodos activos` : (term?.name ?? ''),
          // Promedio, variación y «al corriente» NO tienen definición institucional: con el backend real no se muestran (solo la categoría por unidad que calcula el backend).
          average: this.derived ? averageOf(scores) : null, averageDelta: this.derived ? delta : null,
          attendancePct: attendancePct(counts.p, counts.l, counts.a), absences: counts.a, eligibleAbsences: eligible,
          subjects: subjects.length, subjectsOnTrack: this.derived ? subjects.filter((s) => !s.units.some((u) => u.grade?.category === 'NA')).length : null,
          pendingJustifications: pending.length, pendingLabel: pending.length === 0 ? 'Sin solicitudes en revisión' : onlyTutor ? 'Pendiente por tutor' : 'En revisión',
          classes, totalMinutes: classes.reduce((n, c) => n + c.minutes, 0),
          notices: this.notices(att, absent.length, eligible, requests),
        };
      }),
    );
  }

  private today(slots: readonly ScheduleDetail[], visible: ReadonlySet<string>, now: Date): TodayClass[] {
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const todays = slots.filter((s) => s.day_of_week === dayOfWeekOf(now) && visible.has(s.teaching_assignment_id)).sort((a, b) => a.start_time.localeCompare(b.start_time));
    const next = todays.find((s) => toMinutes(s.start_time) > nowMin);
    return todays.map((s) => {
      const start = toMinutes(s.start_time);
      const end = toMinutes(s.end_time);
      const state: ClassState = end <= nowMin ? 'past' : start <= nowMin ? 'current' : s === next ? 'next' : 'later';
      return { id: s.id, subject: s.subject_name, start: s.start_time, end: s.end_time, minutes: end - start, classroom: s.classroom, state, startsInMin: state === 'next' ? start - nowMin : null };
    });
  }

  /** «Avisos relevantes»: derivados SOLO de los datos propios (las alertas de Analytics no son visibles para el alumno). */
  private notices(att: StudentAttendanceHistory['data'], absent: number, eligible: number, requests: readonly Justification[]): Notice[] {
    const out: Notice[] = [];
    const low = att.map((h) => ({ h, pct: h.attendance.attendance_pct })).filter((x) => x.pct !== null && x.pct < 80).sort((a, b) => (a.pct as number) - (b.pct as number))[0];
    if (low) out.push({ title: 'Asistencia baja', detail: `Tu asistencia en ${low.h.subject.name} es de ${Math.round(low.pct as number)}%.`, link: '/alumno/asistencia', tone: 'warning' });
    if (eligible > 0) out.push({ title: `${eligible} ${eligible === 1 ? 'falta' : 'faltas'} sin justificante`, detail: absent > eligible ? 'Puedes solicitar un justificante desde Asistencia.' : 'Solicítalo desde Asistencia.', link: '/alumno/asistencia', tone: 'danger' });
    const review = requests.filter((j) => j.status === 'PENDING_TUTOR' || j.status === 'PENDING_TEACHER').length;
    if (review > 0) out.push({ title: 'Justificación en revisión', detail: `${review} ${review === 1 ? 'solicitud espera' : 'solicitudes esperan'} respuesta.`, link: '/alumno/justificantes', tone: 'info' });
    const rejected = requests.filter((j) => j.status === 'TUTOR_REJECTED' || j.status === 'TEACHER_REJECTED').length;
    if (rejected > 0) out.push({ title: 'Justificación rechazada', detail: 'Revisa el comentario y, si procede, solicita de nuevo.', link: '/alumno/justificantes', tone: 'danger' });
    return out;
  }
}

export type { AttendanceStatus, StudentSubjectGrades };
export const todayIso = (): string => toIsoDate(new Date());
