import { Injectable, inject } from '@angular/core';
import { Observable, map, of } from 'rxjs';
import { ApiList, Paginated } from '../../../shared/models/api.model';
import {
  Alert, AlertRecalcResult, GroupAnalytics, GroupOverview, UncontractedGroupSeries, UncontractedIndicators, UncontractedStudentIndicator,
} from '../../../shared/models/analytics.model';
import { CreateFollowUpRequest, FollowUp, StudentOverview, TutoringStudent } from '../../../shared/models/tutoring.model';
import { AlertFilter, AnalyticsRepository } from '../../data/analytics.repository';
import { FollowUpFilter, TutoringRepository, TutoringStudentFilter } from '../../data/tutoring.repository';
import { ApiClient } from '../api-client';

/** Tutoría. El backend no tiene fecha de próxima revisión: el campo de la interfaz se ignora al enviar y llega siempre `null`. */
@Injectable()
export class HttpTutoringRepository implements TutoringRepository {
  private readonly api = inject(ApiClient);

  students(filter?: TutoringStudentFilter): Observable<readonly TutoringStudent[]> {
    return this.api.get<ApiList<TutoringStudent>>('/api/tutoring/students', { ...filter }).pipe(map((r) => r.data));
  }
  overview(studentId: string, groupId?: string): Observable<StudentOverview> {
    return this.api.get<StudentOverview>(`/api/tutoring/students/${studentId}`, { group_id: groupId });
  }
  followUps(filter?: FollowUpFilter): Observable<Paginated<FollowUp>> {
    return this.api.get<Paginated<FollowUp>>('/api/tutoring/follow-ups', { ...filter }).pipe(
      map((page) => ({ ...page, data: page.data.map((f) => ({ ...f, next_review_date: f.next_review_date ?? null })) })),
    );
  }
  createFollowUp(request: CreateFollowUpRequest): Observable<FollowUp> {
    const { next_review_date: _unsupported, ...body } = request;
    void _unsupported;
    return this.api.post<FollowUp>('/api/tutoring/follow-ups', body).pipe(map((f) => ({ ...f, next_review_date: f.next_review_date ?? null })));
  }
}

const NO_INDICATORS: UncontractedIndicators = { average_score: null, average_delta: null, attendance_delta_pp: null };

/** Analytics real. Los indicadores sin contrato (promedios, variaciones, series) devuelven `null`/vacío: no se inventan ni se calculan en el navegador. */
@Injectable()
export class HttpAnalyticsRepository implements AnalyticsRepository {
  private readonly api = inject(ApiClient);

  overview(filter?: { readonly academic_term_id?: string }): Observable<readonly GroupOverview[]> {
    return this.api.get<ApiList<GroupOverview>>('/api/analytics/overview', { academic_term_id: filter?.academic_term_id }).pipe(map((r) => r.data));
  }
  group(groupId: string): Observable<GroupAnalytics> {
    return this.api.get<GroupAnalytics>(`/api/analytics/groups/${groupId}`);
  }
  alerts(filter?: AlertFilter): Observable<Paginated<Alert>> {
    return this.api.get<Paginated<Alert>>('/api/analytics/alerts', { ...filter });
  }
  alert(id: string): Observable<Alert> {
    return this.api.get<Alert>(`/api/analytics/alerts/${id}`);
  }
  recalculateAlerts(groupId: string, studentId?: string): Observable<AlertRecalcResult> {
    return this.api.post<AlertRecalcResult>('/api/analytics/alerts/recalculate', studentId ? { group_id: groupId, student_id: studentId } : { group_id: groupId });
  }
  uncontractedIndicators(): Observable<UncontractedIndicators> {
    return of(NO_INDICATORS);
  }
  uncontractedStudentIndicators(): Observable<readonly UncontractedStudentIndicator[]> {
    return of([]);
  }
  uncontractedGroupSeries(groupId: string): Observable<UncontractedGroupSeries> {
    return of({ group_id: groupId, group_code: '', weekly: [], subjects: [] });
  }
}
