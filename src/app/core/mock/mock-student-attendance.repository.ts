import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiError } from '../data/api-error';
import { StudentAttendanceRepository } from '../data/student-attendance.repository';
import { AttendanceRecord, StudentAttendanceHistory } from '../../shared/models/attendance.model';
import { attendancePct } from '../../shared/utils/attendance';
import { MockActor } from './mock-actor';
import { MockDatabase } from './mock-database';
import { mockCall } from './simulate-latency';

/**
 * Asistencia del alumno simulada con las reglas del módulo Attendance. Lee y escribe las MISMAS colecciones que el Profesor
 * (`records`, `sessions`, `qrTokens`), de modo que el check-in aparece al instante en la sesión del docente, en el Tutor y en
 * el Director. NO simula la red institucional (CIDR) ni la autenticidad real del token (solo comparar con el último emitido).
 */
@Injectable()
export class MockStudentAttendanceRepository implements StudentAttendanceRepository {
  private readonly db = inject(MockDatabase);
  private readonly actor = inject(MockActor);

  history(studentId: string): Observable<StudentAttendanceHistory> {
    return mockCall(() => {
      if (!this.db.students.some((s) => s.id === studentId)) throw new ApiError(404, 'student_not_found', 'student not found');
      this.assertCanRead(studentId);
      const closedIds = new Set(this.db.sessions.filter((s) => s.status === 'CLOSED').map((s) => s.id));
      const sessionById = new Map(this.db.sessions.map((s) => [s.id, s]));
      const data = this.db.subjectEnrollments
        .filter((se) => se.student_id === studentId)
        .map((se) => {
          const a = this.db.assignments.find((x) => x.id === se.teaching_assignment_id)!;
          const group = this.db.groups.find((g) => g.id === a.group_id)!;
          const records = this.db.records
            .filter((r) => r.subject_enrollment_id === se.id)
            .map((r) => ({ id: r.id, attendance_session_id: r.attendance_session_id, session_date: sessionById.get(r.attendance_session_id)?.session_date ?? '', status: r.status, method: r.method, recorded_at: r.recorded_at }))
            .sort((x, y) => y.session_date.localeCompare(x.session_date) || y.recorded_at.localeCompare(x.recorded_at));
          // Indicadores: solo registros de sesiones CERRADAS (los de una sesión abierta aún no son definitivos).
          const final = this.db.records.filter((r) => r.subject_enrollment_id === se.id && closedIds.has(r.attendance_session_id));
          const count = (st: string) => final.filter((r) => r.status === st).length;
          const present = count('PRESENT'); const late = count('LATE'); const absent = count('ABSENT'); const justified = count('JUSTIFIED');
          const latest = [...this.db.sessions.filter((s) => s.teaching_assignment_id === a.id)].sort((x, y) => y.opened_at.localeCompare(x.opened_at))[0];
          const perAbsence = latest?.lates_per_absence ?? null;
          const fromLates = perAbsence ? Math.floor(late / perAbsence) : 0;
          return {
            subject_enrollment_id: se.id, teaching_assignment_id: a.id, attempt_number: se.attempt_number,
            academic_term: { id: group.academic_term_id, name: group.academic_term_name }, group_code: a.group_code,
            subject: { id: a.subject_id, code: a.subject_code, name: a.subject_name },
            attendance: { present, late, absent, justified, attendance_pct: attendancePct(present, late, absent), absences_from_lates: fromLates, effective_absences: absent + fromLates },
            records,
          };
        });
      return { student_id: studentId, data };
    });
  }

  checkIn(sessionId: string, token: string): Observable<AttendanceRecord> {
    return mockCall(() => {
      if (!this.actor.isStudent) this.actor.forbidden();
      if (!token) throw new ApiError(422, 'qr_token_required', 'the QR token is required');
      // (La red institucional se valida aquí en el backend: el mock no la simula.)
      const session = this.db.sessions.find((s) => s.id === sessionId);
      if (!session) throw new ApiError(404, 'attendance_session_not_found', 'attendance session not found');
      if (session.status !== 'OPEN') throw new ApiError(409, 'session_closed', 'the attendance session is closed');
      const a = this.db.assignments.find((x) => x.id === session.teaching_assignment_id)!;
      const group = this.db.groups.find((g) => g.id === a.group_id);
      if (this.db.terms.find((t) => t.id === group?.academic_term_id)?.status === 'closed') throw new ApiError(409, 'term_closed', 'the academic term is closed');
      const current = this.db.qrTokens.get(sessionId);
      if (!current || current.token !== token) throw new ApiError(403, 'invalid_qr_token', 'the QR code is not valid');
      if (Date.now() >= current.expiresAt) throw new ApiError(403, 'qr_expired', 'the QR code has expired; scan the current one');
      const se = this.db.subjectEnrollments.find((x) => x.teaching_assignment_id === a.id && x.student_id === this.actor.userId);
      if (!se) throw new ApiError(403, 'not_enrolled', 'you are not enrolled in this teaching assignment');
      if (se.status !== 'ACTIVE') throw new ApiError(409, 'subject_enrollment_inactive', 'the subject enrollment is not active');
      if (this.db.records.some((r) => r.attendance_session_id === sessionId && r.subject_enrollment_id === se.id)) {
        throw new ApiError(409, 'attendance_already_registered', 'attendance is already registered for this student in this session');
      }
      const now = Date.now();
      // El estado lo decide el servidor con su reloj: PRESENT antes de opened_at + late_after_minutes, LATE después.
      const status = now < Date.parse(session.opened_at) + session.late_after_minutes * 60_000 ? 'PRESENT' : 'LATE';
      const record: AttendanceRecord = { id: this.db.newId(), attendance_session_id: sessionId, subject_enrollment_id: se.id, status, method: 'QR', recorded_at: new Date(now).toISOString(), recorded_by: this.actor.userId as string };
      this.db.records = [...this.db.records, record]; // se REEMPLAZA el arreglo (los hechos y las vistas dependen de la identidad)
      return record;
    });
  }

  /** STUDENT: solo el suyo (otro id → 403); TEACHER: intentos de sus asignaciones; TUTOR: sus grupos; DIRECTOR: cualquiera. */
  private assertCanRead(studentId: string): void {
    if (this.actor.isDirector) return;
    if (this.actor.userId === studentId && this.actor.isStudent) return;
    const visible = this.db.subjectEnrollments.some((se) => se.student_id === studentId && this.actor.canSeeAssignment(this.db.assignments.find((a) => a.id === se.teaching_assignment_id)!));
    if (!visible || this.actor.isStudentOnly) this.actor.forbidden();
  }
}
