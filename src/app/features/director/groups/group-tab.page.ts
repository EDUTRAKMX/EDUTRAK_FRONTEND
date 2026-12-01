import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { SectionCardComponent } from '../../../shared/components/section-card/section-card.component';
import { EmptyStateComponent } from '../../../shared/components/state/empty-state.component';
import { GroupDetailService } from './group-detail.service';

export type GroupTab = 'materias' | 'profesores' | 'asistencia' | 'calificaciones' | 'alertas';

const TITLES: Readonly<Record<GroupTab, string>> = {
  materias: 'Materias', profesores: 'Profesores', asistencia: 'Asistencia', calificaciones: 'Calificaciones', alertas: 'Alertas',
};

/**
 * Pestañas del detalle de grupo del Director (Materias, Profesores, Asistencia, Calificaciones, Alertas). NO tienen frame en Figma:
 * se resuelven con el sistema de diseño actual (tarjeta de sección + tabla) y SOLO con datos que el backend ya entrega por la misma
 * carga del detalle del grupo (asignaciones, `GET /analytics/groups/{id}` y alertas persistidas). No se calculan ni inventan
 * indicadores: promedios y estados sin definición institucional no aparecen.
 */
@Component({
  selector: 'edu-group-tab',
  imports: [SectionCardComponent, EmptyStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <edu-section-card [title]="title()">
      @if (vm(); as d) {
        @switch (tab()) {
          @case ('materias') {
            @if (d.assignments.length === 0) { <edu-empty-state title="Sin materias" description="Este grupo aún no tiene asignaciones docentes." /> }
            @else {
              <div role="table" aria-label="Materias del grupo" class="flex flex-col divide-y divide-border">
                <div role="row" class="grid grid-cols-[1fr_1fr] gap-3 py-2 text-[11px] font-bold uppercase tracking-[0.5px] text-muted"><span role="columnheader">Materia</span><span role="columnheader">Profesor</span></div>
                @for (a of d.assignments; track a.id) {
                  <div role="row" class="grid grid-cols-[1fr_1fr] gap-3 py-3 text-[14px] text-ink"><span role="cell" class="font-semibold">{{ a.subject_name }} <span class="text-muted">({{ a.subject_code }})</span></span><span role="cell">{{ a.teacher_name }}</span></div>
                }
              </div>
            }
          }
          @case ('profesores') {
            @if (teachers().length === 0) { <edu-empty-state title="Sin profesores" description="Este grupo aún no tiene profesores asignados." /> }
            @else {
              <ul class="m-0 flex list-none flex-col divide-y divide-border p-0">
                @for (t of teachers(); track t.name) {
                  <li class="flex flex-col gap-1 py-3"><span class="text-[14px] font-bold text-ink">{{ t.name }}</span><span class="text-[13px] text-muted">{{ t.subjects.join(' · ') }}</span></li>
                }
              </ul>
            }
          }
          @case ('asistencia') {
            @if (d.analytics.by_assignment.length === 0) { <edu-empty-state title="Sin datos" description="Aún no hay sesiones de asistencia cerradas." /> }
            @else {
              <div role="table" aria-label="Asistencia por materia" class="flex flex-col divide-y divide-border">
                <div role="row" class="grid grid-cols-[1fr_auto_auto_auto] gap-3 py-2 text-[11px] font-bold uppercase tracking-[0.5px] text-muted"><span role="columnheader">Materia</span><span role="columnheader">Asistencia</span><span role="columnheader">Faltas sin justificar</span><span role="columnheader">Registros</span></div>
                @for (a of d.analytics.by_assignment; track a.teaching_assignment_id) {
                  <div role="row" class="grid grid-cols-[1fr_auto_auto_auto] gap-3 py-3 text-[14px] text-ink"><span role="cell" class="font-semibold">{{ a.subject.name }}</span><span role="cell">{{ a.attendance.attendance_pct === null ? '—' : a.attendance.attendance_pct + ' %' }}</span><span role="cell">{{ a.attendance.unjustified_absences }}</span><span role="cell">{{ a.attendance.closed_session_records }}</span></div>
                }
              </div>
            }
          }
          @case ('calificaciones') {
            @if (d.analytics.by_assignment.length === 0) { <edu-empty-state title="Sin datos" description="Aún no hay calificaciones capturadas." /> }
            @else {
              <div role="table" aria-label="Calificaciones por materia" class="flex flex-col divide-y divide-border">
                <div role="row" class="grid grid-cols-[1fr_repeat(5,auto)] gap-3 py-2 text-[11px] font-bold uppercase tracking-[0.5px] text-muted"><span role="columnheader">Materia</span><span role="columnheader">Capturadas</span><span role="columnheader">Pendientes</span><span role="columnheader">NA</span><span role="columnheader">SA</span><span role="columnheader">DE/AU</span></div>
                @for (a of d.analytics.by_assignment; track a.teaching_assignment_id) {
                  <div role="row" class="grid grid-cols-[1fr_repeat(5,auto)] gap-3 py-3 text-[14px] text-ink"><span role="cell" class="font-semibold">{{ a.subject.name }}</span><span role="cell">{{ a.grades.units_graded }} / {{ a.grades.units_total }}</span><span role="cell">{{ a.grades.units_pending }}</span><span role="cell">{{ a.grades.na }}</span><span role="cell">{{ a.grades.sa }}</span><span role="cell">{{ a.grades.de + a.grades.au }}</span></div>
                }
              </div>
              <p class="m-0 pt-3 text-[11px] leading-4 text-muted">Solo se muestran las categorías por unidad que calcula el backend; el promedio y el estado de la materia no están definidos institucionalmente.</p>
            }
          }
          @case ('alertas') {
            @if (d.alerts.length === 0) { <edu-empty-state title="Sin alertas" description="No hay alertas abiertas en este grupo." /> }
            @else {
              <ul class="m-0 flex list-none flex-col divide-y divide-border p-0">
                @for (al of d.alerts; track al.id) {
                  <li class="flex flex-col gap-1 py-3"><span class="text-[14px] font-bold text-ink">{{ al.student.first_name }} {{ al.student.last_name }} · {{ al.rule_description }}</span><span class="text-[13px] text-muted">{{ al.message }}</span></li>
                }
              </ul>
            }
          }
        }
      } @else {
        <edu-empty-state title="Cargando…" description="Obteniendo los datos del grupo." />
      }
    </edu-section-card>
  `,
})
export class GroupTabPage {
  /** `data.tab` de la ruta (enlazado por `withComponentInputBinding`). */
  readonly tab = input<GroupTab>('materias');
  private readonly service = inject(GroupDetailService);
  protected readonly vm = this.service.vm;
  protected readonly title = computed(() => TITLES[this.tab()]);
  protected readonly teachers = computed(() => {
    const byTeacher = new Map<string, string[]>();
    for (const a of this.vm()?.assignments ?? []) byTeacher.set(a.teacher_name, [...(byTeacher.get(a.teacher_name) ?? []), a.subject_name]);
    return [...byTeacher].map(([name, subjects]) => ({ name, subjects }));
  });
}
