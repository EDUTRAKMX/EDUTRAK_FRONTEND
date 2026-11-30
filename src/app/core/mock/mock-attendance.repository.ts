import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { AttendanceDemoTools, AttendanceRepository } from '../data/attendance.repository';
import { ApiError } from '../data/api-error';
import {
  AssignmentAttendanceSummary,
  AttendanceCountsDto,
  AttendanceRecord,
  AttendanceSession,
  AttendanceStatus,
  CloseSessionResult,
  ManualAttendanceStatus,
  OpenSessionRequest,
  QrToken,
  SessionDetail,
} from '../../shared/models/attendance.model';
import { TeachingAssignment } from '../../shared/models/academic.model';
import { attendancePct } from '../../shared/utils/attendance';
import { toIsoDate } from '../../shared/utils/date-utils';
import { MockActor } from './mock-actor';
import { MockDatabase } from './mock-database';
import { mockCall } from './simulate-latency';

/** Vigencia del token QR (`QR_TOKEN_TTL` del backend: 30 s). */
export const QR_TTL_MS = 30_000;
const MANUAL: readonly string[] = ['PRESENT', 'LATE', 'ABSENT'];

function countsOf(records: readonly AttendanceRecord[]): AttendanceCountsDto {
  const c = { present: 0, late: 0, absent: 0, justified: 0 };
  for (const r of records) {
    if (r.status === 'PRESENT') c.present++;
    else if (r.status === 'LATE') c.late++;
    else if (r.status === 'ABSENT') c.absent++;
    else c.justified++;
  }
  return c;
}

/** Token de 256 bits en base64url (como el backend). SIMULADO: no es una credencial real. */
function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Asistencia simulada con las reglas del módulo Attendance del backend. Escribe en `MockDatabase`, de modo que los
 * conteos aparecen enseguida en Director (Analytics) y en los futuros módulos Tutor y Alumno.
 */
@Injectable()
export class MockAttendanceRepository implements AttendanceRepository, AttendanceDemoTools {
  private readonly db = inject(MockDatabase);
  private readonly actor = inject(MockActor);

  assignmentSummary(assignmentId: string): Observable<AssignmentAttendanceSummary> {
    return mockCall(() => {
      const a = this.assignment(assignmentId);
      if (!this.actor.ownsAssignment(a.teacher_id)) this.actor.forbidden();
      const sessions = this.db.sessions
        .filter((s) => s.teaching_assignment_id === assignmentId)
        .sort((x, y) => y.session_date.localeCompare(x.session_date) || y.opened_at.localeCompare(x.opened_at));
      const sessionIds = new Set(sessions.map((s) => s.id));
      const recs = this.db.records.filter((r) => sessionIds.has(r.attendance_session_id));
      const perPerAbsence = sessions[0]?.lates_per_absence ?? 3;
      return {
        teaching_assignment_id: assignmentId,
        total_sessions: sessions.length,
        sessions: sessions.map((s) => ({ ...s, counts: countsOf(recs.filter((r) => r.attendance_session_id === s.id)) })),
        students: this.activeEnrollments(assignmentId).map((se) => {
          const c = countsOf(recs.filter((r) => r.subject_enrollment_id === se.id));
          const fromLates = Math.floor(c.late / perPerAbsence);
          return {
            subject_enrollment_id: se.id,
            student: se.student,
            status: se.status,
            attendance: { ...c, attendance_pct: attendancePct(c.present, c.late, c.absent), absences_from_lates: fromLates, effective_absences: c.absent + fromLates },
          };
        }),
      };
    });
  }

  openSession(request: OpenSessionRequest): Observable<AttendanceSession> {
    return mockCall(() => {
      const a = this.assignment(request.teaching_assignment_id);
      this.actor.requireResponsibleTeacher(a.teacher_id);
      this.assertTermOpen(a);
      const late = request.late_after_minutes ?? 15;
      const per = request.lates_per_absence ?? 3;
      if (!Number.isInteger(late) || late < 1 || late > 1440) throw new ApiError(422, 'invalid_late_after_minutes', 'late_after_minutes must be a positive number of minutes');
      if (!Number.isInteger(per) || per < 1 || per > 100) throw new ApiError(422, 'invalid_lates_per_absence', 'lates_per_absence must be a positive number');
      if (this.db.sessions.some((s) => s.teaching_assignment_id === a.id && s.status === 'OPEN')) {
        throw new ApiError(409, 'session_already_open', 'the assignment already has an open session');
      }
      const now = new Date();
      const session: AttendanceSession = {
        id: this.db.newId(), teaching_assignment_id: a.id, schedule_id: request.schedule_id ?? null, session_date: toIsoDate(now),
        status: 'OPEN', opened_by: this.actor.userId as string, opened_at: now.toISOString(), closed_at: null, late_after_minutes: late, lates_per_absence: per,
      };
      this.db.sessions = [...this.db.sessions, session];
      return session;
    });
  }

  getSession(sessionId: string): Observable<SessionDetail> {
    return mockCall(() => {
      const session = this.session(sessionId);
      const a = this.assignment(session.teaching_assignment_id);
      if (!this.actor.ownsAssignment(a.teacher_id)) this.actor.forbidden();
      const records = this.db.records.filter((r) => r.attendance_session_id === sessionId);
      const byEnrollment = new Map(records.map((r) => [r.subject_enrollment_id, r]));
      const rows = this.activeEnrollments(a.id).map((se) => ({ subject_enrollment_id: se.id, student: se.student, record: byEnrollment.get(se.id) ?? null }));
      const counts = countsOf(rows.flatMap((r) => (r.record ? [r.record] : [])));
      return { session, counts, pending: rows.length - (counts.present + counts.late + counts.absent + counts.justified), students: rows };
    });
  }

  rotateQr(sessionId: string): Observable<QrToken> {
    return mockCall(() => {
      const session = this.openSessionOf(sessionId);
      const token: QrToken = { attendance_session_id: session.id, token: randomToken(), expires_at: new Date(Date.now() + QR_TTL_MS).toISOString() };
      this.db.qrTokens.set(session.id, { token: token.token, expiresAt: Date.parse(token.expires_at) });
      return token;
    });
  }

  captureManual(sessionId: string, subjectEnrollmentId: string, status: ManualAttendanceStatus): Observable<AttendanceRecord> {
    return mockCall(() => {
      const session = this.openSessionOf(sessionId);
      if (!MANUAL.includes(status)) throw new ApiError(422, 'status_not_allowed', 'status must be PRESENT, LATE or ABSENT; JUSTIFIED is decided by the justification flow');
      this.assertEnrolled(session, subjectEnrollmentId);
      return this.insertRecord(session, subjectEnrollmentId, status, 'MANUAL');
    });
  }

  closeSession(sessionId: string): Observable<CloseSessionResult> {
    return mockCall(() => {
      const session = this.session(sessionId);
      const a = this.assignment(session.teaching_assignment_id);
      this.actor.requireResponsibleTeacher(a.teacher_id);
      if (session.status === 'CLOSED') throw new ApiError(409, 'session_closed', 'the attendance session is closed');
      const now = new Date().toISOString();
      const registered = new Set(this.db.records.filter((r) => r.attendance_session_id === sessionId).map((r) => r.subject_enrollment_id));
      // Cada alumno ACTIVO sin registro recibe una falta (ABSENT, método MANUAL, registrada por quien cierra).
      const generated: AttendanceRecord[] = this.activeEnrollments(a.id)
        .filter((se) => !registered.has(se.id))
        .map((se) => ({ id: this.db.newId(), attendance_session_id: sessionId, subject_enrollment_id: se.id, status: 'ABSENT', method: 'MANUAL', recorded_at: now, recorded_by: this.actor.userId as string }));
      const closed: AttendanceSession = { ...session, status: 'CLOSED', closed_at: now };
      this.db.records = [...this.db.records, ...generated];
      this.db.sessions = this.db.sessions.map((s) => (s.id === sessionId ? closed : s));
      this.db.qrTokens.delete(sessionId);
      return { session: closed, absences_created: generated.length };
    });
  }

  correctRecord(recordId: string, status: ManualAttendanceStatus): Observable<AttendanceRecord> {
    return mockCall(() => {
      const record = this.db.records.find((r) => r.id === recordId);
      if (!record) throw new ApiError(404, 'record_not_found', 'attendance record not found');
      const session = this.session(record.attendance_session_id);
      const a = this.assignment(session.teaching_assignment_id);
      this.actor.requireResponsibleTeacher(a.teacher_id);
      this.assertTermOpen(a);
      if (!MANUAL.includes(status)) throw new ApiError(422, 'status_not_allowed', 'status must be PRESENT, LATE or ABSENT; JUSTIFIED is decided by the justification flow');
      if (record.status === 'JUSTIFIED') throw new ApiError(409, 'record_justified', 'a justified record cannot be changed here; it belongs to the justification flow');
      const updated: AttendanceRecord = { ...record, status, recorded_by: this.actor.userId as string };
      this.db.records = this.db.records.map((r) => (r.id === recordId ? updated : r));
      return updated;
    });
  }

  // ---- herramientas de demostración (no hay endpoint docente)
  simulateQrCheckIn(sessionId: string, subjectEnrollmentId: string, token: string): Observable<AttendanceRecord> {
    return mockCall(() => {
      const session = this.session(sessionId);
      if (session.status !== 'OPEN') throw new ApiError(409, 'session_closed', 'the attendance session is closed');
      const current = this.db.qrTokens.get(sessionId);
      if (!current || current.token !== token) throw new ApiError(422, 'invalid_qr_token', 'the QR token is not valid');
      if (Date.now() > current.expiresAt) throw new ApiError(409, 'qr_expired', 'the QR token expired');
      this.assertEnrolled(session, subjectEnrollmentId);
      return this.insertRecord(session, subjectEnrollmentId, this.clockStatus(session), 'QR');
    });
  }

  simulateNfcTap(sessionId: string, subjectEnrollmentId: string): Observable<AttendanceRecord> {
    return mockCall(() => {
      const session = this.openSessionOf(sessionId);
      this.assertEnrolled(session, subjectEnrollmentId);
      return this.insertRecord(session, subjectEnrollmentId, this.clockStatus(session), 'NFC');
    });
  }

  // ---- internos
  private clockStatus(session: AttendanceSession): AttendanceStatus {
    return Date.now() < Date.parse(session.opened_at) + session.late_after_minutes * 60_000 ? 'PRESENT' : 'LATE';
  }

  private insertRecord(session: AttendanceSession, seId: string, status: AttendanceStatus, method: AttendanceRecord['method']): AttendanceRecord {
    if (this.db.records.some((r) => r.attendance_session_id === session.id && r.subject_enrollment_id === seId)) {
      throw new ApiError(409, 'attendance_already_registered', 'the student already has a record in this session');
    }
    const record: AttendanceRecord = { id: this.db.newId(), attendance_session_id: session.id, subject_enrollment_id: seId, status, method, recorded_at: new Date().toISOString(), recorded_by: this.actor.userId as string };
    this.db.records = [...this.db.records, record];
    return record;
  }

  private assignment(id: string): TeachingAssignment {
    const a = this.db.assignments.find((x) => x.id === id);
    if (!a) throw new ApiError(404, 'teaching_assignment_not_found', 'teaching assignment not found');
    return a;
  }

  private session(id: string): AttendanceSession {
    const s = this.db.sessions.find((x) => x.id === id);
    if (!s) throw new ApiError(404, 'session_not_found', 'attendance session not found');
    return s;
  }

  /** Sesión ABIERTA de la que la persona es la docente responsable (si está cerrada → 409). */
  private openSessionOf(sessionId: string): AttendanceSession {
    const session = this.session(sessionId);
    this.actor.requireResponsibleTeacher(this.assignment(session.teaching_assignment_id).teacher_id);
    if (session.status !== 'OPEN') throw new ApiError(409, 'session_closed', 'the attendance session is closed');
    return session;
  }

  private assertEnrolled(session: AttendanceSession, seId: string): void {
    const ok = this.activeEnrollments(session.teaching_assignment_id).some((se) => se.id === seId);
    if (!ok) throw new ApiError(422, 'invalid_subject_enrollment', 'the student has no active enrollment in this assignment');
  }

  private assertTermOpen(a: TeachingAssignment): void {
    const group = this.db.groups.find((g) => g.id === a.group_id);
    if (this.db.terms.find((t) => t.id === group?.academic_term_id)?.status === 'closed') throw new ApiError(409, 'term_closed', 'the academic term is closed');
  }

  private activeEnrollments(assignmentId: string) {
    return this.db.subjectEnrollments.filter((se) => se.teaching_assignment_id === assignmentId && se.status === 'ACTIVE');
  }
}

