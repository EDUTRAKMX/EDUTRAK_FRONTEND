import { Injectable, inject } from '@angular/core';
import { Observable, forkJoin, map, of, switchMap } from 'rxjs';
import { ATTENDANCE_REPOSITORY } from '../../core/data/attendance.repository';
import { GROUP_REPOSITORY } from '../../core/data/group.repository';
import { SCHEDULE_REPOSITORY } from '../../core/data/schedule.repository';
import { TERM_REPOSITORY } from '../../core/data/term.repository';
import { AssignmentAttendanceSummary } from '../../shared/models/attendance.model';
import { AssignmentCardVm, buildAssignmentCards } from './groups/professor-groups.vm';

/** Materias (asignaciones) del docente autenticado con su horario y asistencia, para Mis grupos y Calificaciones. */
@Injectable({ providedIn: 'root' })
export class ProfessorAssignmentsService {
  private readonly groups = inject(GROUP_REPOSITORY);
  private readonly schedules = inject(SCHEDULE_REPOSITORY);
  private readonly attendance = inject(ATTENDANCE_REPOSITORY);
  private readonly terms = inject(TERM_REPOSITORY);

  cards(): Observable<{ cards: AssignmentCardVm[] }> {
    return forkJoin({ assignments: this.groups.listAllAssignments(), groups: this.groups.list(), terms: this.terms.list(), schedules: this.schedules.list() }).pipe(
      switchMap((b) =>
        (b.assignments.length ? forkJoin(b.assignments.map((a) => this.attendance.assignmentSummary(a.id))) : of([] as AssignmentAttendanceSummary[])).pipe(
          map((summaries) => ({ cards: buildAssignmentCards(b.assignments, b.groups, b.terms, b.schedules, new Map(summaries.map((s) => [s.teaching_assignment_id, s])), new Date()) })),
        ),
      ),
    );
  }
}
