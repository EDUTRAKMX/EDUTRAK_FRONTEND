import { InjectionToken } from '@angular/core';
import { Observable } from 'rxjs';
import { AttendanceRecord, StudentAttendanceHistory } from '../../shared/models/attendance.model';

/**
 * Asistencia del ALUMNO (`/api/attendance/students/{id}` y `/api/attendance/sessions/{id}/check-in`).
 *  - `history`: STUDENT solo el suyo (otro id → 403); no existe un listado de sesiones por alumno, solo sus registros.
 *  - `checkIn`: solo STUDENT inscrito a la materia, sesión ABIERTA y token QR vigente (el último emitido). El estado lo decide
 *    el servidor por su reloj (PRESENT antes de `opened_at + late_after_minutes`, LATE después); el cliente NUNCA lo envía.
 *    Errores: 404 `attendance_session_not_found`, 409 `session_closed` | `attendance_already_registered` | `term_closed`,
 *    403 `invalid_qr_token` | `qr_expired` | `not_enrolled` | `network_not_allowed`.
 * La red institucional (CIDR) y la autenticidad real del token las valida SOLO el backend: el mock no las simula.
 */
export interface StudentAttendanceRepository {
  history(studentId: string): Observable<StudentAttendanceHistory>;
  checkIn(sessionId: string, token: string): Observable<AttendanceRecord>;
}

export const STUDENT_ATTENDANCE_REPOSITORY = new InjectionToken<StudentAttendanceRepository>('STUDENT_ATTENDANCE_REPOSITORY');
