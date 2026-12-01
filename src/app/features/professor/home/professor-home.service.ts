import { Injectable, inject } from '@angular/core';
import { Observable, forkJoin, map, of, switchMap } from 'rxjs';
import { ATTENDANCE_REPOSITORY } from '../../../core/data/attendance.repository';
import { GRADES_REPOSITORY } from '../../../core/data/grades.repository';
import { GROUP_REPOSITORY } from '../../../core/data/group.repository';
import { JUSTIFICATION_REPOSITORY } from '../../../core/data/justification.repository';
import { SCHEDULE_REPOSITORY } from '../../../core/data/schedule.repository';
import { TERM_REPOSITORY } from '../../../core/data/term.repository';
import { AssignmentAttendanceSummary } from '../../../shared/models/attendance.model';
import { AssignmentGradeTable } from '../../../shared/models/grades.model';
import { ProfessorDashboardVm, buildProfessorDashboard } from './dashboard.vm';

/**
 * Reúne las consultas del Inicio del Profesor por repositorios. El docente solo recibe SUS asignaciones, franjas y
 * justificantes (el mock simula la restricción por asignación del backend).
 */
@Injectable()
export class ProfessorHomeService {
  private readonly groups = inject(GROUP_REPOSITORY);
  private readonly schedules = inject(SCHEDULE_REPOSITORY);
  private readonly attendance = inject(ATTENDANCE_REPOSITORY);
  private readonly grades = inject(GRADES_REPOSITORY);
  private readonly justifications = inject(JUSTIFICATION_REPOSITORY);
  private readonly terms = inject(TERM_REPOSITORY);

  load(): Observable<ProfessorDashboardVm> {
    return forkJoin({
      assignments: this.groups.listAllAssignments(),
      allGroups: this.groups.list(),
      terms: this.terms.list(),
      schedules: this.schedules.list(),
      pending: this.justifications.list({ status: 'PENDING_TEACHER' }),
    }).pipe(
      switchMap(({ assignments, allGroups, terms, schedules, pending }) => {
        // Varios periodos activos posibles: se consideran las asignaciones de TODOS.
        const activeTerms = new Set(terms.filter((t) => t.status === 'active').map((t) => t.id));
        const activeGroups = new Set(allGroups.filter((g) => activeTerms.has(g.academic_term_id)).map((g) => g.id));
        const mine = assignments.filter((a) => activeGroups.has(a.group_id));
        if (mine.length === 0) {
          return of(buildProfessorDashboard({ assignments, schedules, summaries: new Map(), gradeTables: new Map(), pendingJustifications: 0, activeAssignmentIds: new Set() }, new Date()));
        }
        return forkJoin({
          summaries: forkJoin(mine.map((a) => this.attendance.assignmentSummary(a.id))),
          tables: forkJoin(mine.map((a) => this.grades.assignmentTable(a.id))),
        }).pipe(
          map(({ summaries, tables }) => {
            const summaryMap = new Map<string, AssignmentAttendanceSummary>(summaries.map((s) => [s.teaching_assignment_id, s]));
            const tableMap = new Map<string, AssignmentGradeTable>(tables.map((t) => [t.teaching_assignment_id, t]));
            const activeIds = new Set(mine.map((a) => a.id));
            const pendingMine = pending.filter((j) => activeIds.has(j.teaching_assignment_id)).length;
            return buildProfessorDashboard(
              { assignments, schedules, summaries: summaryMap, gradeTables: tableMap, pendingJustifications: pendingMine, activeAssignmentIds: activeIds },
              new Date(),
            );
          }),
        );
      }),
    );
  }
}
