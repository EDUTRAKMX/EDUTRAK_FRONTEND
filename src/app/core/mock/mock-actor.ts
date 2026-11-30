import { Injectable, inject } from '@angular/core';
import { SessionStore } from '../auth/session.store';
import { ApiError } from '../data/api-error';

/**
 * Persona que "hace la petición" en el entorno mock. Simula la autorización por rol y por relación que en producción
 * decide el backend (token Bearer): un TEACHER solo ve y opera sus asignaciones; un DIRECTOR ve todo.
 * NO es seguridad real: los guards y estas comprobaciones son simulación.
 */
@Injectable({ providedIn: 'root' })
export class MockActor {
  private readonly session = inject(SessionStore);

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

  /** TUTOR o DIRECTOR (los únicos con acceso a Tutoring y Analytics). */
  get isTutorOrDirector(): boolean {
    const roles = this.session.user()?.roles ?? [];
    return roles.includes('TUTOR') || roles.includes('DIRECTOR');
  }

  get isTutor(): boolean {
    return this.session.user()?.roles.includes('TUTOR') ?? false;
  }

  /** ¿Puede esta persona operar/ver la asignación de este docente? (Director: sí; docente: solo la suya.) */
  ownsAssignment(teacherId: string): boolean {
    return !this.isTeacherOnly || teacherId === this.userId;
  }

  forbidden(message = 'you are not allowed to do this'): never {
    throw new ApiError(403, 'forbidden', message);
  }

  /** Solo el docente responsable de la asignación (los Directores NO capturan calificaciones ni asistencia). */
  requireResponsibleTeacher(teacherId: string): void {
    if (this.userId === null || this.userId !== teacherId) this.forbidden('only the responsible teacher can do this');
  }
}
