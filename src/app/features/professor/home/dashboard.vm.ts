import { ScheduleDetail, TeachingAssignment } from '../../../shared/models/academic.model';
import { AssignmentAttendanceSummary } from '../../../shared/models/attendance.model';
import { AssignmentGradeTable } from '../../../shared/models/grades.model';
import { dayOfWeekOf, toMinutes } from '../../../shared/utils/schedule-utils';
import { toIsoDate } from '../../../shared/utils/date-utils';

export type ClassState = 'past' | 'current' | 'next' | 'later';

export interface TodayClass {
  readonly assignmentId: string;
  readonly scheduleId: string;
  readonly group: string;
  readonly subject: string;
  readonly start: string;
  readonly end: string;
  readonly minutes: number;
  readonly students: number;
  readonly state: ClassState;
  /** Minutos que faltan para que empiece (solo la siguiente clase). */
  readonly startsInMin: number | null;
  /** Ya existe una sesión de asistencia de hoy para esta asignación. */
  readonly hasSession: boolean;
}

export interface PendingItem {
  readonly kind: 'grades' | 'justifications' | 'attendance';
  readonly title: string;
  readonly detail: string;
  readonly link: readonly string[];
}

export interface ProfessorDashboardVm {
  readonly classes: readonly TodayClass[];
  readonly totalMinutes: number;
  /** Clase en curso o, si no hay, la siguiente (destino de "Iniciar asistencia"). */
  readonly focus: TodayClass | null;
  readonly nextStart: string | null;
  readonly attendancePending: { readonly count: number; readonly firstGroup: string | null };
  readonly gradesPending: number;
  readonly justifications: number;
  readonly openSessionId: string | null;
  readonly pending: readonly PendingItem[];
}

export interface ProfessorDashboardSource {
  readonly assignments: readonly TeachingAssignment[];
  readonly schedules: readonly ScheduleDetail[];
  readonly summaries: ReadonlyMap<string, AssignmentAttendanceSummary>;
  readonly gradeTables: ReadonlyMap<string, AssignmentGradeTable>;
  readonly pendingJustifications: number;
  /** Solo asignaciones del periodo activo cuentan para "pendientes". */
  readonly activeAssignmentIds: ReadonlySet<string>;
}

/** Calcula el dashboard del Profesor a partir de los datos compartidos. `now` se inyecta para poder probarlo. */
export function buildProfessorDashboard(src: ProfessorDashboardSource, now: Date): ProfessorDashboardVm {
  const today = toIsoDate(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const day = dayOfWeekOf(now);
  const assignmentOf = new Map(src.assignments.map((a) => [a.id, a]));

  const todays = src.schedules
    .filter((s) => s.day_of_week === day && src.activeAssignmentIds.has(s.teaching_assignment_id))
    .sort((a, b) => a.start_time.localeCompare(b.start_time));
  const next = todays.find((s) => toMinutes(s.start_time) > nowMin && !(toMinutes(s.start_time) <= nowMin));
  const classes: TodayClass[] = todays.map((s) => {
    const start = toMinutes(s.start_time);
    const end = toMinutes(s.end_time);
    const state: ClassState = end <= nowMin ? 'past' : start <= nowMin ? 'current' : s === next ? 'next' : 'later';
    const summary = src.summaries.get(s.teaching_assignment_id);
    return {
      assignmentId: s.teaching_assignment_id,
      scheduleId: s.id,
      group: s.group_code,
      subject: s.subject_name,
      start: s.start_time,
      end: s.end_time,
      minutes: end - start,
      students: summary?.students.length ?? 0,
      state,
      startsInMin: state === 'next' ? start - nowMin : null,
      hasSession: !!summary?.sessions.some((x) => x.session_date === today),
    };
  });

  const pendingAttendance = classes.filter((c) => !c.hasSession);
  let gradesPending = 0;
  let firstGrades: PendingItem | null = null;
  for (const a of src.assignments) {
    if (!src.activeAssignmentIds.has(a.id)) continue;
    const table = src.gradeTables.get(a.id);
    if (!table) continue;
    for (const unit of table.units) {
      const missing = table.students.some((row) => row.units.find((u) => u.subject_unit_id === unit.id)?.grade === null);
      if (!missing) continue;
      gradesPending++;
      firstGrades ??= { kind: 'grades', title: `Captura Unidad ${unit.unit_number}`, detail: `${a.subject_name} - unidad ${unit.unit_number}`, link: ['/profesor/calificaciones', a.id] };
    }
  }

  let openSessionId: string | null = null;
  let openItem: PendingItem | null = null;
  for (const [id, summary] of src.summaries) {
    const open = summary.sessions.find((s) => s.status === 'OPEN');
    if (open && src.activeAssignmentIds.has(id)) {
      openSessionId = open.id;
      openItem = { kind: 'attendance', title: `Cerrar asistencia ${assignmentOf.get(id)?.group_code ?? ''}`, detail: 'Quedó abierta', link: ['/profesor/asistencia', open.id] };
      break;
    }
  }

  const pending: PendingItem[] = [];
  if (firstGrades) pending.push(firstGrades);
  if (src.pendingJustifications > 0) {
    pending.push({
      kind: 'justifications',
      title: `Revisar ${src.pendingJustifications} ${src.pendingJustifications === 1 ? 'solicitud' : 'solicitudes'} de justificantes`,
      detail: 'Aprobados por el tutor',
      link: ['/profesor/justificantes'],
    });
  }
  if (openItem) pending.push(openItem);

  return {
    classes,
    totalMinutes: classes.reduce((sum, c) => sum + c.minutes, 0),
    focus: classes.find((c) => c.state === 'current') ?? classes.find((c) => c.state === 'next') ?? null,
    nextStart: next?.start_time ?? null,
    attendancePending: { count: pendingAttendance.length, firstGroup: pendingAttendance[0]?.group ?? null },
    gradesPending,
    justifications: src.pendingJustifications,
    openSessionId,
    pending,
  };
}
