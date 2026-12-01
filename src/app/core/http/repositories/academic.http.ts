import { Injectable, inject } from '@angular/core';
import { Observable, expand, map, reduce, EMPTY } from 'rxjs';
import { ApiList } from '../../../shared/models/api.model';
import {
  Career, CreateAssignmentRequest, CreateGroupRequest, CreateScheduleRequest, CreateTermRequest, CurriculumEntry, Enrollment, Group,
  Person, Schedule, ScheduleDetail, Subject, SubjectEnrollment, TeachingAssignment, Term,
} from '../../../shared/models/academic.model';
import { SessionStore } from '../../auth/session.store';
import { CatalogRepository } from '../../data/catalog.repository';
import { DirectoryRepository } from '../../data/directory.repository';
import { GroupFilter, GroupRepository } from '../../data/group.repository';
import { ScheduleRepository } from '../../data/schedule.repository';
import { TermRepository } from '../../data/term.repository';
import { ApiClient } from '../api-client';

const items = <T>() => map((r: ApiList<T>) => r.data);

/**
 * Periodos. Operaciones administrativas (crear/activar/cerrar, `/terms` y `/terms/{id}`) solo DIRECTOR. Los demás roles leen el
 * contexto con `GET /api/academic/terms/relevant` (solo los periodos de sus grupos). El backend permite VARIOS periodos
 * activos: `getActive` devuelve el más reciente de los activos, nunca impone que haya uno solo.
 */
@Injectable()
export class HttpTermRepository implements TermRepository {
  private readonly api = inject(ApiClient);
  private readonly session = inject(SessionStore);

  private isDirector(): boolean {
    return this.session.user()?.roles.includes('DIRECTOR') ?? false;
  }

  /** Más reciente primero (`start_date` descendente, luego nombre): el mismo orden para todos los roles y para `getActive`. */
  list(): Observable<readonly Term[]> {
    return this.api
      .get<ApiList<Term>>(this.isDirector() ? '/api/academic/terms' : '/api/academic/terms/relevant')
      .pipe(map((r) => [...r.data].sort((a, b) => b.start_date.localeCompare(a.start_date) || a.name.localeCompare(b.name))));
  }

  /**
   * El backend permite varios periodos activos y no elige ninguno. Decisión de la interfaz (documentada): el contexto por defecto es
   * el periodo activo MÁS RECIENTE; las pantallas con filtro de periodo permiten cambiarlo.
   */
  getActive(): Observable<Term | null> {
    return this.list().pipe(map((terms) => terms.find((t) => t.status === 'active') ?? null));
  }

  getById(id: string): Observable<Term> {
    if (this.isDirector()) return this.api.get<Term>(`/api/academic/terms/${id}`);
    return this.list().pipe(map((terms) => terms.find((t) => t.id === id) as Term));
  }

  create(request: CreateTermRequest): Observable<Term> {
    return this.api.post<Term>('/api/academic/terms', request);
  }

  activate(id: string): Observable<Term> {
    return this.api.post<Term>(`/api/academic/terms/${id}/activate`);
  }

  close(id: string): Observable<Term> {
    return this.api.post<Term>(`/api/academic/terms/${id}/close`);
  }
}

@Injectable()
export class HttpGroupRepository implements GroupRepository {
  private readonly api = inject(ApiClient);

  list(filter?: GroupFilter): Observable<readonly Group[]> {
    return this.api.get<ApiList<Group>>('/api/academic/groups', { academic_term_id: filter?.academic_term_id }).pipe(items<Group>());
  }
  getById(id: string): Observable<Group> {
    return this.api.get<Group>(`/api/academic/groups/${id}`);
  }
  create(request: CreateGroupRequest): Observable<Group> {
    return this.api.post<Group>('/api/academic/groups', request);
  }
  setTutor(groupId: string, tutorId: string | null): Observable<Group> {
    return this.api.put<Group>(`/api/academic/groups/${groupId}/tutor`, { tutor_id: tutorId });
  }
  listEnrollments(groupId: string): Observable<readonly Enrollment[]> {
    return this.api.get<ApiList<Enrollment>>(`/api/academic/groups/${groupId}/enrollments`).pipe(items<Enrollment>());
  }
  enroll(groupId: string, studentId: string): Observable<Enrollment> {
    return this.api.post<Enrollment>(`/api/academic/groups/${groupId}/enrollments`, { student_id: studentId });
  }
  listAssignments(groupId: string): Observable<readonly TeachingAssignment[]> {
    return this.api.get<ApiList<TeachingAssignment>>(`/api/academic/groups/${groupId}/teaching-assignments`).pipe(items<TeachingAssignment>());
  }
  listAllAssignments(): Observable<readonly TeachingAssignment[]> {
    return this.api.get<ApiList<TeachingAssignment>>('/api/academic/teaching-assignments').pipe(items<TeachingAssignment>());
  }
  createAssignment(groupId: string, request: CreateAssignmentRequest): Observable<TeachingAssignment> {
    return this.api.post<TeachingAssignment>(`/api/academic/groups/${groupId}/teaching-assignments`, request);
  }
  listAssignmentStudents(assignmentId: string): Observable<readonly SubjectEnrollment[]> {
    return this.api.get<ApiList<SubjectEnrollment>>(`/api/academic/teaching-assignments/${assignmentId}/students`).pipe(items<SubjectEnrollment>());
  }
}

@Injectable()
export class HttpScheduleRepository implements ScheduleRepository {
  private readonly api = inject(ApiClient);

  list(filter?: { readonly group_id?: string }): Observable<readonly ScheduleDetail[]> {
    return this.api.get<ApiList<ScheduleDetail>>('/api/academic/schedules', { group_id: filter?.group_id }).pipe(items<ScheduleDetail>());
  }
  add(assignmentId: string, request: CreateScheduleRequest): Observable<Schedule> {
    return this.api.post<Schedule>(`/api/academic/teaching-assignments/${assignmentId}/schedules`, request);
  }
}

@Injectable()
export class HttpCatalogRepository implements CatalogRepository {
  private readonly api = inject(ApiClient);

  careers(): Observable<readonly Career[]> {
    return this.api.get<ApiList<Career>>('/api/academic/careers').pipe(items<Career>());
  }
  subjects(): Observable<readonly Subject[]> {
    return this.api.get<ApiList<Subject>>('/api/academic/subjects').pipe(items<Subject>());
  }
  curriculum(careerId: string, level?: number): Observable<readonly CurriculumEntry[]> {
    return this.api.get<ApiList<CurriculumEntry>>(`/api/academic/careers/${careerId}/curriculum`, { level }).pipe(items<CurriculumEntry>());
  }
}

interface DirectoryPage {
  readonly data: readonly { id: string; institutional_number: string; first_name: string; last_name: string }[];
  readonly total: number;
  readonly limit: number;
  readonly offset: number;
}

const PAGE = 200;

/** Directorio académico: `GET /api/users` (solo DIRECTOR; sin correo ni datos de seguridad). Lee todas las páginas de un rol. */
@Injectable()
export class HttpDirectoryRepository implements DirectoryRepository {
  private readonly api = inject(ApiClient);

  teachers(): Observable<readonly Person[]> {
    return this.all('TEACHER');
  }
  tutors(): Observable<readonly Person[]> {
    return this.all('TUTOR');
  }
  students(): Observable<readonly Person[]> {
    return this.all('STUDENT');
  }

  private all(role: 'TEACHER' | 'TUTOR' | 'STUDENT'): Observable<readonly Person[]> {
    const page = (offset: number) => this.api.get<DirectoryPage>('/api/users', { role, limit: PAGE, offset });
    return page(0).pipe(
      expand((p) => (p.offset + p.data.length < p.total && p.data.length > 0 ? page(p.offset + p.data.length) : EMPTY)),
      reduce((acc, p) => [...acc, ...p.data.map(({ id, institutional_number, first_name, last_name }): Person => ({ id, institutional_number, first_name, last_name }))], [] as Person[]),
    );
  }
}
