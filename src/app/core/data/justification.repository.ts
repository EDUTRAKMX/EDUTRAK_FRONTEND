import { InjectionToken } from '@angular/core';
import { Observable } from 'rxjs';
import { CreateJustificationRequest, DecisionRequest, Justification, JustificationStatus } from '../../shared/models/justification.model';

/**
 * Justificantes (`/api/justifications`). Flujo: Alumno → Tutor → Profesor.
 *  - TEACHER lista los de sus asignaciones y decide SOLO en `PENDING_TEACHER` de su asignación (409 en otro estado).
 *  - Aprobar corre en una transacción: justificante → `JUSTIFIED`, registro `ABSENT` → `JUSTIFIED`; si la falta ya no es
 *    `ABSENT` → 409 `absence_not_eligible` y no cambia nada. Rechazar exige comentario.
 *  - La decisión del tutor (`tutorDecision`) la usará el módulo Tutor; se incluye para que comparta el mismo estado.
 */
export interface JustificationRepository {
  /**
   * `POST /api/justifications` (solo STUDENT, sobre una falta PROPIA en estado ABSENT; nace en `PENDING_TUTOR` y NO cambia la
   * asistencia). 409 `justification_exists` | `absence_not_eligible` | `term_closed`; 422 `reason_required` | `too_many_files`…
   */
  create(request: CreateJustificationRequest): Observable<Justification>;
  list(filter?: { readonly status?: JustificationStatus }): Observable<readonly Justification[]>;
  getById(id: string): Observable<Justification>;
  teacherDecision(id: string, request: DecisionRequest): Observable<Justification>;
  tutorDecision(id: string, request: DecisionRequest): Observable<Justification>;
  /** `GET /api/justifications/{id}/evidence/{evidenceId}`: archivo privado (se reautoriza en cada llamada). Mock: marcador de texto. */
  downloadEvidence(justificationId: string, evidenceId: string): Observable<Blob>;
}

export const JUSTIFICATION_REPOSITORY = new InjectionToken<JustificationRepository>('JUSTIFICATION_REPOSITORY');
