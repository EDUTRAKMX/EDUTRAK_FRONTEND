import { categoryOf } from '../analytics-calc';
import { alertKeyOf, evaluateGroup } from '../alert-rules';
import { buildSeed } from './academic.seed';
import { MOCK_ACCOUNTS } from './users.fixture';

/**
 * Auditoría de integridad de la semilla del mock (Fase 7): referencias válidas, reglas académicas y coherencia entre colecciones.
 * No sustituye la suite de pruebas unitarias del responsable de testing; es una red de seguridad para que la semilla (compartida por
 * los cuatro roles) no se degrade.
 */
describe('semilla del mock (integridad)', () => {
  const seed = buildSeed();
  const ids = <T extends { id: string }>(xs: readonly T[]): Set<string> => new Set(xs.map((x) => x.id));
  const unique = (xs: readonly { id: string }[]): boolean => ids(xs).size === xs.length;

  it('identificadores únicos en cada colección', () => {
    for (const c of [seed.terms, seed.groups, seed.enrollments, seed.assignments, seed.subjectEnrollments, seed.schedules, seed.grades, seed.sessions, seed.records, seed.justifications, seed.alerts, seed.followUps, seed.students, seed.teachers, seed.tutors]) {
      expect(unique(c)).toBe(true);
    }
  });

  it('las cuentas demo corresponden a personas existentes del directorio', () => {
    const people = new Map([...seed.students, ...seed.teachers, ...seed.tutors].map((p) => [p.id, p]));
    for (const a of MOCK_ACCOUNTS.filter((x) => !x.user.roles.includes('DIRECTOR') && !x.user.roles.includes('ADMIN'))) {
      expect(people.get(a.user.id)?.institutional_number).toBe(a.user.institutional_number);
    }
  });

  it('grupos, inscripciones, asignaciones y horarios sin referencias huérfanas', () => {
    const groups = ids(seed.groups); const students = ids(seed.students); const teachers = ids(seed.teachers); const tutors = ids(seed.tutors); const subjects = ids(seed.subjects);
    expect(seed.groups.every((g) => g.tutor_id === null || tutors.has(g.tutor_id))).toBe(true);
    expect(seed.enrollments.every((e) => groups.has(e.group_id) && students.has(e.student_id))).toBe(true);
    expect(seed.assignments.every((a) => groups.has(a.group_id) && teachers.has(a.teacher_id) && subjects.has(a.subject_id))).toBe(true);
    const asg = ids(seed.assignments);
    expect(seed.schedules.every((s) => asg.has(s.teaching_assignment_id))).toBe(true);
    const se = seed.subjectEnrollments;
    expect(se.every((x) => asg.has(x.teaching_assignment_id) && students.has(x.student_id))).toBe(true);
  });

  it('no hay franjas solapadas dentro de una misma asignación, de un mismo grupo ni de un mismo docente', () => {
    const asg = new Map(seed.assignments.map((a) => [a.id, a]));
    const overlap = (a: { day_of_week: number; start_time: string; end_time: string }, b: typeof a) => a.day_of_week === b.day_of_week && a.start_time < b.end_time && b.start_time < a.end_time;
    const conflicts: string[] = [];
    seed.schedules.forEach((a, i) => {
      for (const b of seed.schedules.slice(i + 1)) {
        const x = asg.get(a.teaching_assignment_id)!; const y = asg.get(b.teaching_assignment_id)!;
        const sameTerm = true;
        if (sameTerm && overlap(a, b) && (x.id === y.id || x.group_id === y.group_id || x.teacher_id === y.teacher_id)) conflicts.push(`${a.id}/${b.id}`);
      }
    });
    expect(conflicts).toEqual([]);
  });

  it('calificaciones: rango 0–100, máximo 2 decimales, categoría coherente y unidad de la materia correcta', () => {
    const units = new Map(seed.units.map((u) => [u.id, u]));
    const se = new Map(seed.subjectEnrollments.map((x) => [x.id, x]));
    const asg = new Map(seed.assignments.map((a) => [a.id, a]));
    for (const g of seed.grades) {
      expect(g.score).toBeGreaterThanOrEqual(0);
      expect(g.score).toBeLessThanOrEqual(100);
      expect(Math.abs(Math.round(g.score * 100) - g.score * 100)).toBeLessThan(1e-9);
      expect(g.category).toBe(categoryOf(g.score));
      expect(units.get(g.subject_unit_id)?.subject_id).toBe(asg.get(se.get(g.subject_enrollment_id)!.teaching_assignment_id)!.subject_id);
    }
    const keys = seed.grades.map((g) => `${g.subject_enrollment_id}|${g.subject_unit_id}`);
    expect(new Set(keys).size).toBe(keys.length); // una calificación por (inscripción, unidad)
  });

  it('asistencia: registros de sesiones válidas, de la asignación correcta y sin duplicados', () => {
    const sessions = new Map(seed.sessions.map((s) => [s.id, s]));
    const se = new Map(seed.subjectEnrollments.map((x) => [x.id, x]));
    for (const r of seed.records) {
      const s = sessions.get(r.attendance_session_id);
      expect(s).toBeDefined();
      expect(se.get(r.subject_enrollment_id)?.teaching_assignment_id).toBe(s!.teaching_assignment_id);
      expect(['PRESENT', 'LATE', 'ABSENT', 'JUSTIFIED']).toContain(r.status);
    }
    const keys = seed.records.map((r) => `${r.attendance_session_id}|${r.subject_enrollment_id}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(seed.sessions.filter((s) => s.status === 'CLOSED').every((s) => s.closed_at !== null)).toBe(true);
  });

  it('justificantes: asociados a un registro real y coherentes con su estado', () => {
    const rec = new Map(seed.records.map((r) => [r.id, r]));
    for (const j of seed.justifications) {
      const r = rec.get(j.attendance_record_id);
      expect(r).toBeDefined();
      expect(j.status === 'JUSTIFIED' ? r!.status === 'JUSTIFIED' : r!.status === 'ABSENT' || r!.status === 'JUSTIFIED').toBe(true);
      if (j.status === 'PENDING_TUTOR') expect(j.awaiting_stage).toBe('TUTOR');
      if (j.status === 'PENDING_TEACHER') expect(j.awaiting_stage).toBe('TEACHER');
      if (['TUTOR_REJECTED', 'TEACHER_REJECTED', 'JUSTIFIED'].includes(j.status)) expect(j.awaiting_stage).toBeNull();
    }
    // una falta no puede tener dos solicitudes abiertas o aprobadas a la vez
    const active = seed.justifications.filter((j) => !['TUTOR_REJECTED', 'TEACHER_REJECTED'].includes(j.status)).map((j) => j.attendance_record_id);
    expect(new Set(active).size).toBe(active.length);
  });

  it('seguimientos: alumno inscrito en el grupo, autor = tutor del grupo y fecha no futura', () => {
    const groups = new Map(seed.groups.map((g) => [g.id, g]));
    for (const f of seed.followUps) {
      const g = groups.get(f.group.id)!;
      expect(seed.enrollments.some((e) => e.group_id === g.id && e.student_id === f.student.id)).toBe(true);
      expect(f.author.id).toBe(g.tutor_id);
      expect(f.followup_date <= '2026-11-30').toBe(true);
    }
  });

  it('las alertas persistidas se corresponden con las reglas (mismas condiciones, mensaje con cifras y umbral)', () => {
    const active = seed.groups.filter((g) => seed.terms.find((t) => t.id === g.academic_term_id)?.status === 'active');
    const expected = new Set(active.flatMap((g) => evaluateGroup(seed as never, g.id).map((c) => `${c.student.id}|${c.rule}|${c.key}`)));
    const actual = new Set(seed.alerts.map((a) => alertKeyOf(a)));
    expect(actual).toEqual(expected);
    for (const a of seed.alerts) expect(a.message.length).toBeGreaterThan(20);
  });
});
