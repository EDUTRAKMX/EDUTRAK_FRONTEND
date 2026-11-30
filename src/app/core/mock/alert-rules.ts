import { Enrollment, Group, Person, SubjectEnrollment, TeachingAssignment, Term } from '../../shared/models/academic.model';
import { Alert, AlertRule } from '../../shared/models/analytics.model';
import { AttendanceRecord, AttendanceSession } from '../../shared/models/attendance.model';
import { Grade, SubjectUnit } from '../../shared/models/grades.model';
import { Justification } from '../../shared/models/justification.model';
import { categoryOf } from './analytics-calc';

/**
 * Reglas de alertas de riesgo académico, un reflejo del módulo Analytics del backend (`internal/analytics/domain/rules.go`).
 * Son EXPLICABLES y deterministas (sin predicción ni IA): cada alerta cita las cifras y el umbral aplicado. Los umbrales son
 * propuestas técnicas del MVP, no reglas institucionales. Solo cuentan hechos definitivos: calificaciones capturadas, registros
 * de sesiones CERRADAS y solicitudes enviadas. Un periodo sin dato nunca es 0 %.
 *
 * Esta es la ÚNICA implementación de las reglas en el frontend (semilla y «Actualizar alertas» la comparten).
 */
export const RULE_DESCRIPTIONS: Readonly<Record<AlertRule, string>> = {
  GRADE_NA_UNIT: 'A captured unit score is below 80.00 (category NA).',
  UNJUSTIFIED_ABSENCES: 'ABSENT records of closed sessions in one subject reach the configured threshold.',
  ATTENDANCE_DROP: 'The attendance rate of the last N closed sessions is at least the configured number of points below the N sessions before.',
  PENDING_JUSTIFICATIONS: 'The student has justification requests waiting for the Tutor or the Teacher.',
};

export interface AlertRules {
  /** UNJUSTIFIED_ABSENCES: registros ABSENT necesarios (≥ 1). */
  readonly absencesThreshold: number;
  /** ATTENDANCE_DROP: sesiones por ventana (≥ 1). */
  readonly trendWindow: number;
  /** ATTENDANCE_DROP: puntos porcentuales de caída (1–100). */
  readonly trendDropPoints: number;
}

export const DEFAULT_ALERT_RULES: AlertRules = { absencesThreshold: 3, trendWindow: 5, trendDropPoints: 20 };

export interface AlertSource {
  readonly terms: readonly Term[];
  readonly groups: readonly Group[];
  readonly enrollments: readonly Enrollment[];
  readonly assignments: readonly TeachingAssignment[];
  readonly subjectEnrollments: readonly SubjectEnrollment[];
  readonly units: readonly SubjectUnit[];
  readonly grades: readonly Grade[];
  readonly sessions: readonly AttendanceSession[];
  readonly records: readonly AttendanceRecord[];
  readonly justifications: readonly Justification[];
}

export interface AlertCandidate {
  readonly rule: AlertRule;
  readonly key: string;
  readonly student: Person;
  readonly subject: Alert['subject'];
  readonly message: string;
  readonly evidence: Readonly<Record<string, unknown>>;
}

/** Porcentaje en centésimas (8333 = 83.33 %), redondeo hacia arriba con enteros; `null` sin denominador. */
function hundredths(num: number, den: number): number | null {
  return den <= 0 ? null : Math.floor((num * 20000 + den) / (2 * den));
}
const fmt = (h: number): string => (h / 100).toFixed(2);
const day = (iso: string): string => iso.slice(0, 10);

interface Tally {
  present: number;
  late: number;
  absent: number;
  justified: number;
}
function tally(records: readonly AttendanceRecord[]): Tally {
  const t: Tally = { present: 0, late: 0, absent: 0, justified: 0 };
  for (const r of records) {
    if (r.status === 'PRESENT') t.present++;
    else if (r.status === 'LATE') t.late++;
    else if (r.status === 'ABSENT') t.absent++;
    else t.justified++;
  }
  return t;
}

/** Condiciones de alerta que se cumplen AHORA para el grupo (opcionalmente un solo alumno), en orden determinista. */
export function evaluateGroup(src: AlertSource, groupId: string, rules: AlertRules = DEFAULT_ALERT_RULES, onlyStudentId?: string): AlertCandidate[] {
  const group = src.groups.find((g) => g.id === groupId);
  if (!group) return [];
  const assignmentById = new Map(src.assignments.map((a) => [a.id, a]));
  const unitsBySubject = new Map<string, SubjectUnit[]>();
  for (const u of src.units) unitsBySubject.set(u.subject_id, [...(unitsBySubject.get(u.subject_id) ?? []), u]);
  const gradeOf = new Map(src.grades.map((g) => [`${g.subject_enrollment_id}|${g.subject_unit_id}`, g]));
  const closedOf = new Map<string, AttendanceSession[]>();
  for (const s of src.sessions) if (s.status === 'CLOSED') closedOf.set(s.teaching_assignment_id, [...(closedOf.get(s.teaching_assignment_id) ?? []), s]);
  for (const list of closedOf.values()) list.sort((a, b) => a.session_date.localeCompare(b.session_date) || a.opened_at.localeCompare(b.opened_at));
  const recordOf = new Map(src.records.map((r) => [`${r.subject_enrollment_id}|${r.attendance_session_id}`, r]));
  const requestsByRecord = new Map<string, Justification[]>();
  for (const j of src.justifications) requestsByRecord.set(j.attendance_record_id, [...(requestsByRecord.get(j.attendance_record_id) ?? []), j]);

  const out: AlertCandidate[] = [];
  const students = src.enrollments
    .filter((e) => e.group_id === groupId && e.status === 'ACTIVE' && (!onlyStudentId || e.student_id === onlyStudentId))
    .map((e) => e.student)
    .sort((a, b) => a.id.localeCompare(b.id));

  for (const student of students) {
    const ctxBase = { group_id: group.id, group_code: group.code, academic_term: group.academic_term_name };
    const subjects = src.subjectEnrollments
      .filter((se) => se.student_id === student.id && assignmentById.get(se.teaching_assignment_id)?.group_id === groupId)
      .map((se) => ({ se, a: assignmentById.get(se.teaching_assignment_id) as TeachingAssignment }))
      .sort((x, y) => x.a.subject_code.localeCompare(y.a.subject_code) || x.se.attempt_number - y.se.attempt_number);
    let pendingTutor = 0;
    let pendingTeacher = 0;
    let oldest: string | null = null;

    for (const { se, a } of subjects) {
      const sessions = closedOf.get(a.id) ?? [];
      const records = sessions.map((s) => recordOf.get(`${se.id}|${s.id}`)).filter((r): r is AttendanceRecord => !!r);
      const requests = records.flatMap((r) => requestsByRecord.get(r.id) ?? []);
      for (const q of requests) {
        if (q.status === 'PENDING_TUTOR') pendingTutor++;
        else if (q.status === 'PENDING_TEACHER') pendingTeacher++;
        else continue;
        if (oldest === null || q.created_at < oldest) oldest = q.created_at;
      }
      if (se.status !== 'ACTIVE') continue;
      const subject = { subject_enrollment_id: se.id, code: a.subject_code, name: a.subject_name };
      const ctx = { ...ctxBase, subject_enrollment_id: se.id, subject_code: a.subject_code, subject: a.subject_name, attempt_number: se.attempt_number };

      // A. unidades NA
      for (const u of (unitsBySubject.get(a.subject_id) ?? []).sort((x, y) => x.unit_number - y.unit_number)) {
        const g = gradeOf.get(`${se.id}|${u.id}`);
        if (!g || categoryOf(g.score) !== 'NA') continue;
        const score = g.score.toFixed(2);
        out.push({
          rule: 'GRADE_NA_UNIT', key: `unit:${se.id}:${u.id}`, student, subject,
          message: `El alumno tiene una calificación de ${score} (NA) en la Unidad ${u.unit_number} de ${a.subject_name}.`,
          evidence: { ...ctx, subject_unit_id: u.id, unit_number: u.unit_number, unit_name: u.name, score, category: 'NA' },
        });
      }

      const t = tally(records);
      const latesPerAbsence = sessions.at(-1)?.lates_per_absence ?? null;
      // B. faltas sin justificar
      if (t.absent >= rules.absencesThreshold) {
        const pendingRecords = new Set(requests.filter((q) => q.status === 'PENDING_TUTOR' || q.status === 'PENDING_TEACHER').map((q) => q.attendance_record_id));
        const considered = t.present + t.late + t.absent + t.justified;
        const evidence: Record<string, unknown> = {
          ...ctx, unjustified_absences: t.absent, threshold: rules.absencesThreshold, closed_session_records: considered,
          justified_absences: t.justified, lates: t.late, absences_with_pending_request: records.filter((r) => r.status === 'ABSENT' && pendingRecords.has(r.id)).length,
        };
        if (latesPerAbsence !== null) {
          evidence['lates_per_absence'] = latesPerAbsence;
          evidence['effective_absences'] = t.absent + Math.floor(t.late / latesPerAbsence);
        }
        out.push({
          rule: 'UNJUSTIFIED_ABSENCES', key: `absences:${se.id}`, student, subject,
          message: `El alumno acumula ${t.absent} ausencias sin justificar en ${a.subject_name} (umbral de la regla: ${rules.absencesThreshold}; sesiones cerradas consideradas: ${considered}).`,
          evidence,
        });
      }

      // C. descenso de asistencia (ventana reciente contra la anterior; exige 2×ventana registros y denominador en ambas)
      const w = rules.trendWindow;
      if (records.length >= 2 * w) {
        const recent = tally(records.slice(-w));
        const previous = tally(records.slice(-2 * w, -w));
        const rp = hundredths(recent.present + recent.late, recent.present + recent.late + recent.absent);
        const pp = hundredths(previous.present + previous.late, previous.present + previous.late + previous.absent);
        if (rp !== null && pp !== null && pp - rp >= rules.trendDropPoints * 100) {
          out.push({
            rule: 'ATTENDANCE_DROP', key: `drop:${se.id}`, student, subject,
            message: `En ${a.subject_name}, la asistencia fue ${fmt(rp)}% en las últimas ${w} sesiones cerradas y ${fmt(pp)}% en las ${w} anteriores (descenso de ${fmt(pp - rp)} puntos).`,
            evidence: {
              ...ctx, window_sessions: w, threshold_points: rules.trendDropPoints, recent_pct: fmt(rp), previous_pct: fmt(pp), drop_points: fmt(pp - rp),
              recent: { ...recent }, previous: { ...previous },
            },
          });
        }
      }
    }

    // D. solicitudes de justificación pendientes (una alerta por alumno y grupo)
    if (pendingTutor + pendingTeacher > 0 && oldest) {
      out.push({
        rule: 'PENDING_JUSTIFICATIONS', key: `pending:${group.id}`, student, subject: null,
        message: `El alumno tiene ${pendingTutor} solicitudes de justificación pendientes del Tutor y ${pendingTeacher} pendientes del Profesor; la más antigua se registró el ${day(oldest)}.`,
        evidence: { ...ctxBase, pending_tutor: pendingTutor, pending_teacher: pendingTeacher, oldest_pending_request_date: day(oldest) },
      });
    }
  }
  return out;
}

/** Identificador de la condición de una alerta persistida: el mismo hecho produce siempre la misma clave (idempotencia). */
export function alertKeyOf(a: Alert): string {
  const se = a.subject?.subject_enrollment_id ?? '';
  switch (a.rule) {
    case 'GRADE_NA_UNIT': return `${a.student.id}|${a.rule}|unit:${se}:${String(a.evidence['subject_unit_id'])}`;
    case 'UNJUSTIFIED_ABSENCES': return `${a.student.id}|${a.rule}|absences:${se}`;
    case 'ATTENDANCE_DROP': return `${a.student.id}|${a.rule}|drop:${se}`;
    default: return `${a.student.id}|${a.rule}|pending:${a.group.id}`;
  }
}
const keyOfCandidate = (c: AlertCandidate): string => `${c.student.id}|${c.rule}|${c.key}`;

export interface RecalcOutcome {
  readonly alerts: Alert[];
  readonly created: number;
  readonly updated: number;
  readonly resolved: number;
  readonly unchanged: number;
}

/**
 * Reevaluación bajo demanda (igual que `POST /api/analytics/alerts/recalculate`): una condición vigente sin alerta sin
 * resolver la CREA (OPEN); si ya existe la conserva (una ACKNOWLEDGED sigue así) y solo refresca mensaje y evidencia si
 * cambiaron; una alerta sin resolver cuya condición ya no se cumple pasa a RESOLVED. Idempotente. No toca las ya resueltas.
 */
export function reconcileAlerts(
  existing: readonly Alert[], candidates: readonly AlertCandidate[], group: Group, term: Term | undefined, onlyStudentId: string | undefined,
  now: string, newId: () => string,
): RecalcOutcome {
  const inScope = (a: Alert) => a.group.id === group.id && (!onlyStudentId || a.student.id === onlyStudentId);
  const unresolved = new Map(existing.filter((a) => inScope(a) && a.status !== 'RESOLVED').map((a) => [alertKeyOf(a), a]));
  const desired = new Map(candidates.map((c) => [keyOfCandidate(c), c]));
  let created = 0;
  let updated = 0;
  let resolved = 0;
  let unchanged = 0;
  const next: Alert[] = [];
  for (const a of existing) {
    if (!inScope(a) || a.status === 'RESOLVED') { next.push(a); continue; }
    const k = alertKeyOf(a);
    const c = desired.get(k);
    if (!c) { next.push({ ...a, status: 'RESOLVED', resolved_at: now, updated_at: now, evaluated_at: now }); resolved++;  continue; }
    if (a.message !== c.message || JSON.stringify(a.evidence) !== JSON.stringify(c.evidence)) {
      next.push({ ...a, message: c.message, evidence: c.evidence, updated_at: now, evaluated_at: now }); updated++;
    } else { next.push({ ...a, evaluated_at: now }); unchanged++; }
  }
  for (const [k, c] of desired) {
    if (unresolved.has(k)) continue;
    next.push({
      id: newId(), rule: c.rule, rule_description: RULE_DESCRIPTIONS[c.rule], status: 'OPEN', message: c.message, evidence: c.evidence,
      student: c.student, group: { id: group.id, code: group.code }, academic_term: { id: group.academic_term_id, name: term?.name ?? group.academic_term_name },
      subject: c.subject, created_at: now, updated_at: now, evaluated_at: now, resolved_at: null,
    });
    created++;
  }
  return { alerts: next, created, updated, resolved, unchanged };
}
