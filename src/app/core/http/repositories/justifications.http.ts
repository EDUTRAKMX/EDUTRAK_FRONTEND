import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { ApiList } from '../../../shared/models/api.model';
import { CreateJustificationRequest, DecisionRequest, Justification, JustificationStatus } from '../../../shared/models/justification.model';
import { JustificationRepository } from '../../data/justification.repository';
import { ApiClient } from '../api-client';

/**
 * Justificantes. Con archivos reales se envía `multipart/form-data` con los campos de texto ANTES de los archivos (requisito del
 * backend) y los archivos en el campo `evidence`; sin archivos, JSON. La descarga usa `GET …/evidence/{id}` con el Bearer.
 */
@Injectable()
export class HttpJustificationRepository implements JustificationRepository {
  private readonly api = inject(ApiClient);

  create(request: CreateJustificationRequest): Observable<Justification> {
    const files = (request.evidence ?? []).map((e) => e.file).filter((f): f is File => f instanceof File);
    if (files.length === 0) {
      return this.api.post<Justification>('/api/justifications', { attendance_record_id: request.attendance_record_id, reason: request.reason });
    }
    const form = new FormData();
    form.append('attendance_record_id', request.attendance_record_id);
    form.append('reason', request.reason);
    for (const file of files) form.append('evidence', file, file.name);
    return this.api.postForm<Justification>('/api/justifications', form);
  }
  /**
   * `GET /api/justifications` devuelve un RESUMEN (`evidence_count`, sin `evidence` ni `reviews`). Se devuelve tal cual, con
   * `evidence`/`reviews` vacíos: el detalle completo se pide SOLO al abrir una solicitud (`JustificationDetailService`), una vez por
   * id. Ya no hay una petición adicional por cada elemento del listado (D-J1).
   */
  list(filter?: { readonly status?: JustificationStatus }): Observable<readonly Justification[]> {
    return this.api.get<ApiList<Justification>>('/api/justifications', { status: filter?.status }).pipe(
      map((r) => r.data.map((j) => ({ ...j, evidence: j.evidence ?? [], reviews: j.reviews ?? [] }))),
    );
  }
  getById(id: string): Observable<Justification> {
    return this.api.get<Justification>(`/api/justifications/${id}`);
  }
  teacherDecision(id: string, request: DecisionRequest): Observable<Justification> {
    return this.api.post<Justification>(`/api/justifications/${id}/teacher-decision`, request);
  }
  tutorDecision(id: string, request: DecisionRequest): Observable<Justification> {
    return this.api.post<Justification>(`/api/justifications/${id}/tutor-decision`, request);
  }
  downloadEvidence(justificationId: string, evidenceId: string): Observable<Blob> {
    return this.api.getBlob(`/api/justifications/${justificationId}/evidence/${evidenceId}`);
  }
}
