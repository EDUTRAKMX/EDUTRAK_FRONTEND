import { Injectable } from '@angular/core';
import {
  Career,
  CurriculumEntry,
  Enrollment,
  Group,
  Person,
  Schedule,
  Subject,
  SubjectEnrollment,
  TeachingAssignment,
  Term,
} from '../../shared/models/academic.model';
import { Alert } from '../../shared/models/analytics.model';
import { AttendanceRecord, AttendanceSession } from '../../shared/models/attendance.model';
import { Grade, SubjectUnit } from '../../shared/models/grades.model';
import { Justification } from '../../shared/models/justification.model';
import { FollowUp } from '../../shared/models/tutoring.model';
import { SubjectEnrollmentFact, buildFacts } from './facts';
import { buildSeed } from './fixtures/academic.seed';

/**
 * Base de datos en memoria del entorno mock: UNA sola fuente para todos los repositorios y para todos los roles
 * (Director, Profesor, Tutor y, más adelante, Alumno). Las mutaciones simuladas (crear periodo, capturar una
 * calificación, abrir y cerrar una sesión de asistencia, resolver un justificante…) viven aquí, de modo que se
 * reflejan en todas las pantallas durante la sesión de demostración. Recargar la página reinicia los datos.
 * Solo la usan los repositorios mock, nunca los componentes.
 */
@Injectable({ providedIn: 'root' })
export class MockDatabase {
  private readonly seed = buildSeed();

  readonly careers: readonly Career[] = this.seed.careers;
  readonly subjects: readonly Subject[] = this.seed.subjects;
  readonly units: readonly SubjectUnit[] = this.seed.units;
  readonly curriculum: readonly CurriculumEntry[] = this.seed.curriculum;
  readonly teachers: readonly Person[] = this.seed.teachers;
  readonly tutors: readonly Person[] = this.seed.tutors;
  readonly students: readonly Person[] = this.seed.students;

  terms: Term[] = [...this.seed.terms];
  groups: Group[] = [...this.seed.groups];
  enrollments: Enrollment[] = [...this.seed.enrollments];
  assignments: TeachingAssignment[] = [...this.seed.assignments];
  subjectEnrollments: SubjectEnrollment[] = [...this.seed.subjectEnrollments];
  schedules: Schedule[] = [...this.seed.schedules];
  grades: Grade[] = [...this.seed.grades];
  sessions: AttendanceSession[] = [...this.seed.sessions];
  records: AttendanceRecord[] = [...this.seed.records];
  justifications: Justification[] = [...this.seed.justifications];
  alerts: Alert[] = [...this.seed.alerts];
  /** Historial de seguimientos tutoriales (append-only: solo se agregan registros). */
  followUps: FollowUp[] = [...this.seed.followUps];

  /** Token QR vigente por sesión (solo simulación; el backend guarda únicamente el SHA-256). */
  readonly qrTokens = new Map<string, { token: string; expiresAt: number }>();

  newId(): string {
    return crypto.randomUUID();
  }

  private factsCache: { key: readonly unknown[]; value: SubjectEnrollmentFact[] } | null = null;

  /**
   * Hechos derivados del estado ACTUAL (calificaciones y asistencias capturadas incluidas). Se memoizan por la identidad
   * de las colecciones: toda mutación debe REEMPLAZAR el arreglo (`this.db.records = [...]`), nunca modificarlo en sitio.
   */
  facts(): SubjectEnrollmentFact[] {
    const key = [this.subjectEnrollments, this.assignments, this.grades, this.sessions, this.records];
    if (this.factsCache && this.factsCache.key.every((k, i) => k === key[i])) return this.factsCache.value;
    const value = buildFacts({
      subjectEnrollments: this.subjectEnrollments,
      assignments: this.assignments,
      units: this.units,
      grades: this.grades,
      sessions: this.sessions,
      records: this.records,
    });
    this.factsCache = { key, value };
    return value;
  }
}
