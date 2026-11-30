import { Group, ScheduleDetail, TeachingAssignment, Term } from '../../../shared/models/academic.model';
import { AssignmentAttendanceSummary } from '../../../shared/models/attendance.model';
import { attendancePct } from '../../../shared/utils/attendance';
import { DAY_SHORT, dayOfWeekOf, time12, toMinutes } from '../../../shared/utils/schedule-utils';

export interface AssignmentCardVm {
  readonly id: string;
  readonly groupId: string;
  readonly group: string;
  readonly subject: string;
  readonly termId: string;
  readonly termName: string;
  readonly termActive: boolean;
  readonly students: number;
  readonly slots: readonly { readonly day: number; readonly start: string; readonly end: string }[];
  /** "Hoy 5:00 pm", "Mañana 7:00 pm", "Mié 5:00 pm"… (la siguiente clase de esta materia). */
  readonly nextLabel: string | null;
  /** Asistencia ajustada del grupo en esta materia, o null sin registros. */
  readonly attendancePct: number | null;
  readonly color: number;
}

/** "5:00 pm" → "5:00pm" (formato compacto de los chips de horario de Figma). */
export function compactTime(time: string): string {
  return time12(time).replace(' ', '');
}

/** Siguiente ocurrencia (desde `now`) de alguna de las franjas. */
export function nextOccurrence(slots: readonly { day: number; start: string }[], now: Date): string | null {
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const today = dayOfWeekOf(now);
  let best: { offset: number; start: string } | null = null;
  for (const s of slots) {
    let offset = (s.day - today + 7) % 7;
    if (offset === 0 && toMinutes(s.start) <= nowMin) offset = 7;
    if (!best || offset < best.offset || (offset === best.offset && s.start < best.start)) best = { offset, start: s.start };
  }
  if (!best) return null;
  const prefix = best.offset === 0 ? 'Hoy' : best.offset === 1 ? 'Mañana' : DAY_SHORT[(today - 1 + best.offset) % 7];
  return `${prefix} ${time12(best.start)}`;
}

export function buildAssignmentCards(
  assignments: readonly TeachingAssignment[],
  groups: readonly Group[],
  terms: readonly Term[],
  schedules: readonly ScheduleDetail[],
  summaries: ReadonlyMap<string, AssignmentAttendanceSummary>,
  now: Date,
): AssignmentCardVm[] {
  const groupById = new Map(groups.map((g) => [g.id, g]));
  const termById = new Map(terms.map((t) => [t.id, t]));
  return assignments.map((a, i) => {
    const group = groupById.get(a.group_id);
    const term = group ? termById.get(group.academic_term_id) : undefined;
    const slots = schedules
      .filter((s) => s.teaching_assignment_id === a.id)
      .map((s) => ({ day: s.day_of_week, start: s.start_time, end: s.end_time }))
      .sort((x, y) => x.day - y.day || x.start.localeCompare(y.start));
    const summary = summaries.get(a.id);
    let present = 0;
    let late = 0;
    let absent = 0;
    for (const st of summary?.students ?? []) {
      present += st.attendance.present;
      late += st.attendance.late;
      absent += st.attendance.absent;
    }
    return {
      id: a.id,
      groupId: a.group_id,
      group: a.group_code,
      subject: a.subject_name,
      termId: group?.academic_term_id ?? '',
      termName: group?.academic_term_name ?? '',
      termActive: term?.status === 'active',
      students: summary?.students.length ?? 0,
      slots,
      nextLabel: term?.status === 'active' ? nextOccurrence(slots, now) : null,
      attendancePct: attendancePct(present, late, absent),
      color: i,
    };
  });
}
