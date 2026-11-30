import { InjectionToken } from '@angular/core';
import { Observable } from 'rxjs';
import { Paginated } from '../../shared/models/api.model';
import { CreateFollowUpRequest, FollowUp, StudentOverview, TutoringStudent } from '../../shared/models/tutoring.model';

export interface TutoringStudentFilter {
  readonly academic_term_id?: string;
  readonly group_id?: string;
  /** Por defecto `ACTIVE`. */
  readonly status?: 'ACTIVE' | 'WITHDRAWN';
}

export interface FollowUpFilter {
  readonly student_id?: string;
  readonly group_id?: string;
  readonly academic_term_id?: string;
  readonly from?: string;
  readonly to?: string;
  readonly limit?: number;
  readonly offset?: number;
}

/**
 * Tutoría (`/api/tutoring`). TUTOR: solo los grupos que tutora AHORA (la relación se evalúa en cada llamada); DIRECTOR: todo,
 * pero solo lectura. Cualquier otro rol → 403. Los seguimientos no se editan ni se borran.
 */
export interface TutoringRepository {
  /** `GET /api/tutoring/students`. */
  students(filter?: TutoringStudentFilter): Observable<readonly TutoringStudent[]>;
  /** `GET /api/tutoring/students/{id}?group_id=`. */
  overview(studentId: string, groupId?: string): Observable<StudentOverview>;
  /** `GET /api/tutoring/follow-ups` (más recientes primero). */
  followUps(filter?: FollowUpFilter): Observable<Paginated<FollowUp>>;
  /** `POST /api/tutoring/follow-ups`: solo el tutor actual del grupo. */
  createFollowUp(request: CreateFollowUpRequest): Observable<FollowUp>;
}

export const TUTORING_REPOSITORY = new InjectionToken<TutoringRepository>('TUTORING_REPOSITORY');
