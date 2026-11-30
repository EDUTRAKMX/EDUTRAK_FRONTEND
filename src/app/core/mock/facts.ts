import { SubjectEnrollment, TeachingAssignment } from '../../shared/models/academic.model';
import { AttendanceRecord, AttendanceSession } from '../../shared/models/attendance.model';
import { Grade, SubjectUnit } from '../../shared/models/grades.model';

export interface AttendanceCounts {
  readonly present: number;
  readonly late: number;
  readonly absent: number;
  readonly justified: number;
}

/**
 * Hechos por inscripción a materia (alumno × asignación) DERIVADOS de las entidades reales (calificaciones, sesiones y
 * registros). Es la base de los indicadores de Analytics: así lo que captura el Profesor se refleja en el Director.
 */
export interface SubjectEnrollmentFact {
  /** Id de la inscripción a la materia. */
  readonly id: string;
  readonly student_id: string;
  readonly group_id: string;
  readonly teaching_assignment_id: string;
  /** Calificaciones capturadas por unidad (orden por número de unidad). */
  readonly scores: readonly number[];
  readonly units_total: number;
  /** Asistencia de las últimas 8 sesiones cerradas de la asignación y de las 8 anteriores. */
  readonly recent: AttendanceCounts;
  readonly previous: AttendanceCounts;
  /**
   * Asistencia de TODAS las sesiones cerradas de la asignación (como Analytics del backend y como el resumen del Tutor y del Alumno).
   * Las ventanas `recent`/`previous` quedan solo para las comparaciones (variación de asistencia), no para los totales.
   */
  readonly all: AttendanceCounts;
}

export const WINDOW_SESSIONS = 8;

export interface FactsSource {
  readonly subjectEnrollments: readonly SubjectEnrollment[];
  readonly assignments: readonly TeachingAssignment[];
  readonly units: readonly SubjectUnit[];
  readonly grades: readonly Grade[];
  readonly sessions: readonly AttendanceSession[];
  readonly records: readonly AttendanceRecord[];
}

function emptyCounts(): { present: number; late: number; absent: number; justified: number } {
  return { present: 0, late: 0, absent: 0, justified: 0 };
}

/** Construye los hechos de las inscripciones ACTIVAS a partir del estado actual de la base. */
export function buildFacts(src: FactsSource): SubjectEnrollmentFact[] {
  const assignmentById = new Map(src.assignments.map((a) => [a.id, a]));
  const unitNumber = new Map(src.units.map((u) => [u.id, u.unit_number]));
  const unitsOfSubject = new Map<string, number>();
  for (const u of src.units) unitsOfSubject.set(u.subject_id, (unitsOfSubject.get(u.subject_id) ?? 0) + 1);

  const closedByAssignment = new Map<string, AttendanceSession[]>();
  for (const s of src.sessions) {
    if (s.status !== 'CLOSED') continue;
    const list = closedByAssignment.get(s.teaching_assignment_id) ?? [];
    list.push(s);
    closedByAssignment.set(s.teaching_assignment_id, list);
  }
  for (const list of closedByAssignment.values()) list.sort((a, b) => a.session_date.localeCompare(b.session_date) || a.opened_at.localeCompare(b.opened_at));

  const recordOf = new Map<string, AttendanceRecord>(); // `${seId}|${sessionId}`
  for (const r of src.records) recordOf.set(`${r.subject_enrollment_id}|${r.attendance_session_id}`, r);

  const gradesBySe = new Map<string, Grade[]>();
  for (const g of src.grades) {
    const list = gradesBySe.get(g.subject_enrollment_id) ?? [];
    list.push(g);
    gradesBySe.set(g.subject_enrollment_id, list);
  }

  const facts: SubjectEnrollmentFact[] = [];
  for (const se of src.subjectEnrollments) {
    if (se.status !== 'ACTIVE') continue;
    const assignment = assignmentById.get(se.teaching_assignment_id);
    if (!assignment) continue;
    const sessions = closedByAssignment.get(se.teaching_assignment_id) ?? [];
    const count = (window: readonly AttendanceSession[]): AttendanceCounts => {
      const c = emptyCounts();
      for (const s of window) {
        const r = recordOf.get(`${se.id}|${s.id}`);
        if (!r) continue;
        if (r.status === 'PRESENT') c.present++;
        else if (r.status === 'LATE') c.late++;
        else if (r.status === 'ABSENT') c.absent++;
        else c.justified++;
      }
      return c;
    };
    const recentWindow = sessions.slice(-WINDOW_SESSIONS);
    const previousWindow = sessions.slice(-2 * WINDOW_SESSIONS, -WINDOW_SESSIONS);
    const scores = (gradesBySe.get(se.id) ?? [])
      .sort((a, b) => (unitNumber.get(a.subject_unit_id) ?? 0) - (unitNumber.get(b.subject_unit_id) ?? 0))
      .map((g) => g.score);
    facts.push({
      id: se.id,
      student_id: se.student_id,
      group_id: assignment.group_id,
      teaching_assignment_id: se.teaching_assignment_id,
      scores,
      units_total: unitsOfSubject.get(assignment.subject_id) ?? 3,
      recent: count(recentWindow),
      previous: count(previousWindow),
      all: count(sessions),
    });
  }
  return facts;
}
