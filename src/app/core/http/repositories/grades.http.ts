import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { AssignmentGradeTable, CaptureGradeRequest, Grade, StudentGradesSheet } from '../../../shared/models/grades.model';
import { GradesRepository } from '../../data/grades.repository';
import { ApiClient } from '../api-client';

@Injectable()
export class HttpGradesRepository implements GradesRepository {
  private readonly api = inject(ApiClient);

  assignmentTable(assignmentId: string): Observable<AssignmentGradeTable> {
    return this.api.get<AssignmentGradeTable>(`/api/teaching-assignments/${assignmentId}/grades`);
  }
  studentGrades(studentId: string): Observable<StudentGradesSheet> {
    return this.api.get<StudentGradesSheet>(`/api/students/${studentId}/grades`);
  }
  capture(request: CaptureGradeRequest): Observable<Grade> {
    return this.api.post<Grade>('/api/grades', request);
  }
  correct(gradeId: string, score: number): Observable<Grade> {
    return this.api.patch<Grade>(`/api/grades/${gradeId}`, { score });
  }
}
