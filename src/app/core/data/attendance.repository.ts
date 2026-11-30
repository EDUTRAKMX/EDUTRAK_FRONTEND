import { InjectionToken } from '@angular/core';
import { Observable } from 'rxjs';
import {
  AssignmentAttendanceSummary,
  AttendanceRecord,
  CloseSessionResult,
  ManualAttendanceStatus,
  OpenSessionRequest,
  QrToken,
  SessionDetail,
  AttendanceSession,
} from '../../shared/models/attendance.model';

/**
 * Asistencia del docente (`/api/attendance/…`). Reglas del backend:
 *  - Solo el docente responsable abre, captura, corrige y cierra; una sesión ABIERTA por asignación (409 `session_already_open`).
 *  - Captura manual solo PRESENT/LATE/ABSENT (`JUSTIFIED` → 422 `status_not_allowed`); en sesión cerrada → 409 `session_closed`.
 *  - Cerrar crea una falta (ABSENT, método MANUAL) por cada alumno ACTIVO sin registro; un segundo cierre → 409.
 *  - Corregir un registro `JUSTIFIED` → 409 `record_justified` (pertenece al flujo de justificantes).
 *  - El QR rota cada ≈30 s (`QR_TOKEN_TTL`) y cada rotación invalida el token anterior.
 */
export interface AttendanceRepository {
  /** `GET /attendance/teaching-assignments/{id}`: sesiones (con su estado, p. ej. la ABIERTA) y contadores por alumno. */
  assignmentSummary(assignmentId: string): Observable<AssignmentAttendanceSummary>;
  /** `POST /attendance/sessions`. */
  openSession(request: OpenSessionRequest): Observable<AttendanceSession>;
  /** `GET /attendance/sessions/{id}`: detalle con una fila por alumno activo. */
  getSession(sessionId: string): Observable<SessionDetail>;
  /** `POST /attendance/sessions/{id}/qr/rotate`. */
  rotateQr(sessionId: string): Observable<QrToken>;
  /** `POST /attendance/sessions/{id}/manual`. */
  captureManual(sessionId: string, subjectEnrollmentId: string, status: ManualAttendanceStatus): Observable<AttendanceRecord>;
  /** `POST /attendance/sessions/{id}/close`. */
  closeSession(sessionId: string): Observable<CloseSessionResult>;
  /** `PATCH /attendance/records/{id}`. */
  correctRecord(recordId: string, status: ManualAttendanceStatus): Observable<AttendanceRecord>;
}

export const ATTENDANCE_REPOSITORY = new InjectionToken<AttendanceRepository>('ATTENDANCE_REPOSITORY');

/**
 * HERRAMIENTAS DE DEMOSTRACIÓN (solo mock, SIN endpoint para el docente): simulan lo que haría el alumno al escanear un QR
 * (`POST /attendance/sessions/{id}/check-in`, endpoint del módulo Alumno) y un toque NFC (el backend NO soporta NFC).
 * Una implementación HTTP no las proporciona; la interfaz las oculta si el token no está provisto. No son un mecanismo
 * seguro: no validan red institucional ni autenticidad real del token.
 */
export interface AttendanceDemoTools {
  /** Simula el check-in de un alumno con el token vigente (PRESENT o LATE según el reloj). Token vencido/ajeno → error del backend. */
  simulateQrCheckIn(sessionId: string, subjectEnrollmentId: string, token: string): Observable<AttendanceRecord>;
  /** Simula un toque NFC (método `NFC`). DEMO: no existe contrato. */
  simulateNfcTap(sessionId: string, subjectEnrollmentId: string): Observable<AttendanceRecord>;
}

export const ATTENDANCE_DEMO_TOOLS = new InjectionToken<AttendanceDemoTools>('ATTENDANCE_DEMO_TOOLS');
