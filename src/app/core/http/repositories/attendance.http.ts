import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import {
  AssignmentAttendanceSummary, AttendanceRecord, AttendanceSession, CloseSessionResult, ManualAttendanceStatus, OpenSessionRequest, QrToken,
  SessionDetail, StudentAttendanceHistory,
} from '../../../shared/models/attendance.model';
import { AttendanceRepository } from '../../data/attendance.repository';
import { StudentAttendanceRepository } from '../../data/student-attendance.repository';
import { ApiClient } from '../api-client';

/** Asistencia del docente. El token QR lo emite SIEMPRE el backend (`/qr/rotate`); aquí no se genera ni se valida nada. */
@Injectable()
export class HttpAttendanceRepository implements AttendanceRepository {
  private readonly api = inject(ApiClient);

  assignmentSummary(assignmentId: string): Observable<AssignmentAttendanceSummary> {
    return this.api.get<AssignmentAttendanceSummary>(`/api/attendance/teaching-assignments/${assignmentId}`);
  }
  openSession(request: OpenSessionRequest): Observable<AttendanceSession> {
    return this.api.post<AttendanceSession>('/api/attendance/sessions', request);
  }
  getSession(sessionId: string): Observable<SessionDetail> {
    return this.api.get<SessionDetail>(`/api/attendance/sessions/${sessionId}`);
  }
  rotateQr(sessionId: string): Observable<QrToken> {
    return this.api.post<QrToken>(`/api/attendance/sessions/${sessionId}/qr/rotate`);
  }
  captureManual(sessionId: string, subjectEnrollmentId: string, status: ManualAttendanceStatus): Observable<AttendanceRecord> {
    return this.api.post<AttendanceRecord>(`/api/attendance/sessions/${sessionId}/manual`, { subject_enrollment_id: subjectEnrollmentId, status });
  }
  closeSession(sessionId: string): Observable<CloseSessionResult> {
    return this.api.post<CloseSessionResult>(`/api/attendance/sessions/${sessionId}/close`);
  }
  correctRecord(recordId: string, status: ManualAttendanceStatus): Observable<AttendanceRecord> {
    return this.api.patch<AttendanceRecord>(`/api/attendance/records/${recordId}`, { status });
  }
}

/** Asistencia del alumno: historial propio y check-in por QR. El estado (PRESENT/LATE), la red y la vigencia los decide el backend. */
@Injectable()
export class HttpStudentAttendanceRepository implements StudentAttendanceRepository {
  private readonly api = inject(ApiClient);

  history(studentId: string): Observable<StudentAttendanceHistory> {
    return this.api.get<StudentAttendanceHistory>(`/api/attendance/students/${studentId}`);
  }
  checkIn(sessionId: string, token: string): Observable<AttendanceRecord> {
    return this.api.post<AttendanceRecord>(`/api/attendance/sessions/${sessionId}/check-in`, { token });
  }
}
