import { Injectable, inject } from '@angular/core';
import { SessionStore } from '../auth/session.store';
import { ApiError } from '../data/api-error';
import { Group, TeachingAssignment } from '../../shared/models/academic.model';
import { MockDatabase } from './mock-database';

/**
 * Persona que "hace la petición" en el entorno mock. Simula la autorización por rol y por relación que en producción
 * decide el backend (token Bearer): un TEACHER solo ve y opera sus asignaciones; un DIRECTOR ve todo.
 * NO es seguridad real: los guards y estas comprobaciones son simulación.
 */
@Injectable({ providedIn: 'root' })
export class MockActor {
  private readonly session = inject(SessionStore);
  private readonly db = inject(MockDatabase);

  get userId(): string | null {
    return this.session.user()?.id ?? null;
  }

  get isDirector(): boolean {
    return this.session.user()?.roles.includes('DIRECTOR') ?? false;
  }

  /** Docente sin rol de Director: queda limitado a sus asignaciones. */
  get isTeacherOnly(): boolean {
    const roles = this.session.user()?.roles ?? [];
    return roles.includes('TEACHER') && !roles.includes('DIRECTOR');
  }

  /** Tutor sin rol de Director: queda limitado a los grupos que tutora AHORA. */
  get isTutorOnly(): boolean {
    const roles = this.session.user()?.roles ?? [];
    return roles.includes('TUTOR') && !roles.includes('DIRECTOR');
  }

  /** Alumno sin otro rol: solo ve su propia información. */
  get isStudentOnly(): boolean {
    const roles = this.session.user()?.roles ?? [];
    return roles.includes('STUDENT') && roles.length === 1;
  }

  get isStudent(): boolean {
    return this.session.user()?.roles.includes('STUDENT') ?? false;
  }

  /** ¿Puede esta persona ver el grupo? DIRECTOR: todos; TEACHER: donde imparte; TUTOR: los que tutora ahora; STUDENT: donde está inscrito activo. */
  canSeeGroup(group: Group): boolean {
    const roles = this.session.user()?.roles ?? [];
    const id = this.userId;
    if (roles.includes('DIRECTOR')) return true;
    if (roles.includes('TEACHER') && this.db.assignments.some((a) => a.group_id === group.id && a.teacher_id === id)) return true;
    if (roles.includes('TUTOR') && group.tutor_id === id) return true;
    return roles.includes('STUDENT') && this.db.enrollments.some((e) => e.group_id === group.id && e.student_id === id && e.status === 'ACTIVE');
  }

  /** ¿Puede ver la asignación? DIRECTOR: todas; TEACHER: las suyas; TUTOR: las de sus grupos; STUDENT: donde tiene inscripción a la materia. */
  canSeeAssignment(a: TeachingAssignment): boolean {
    const roles = this.session.user()?.roles ?? [];
    const id = this.userId;
    if (roles.includes('DIRECTOR')) return true;
    if (roles.includes('TEACHER') && a.teacher_id === id) return true;
    if (roles.includes('TUTOR') && this.db.groups.find((g) => g.id === a.group_id)?.tutor_id === id) return true;
    return roles.includes('STUDENT') && this.db.subjectEnrollments.some((se) => se.teaching_assignment_id === a.id && se.student_id === id);
  }

  /** TUTOR o DIRECTOR (los únicos con acceso a Tutoring y Analytics). */
  get isTutorOrDirector(): boolean {
    const roles = this.session.user()?.roles ?? [];
    return roles.includes('TUTOR') || roles.includes('DIRECTOR');
  }

  get isTutor(): boolean {
    return this.session.user()?.roles.includes('TUTOR') ?? false;
  }

  /** ¿Puede esta persona operar/ver los datos de asignación de este docente? (Director: sí; docente: solo la suya; alumnos y tutores: no.) */
  ownsAssignment(teacherId: string): boolean {
    return this.isDirector || teacherId === this.userId;
  }

  forbidden(message = 'you are not allowed to do this'): never {
    throw new ApiError(403, 'forbidden', message);
  }

  /** Solo el docente responsable de la asignación (los Directores NO capturan calificaciones ni asistencia). */
  requireResponsibleTeacher(teacherId: string): void {
    if (this.userId === null || this.userId !== teacherId) this.forbidden('only the responsible teacher can do this');
  }
}
