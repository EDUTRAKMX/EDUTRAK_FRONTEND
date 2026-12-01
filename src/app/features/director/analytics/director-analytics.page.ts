import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Observable, of } from 'rxjs';
import { ANALYTICS_REPOSITORY } from '../../../core/data/analytics.repository';
import { TERM_REPOSITORY } from '../../../core/data/term.repository';
import { BadgeComponent } from '../../../shared/components/badge/badge.component';
import { SearchInputComponent } from '../../../shared/components/form/search-input.component';
import { SelectComponent, SelectOption } from '../../../shared/components/form/select-field.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { ProgressBarComponent } from '../../../shared/components/progress-bar/progress-bar.component';
import { SectionCardComponent } from '../../../shared/components/section-card/section-card.component';
import { EmptyStateComponent } from '../../../shared/components/state/empty-state.component';
import { LoadingStateComponent } from '../../../shared/components/state/loading-state.component';
import { GroupAnalytics, GradesSummary, GroupOverview } from '../../../shared/models/analytics.model';
import { loadable } from '../../../shared/utils/loadable';

const ALL = 'ALL';
const sum = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);

/**
 * Analytics del Director. SIN frame en Figma: extensión del sistema de diseño actual (tarjetas, tablas, barras de progreso). Solo
 * muestra lo que el backend calcula (`GET /api/analytics/overview` y `/groups/{id}`, una llamada por vista, sin N+1): asistencia,
 * calificaciones por categoría de unidad (NA/SA/DE/AU), alertas y justificantes. NO calcula promedios, tendencias ni severidades
 * (sin definición institucional). Los totales de varios grupos suman cifras absolutas; los porcentajes son los de cada grupo.
 */
@Component({
  selector: 'edu-director-analytics-page',
  imports: [BadgeComponent, EmptyStateComponent, LoadingStateComponent, PageHeaderComponent, ProgressBarComponent, RouterLink, SearchInputComponent, SectionCardComponent, SelectComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col gap-5 lg:gap-[22px]">
      <edu-page-header title="Analytics" subtitle="Indicadores académicos reales de asistencia, calificaciones y alertas por periodo y grupo." />

      <div class="flex flex-wrap items-center gap-2" role="group" aria-label="Filtros de analytics">
        <edu-select class="w-[170px]" ariaLabel="Periodo" [options]="termOptions()" [value]="termValue()" (valueChange)="setTerm($event)" />
        <edu-select class="w-[190px]" ariaLabel="Grupo" [options]="groupOptions()" [value]="groupValue()" (valueChange)="groupFilter.set($event)" />
      </div>

      @if (overview.loading()) {
        <edu-loading-state label="Cargando indicadores…" />
      } @else if (overview.error(); as message) {
        <edu-empty-state title="No se pudieron cargar los indicadores" [description]="message">
          <button type="button" class="rounded-button border border-border px-4 py-2 text-[13px] font-semibold text-ink hover:bg-canvas" (click)="overview.reload()">Reintentar</button>
        </edu-empty-state>
      } @else if (rows().length === 0) {
        <edu-empty-state title="Sin grupos" description="No hay grupos en el periodo seleccionado." />
      } @else if (groupValue() === 'ALL') {
        <section class="grid grid-cols-2 gap-[10px] lg:grid-cols-4" aria-label="Totales del periodo">
          @for (k of totals(); track k.label) {
            <div class="flex flex-col gap-1 rounded-card border border-border bg-surface px-4 py-3 shadow-card"><span class="text-[12px] text-muted">{{ k.label }}</span><span class="text-[24px] font-bold text-ink">{{ k.value }}</span></div>
          }
        </section>
        <edu-section-card title="Comparación por grupo">
          <div role="table" aria-label="Indicadores por grupo" class="flex flex-col divide-y divide-border">
            <div role="row" class="hidden grid-cols-[90px_70px_minmax(120px,1fr)_100px_1.2fr_80px_80px] gap-3 py-2 text-[11px] font-bold uppercase tracking-[0.5px] text-muted lg:grid"><span role="columnheader">Grupo</span><span role="columnheader">Alumnos</span><span role="columnheader">Asistencia</span><span role="columnheader">Faltas sin justificar</span><span role="columnheader">Unidades por categoría</span><span role="columnheader">Alertas</span><span role="columnheader">Justif. pend.</span></div>
            @for (g of rows(); track g.group.id) {
              <div role="row" class="grid grid-cols-2 gap-x-3 gap-y-2 py-3 lg:grid-cols-[90px_70px_minmax(120px,1fr)_100px_1.2fr_80px_80px] lg:items-center">
                <a role="cell" [routerLink]="['/director/grupos', g.group.id]" class="text-[14px] font-bold text-ink hover:underline">{{ g.group.code }}</a>
                <span role="cell" class="text-[13px] text-ink">{{ g.active_students }} alumnos</span>
                <span role="cell">@if (g.attendance.attendance_pct === null) { <span class="text-[13px] text-muted">Sin sesiones cerradas</span> } @else { <edu-progress-bar [value]="g.attendance.attendance_pct" [label]="'Asistencia del grupo ' + g.group.code" /><span class="text-[12px] text-muted">{{ g.attendance.attendance_pct }} %</span> }</span>
                <span role="cell" class="text-[13px] text-ink">{{ g.attendance.unjustified_absences }}</span>
                <span role="cell" class="flex flex-col gap-1">
                  <span class="flex h-2 overflow-hidden rounded-full bg-neutral-bg" role="img" [attr.aria-label]="distLabel(g.grades)">
                    @for (s of segments(g.grades); track s.key) { <span [class]="s.cls" [style.width.%]="s.pct"></span> }
                  </span>
                  <span class="text-[11px] text-muted">{{ distLabel(g.grades) }}</span>
                </span>
                <span role="cell">@if (g.open_alerts > 0) { <edu-badge tone="warning">{{ g.open_alerts }}</edu-badge> } @else { <edu-badge tone="neutral">0</edu-badge> }</span>
                <span role="cell" class="text-[13px] text-ink">{{ g.justifications.pending_tutor + g.justifications.pending_teacher }}</span>
              </div>
            }
          </div>
          <p class="m-0 pt-3 text-[11px] leading-4 text-muted">NA &lt; 80 · SA 80–89.99 · DE 90–99.99 · AU 100 (categoría por unidad que calcula el backend). No se muestran promedios ni estados de materia: no están definidos institucionalmente.</p>
        </edu-section-card>
      } @else {
        @if (detail.loading()) {
          <edu-loading-state label="Cargando el grupo…" />
        } @else if (detail.error(); as message) {
          <edu-empty-state title="No se pudo cargar el grupo" [description]="message">
            <button type="button" class="rounded-button border border-border px-4 py-2 text-[13px] font-semibold text-ink hover:bg-canvas" (click)="detail.reload()">Reintentar</button>
          </edu-empty-state>
        } @else if (detail.value(); as g) {
          <section class="grid grid-cols-2 gap-[10px] lg:grid-cols-4" aria-label="Indicadores del grupo">
            @for (k of groupKpis(g); track k.label) {
              <div class="flex flex-col gap-1 rounded-card border border-border bg-surface px-4 py-3 shadow-card"><span class="text-[12px] text-muted">{{ k.label }}</span><span class="text-[24px] font-bold text-ink">{{ k.value }}</span></div>
            }
          </section>
          <edu-section-card title="Calificaciones por categoría de unidad">
            <span class="flex h-3 overflow-hidden rounded-full bg-neutral-bg" role="img" [attr.aria-label]="distLabel(g.grades)">
              @for (s of segments(g.grades); track s.key) { <span [class]="s.cls" [style.width.%]="s.pct"></span> }
            </span>
            <p class="m-0 pt-2 text-[12px] text-muted">{{ distLabel(g.grades) }} · {{ g.grades.units_pending }} unidades pendientes</p>
          </edu-section-card>
          <edu-section-card title="Por materia">
            <div role="table" aria-label="Indicadores por materia" class="flex flex-col divide-y divide-border">
              <div role="row" class="grid grid-cols-[1fr_90px_110px_110px] gap-3 py-2 text-[11px] font-bold uppercase tracking-[0.5px] text-muted"><span role="columnheader">Materia</span><span role="columnheader">Asistencia</span><span role="columnheader">Capturadas</span><span role="columnheader">NA / SA / DE+AU</span></div>
              @for (a of g.by_assignment; track a.teaching_assignment_id) {
                <div role="row" class="grid grid-cols-[1fr_90px_110px_110px] gap-3 py-3 text-[13px] text-ink"><span role="cell" class="font-semibold">{{ a.subject.name }}</span><span role="cell">{{ a.attendance.attendance_pct === null ? '—' : a.attendance.attendance_pct + ' %' }}</span><span role="cell">{{ a.grades.units_graded }} / {{ a.grades.units_total }}</span><span role="cell">{{ a.grades.na }} / {{ a.grades.sa }} / {{ a.grades.de + a.grades.au }}</span></div>
              }
            </div>
          </edu-section-card>
          <edu-section-card title="Por alumno">
            <edu-search-input class="mb-3 block max-w-[280px]" label="Buscar alumno" placeholder="Buscar por matrícula o nombre…" [value]="query()" (valueChange)="query.set($event)" />
            @if (students().length === 0) { <edu-empty-state title="Sin alumnos" description="Ningún alumno coincide con la búsqueda." /> }
            @else {
              <div role="table" aria-label="Indicadores por alumno" class="flex flex-col divide-y divide-border">
                <div role="row" class="grid grid-cols-[1fr_80px_90px_80px_80px] gap-3 py-2 text-[11px] font-bold uppercase tracking-[0.5px] text-muted"><span role="columnheader">Alumno</span><span role="columnheader">Asistencia</span><span role="columnheader">Faltas s/j</span><span role="columnheader">Unid. NA</span><span role="columnheader">Alertas</span></div>
                @for (s of students(); track s.student.id) {
                  <div role="row" class="grid grid-cols-[1fr_80px_90px_80px_80px] gap-3 py-3 text-[13px] text-ink"><span role="cell" class="font-semibold">{{ s.student.first_name }} {{ s.student.last_name }} <span class="font-normal text-muted">{{ s.student.institutional_number }}</span></span><span role="cell">{{ s.attendance_pct === null ? '—' : s.attendance_pct + ' %' }}</span><span role="cell">{{ s.unjustified_absences }}</span><span role="cell">{{ s.na_units }}</span><span role="cell">{{ s.open_alerts }}</span></div>
                }
              </div>
            }
            <p class="m-0 pt-3 text-[12px]"><a [routerLink]="['/director/alertas']" [queryParams]="{ grupo: g.group.id }" class="font-semibold text-primary-strong hover:underline">Ver las alertas de este grupo</a></p>
          </edu-section-card>
        }
      }
    </div>
  `,
})
export class DirectorAnalyticsPage {
  private readonly terms = inject(TERM_REPOSITORY);
  private readonly analytics = inject(ANALYTICS_REPOSITORY);

  protected readonly termList = loadable(() => this.terms.list());
  protected readonly termFilter = signal<string | null>(null);
  protected readonly groupFilter = signal<string>(ALL);
  protected readonly query = signal('');

  /** Valor inicial de PRESENTACIÓN: el periodo activo más reciente (la lista llega ordenada); el usuario puede cambiarlo. */
  protected readonly termValue = computed(() => {
    const list = this.termList.value() ?? [];
    return this.termFilter() ?? list.find((t) => t.status === 'active')?.id ?? list[0]?.id ?? '';
  });
  protected readonly termOptions = computed<SelectOption[]>(() => (this.termList.value() ?? []).map((t) => ({ value: t.id, label: t.name })));

  /** Una sola consulta por periodo (`overview`); recarga al cambiar el periodo. */
  protected readonly overview = loadable(() => (this.termValue() ? this.analytics.overview({ academic_term_id: this.termValue() }) : of([] as GroupOverview[])));
  protected readonly rows = computed<readonly GroupOverview[]>(() => this.overview.value() ?? []);
  protected readonly groupOptions = computed<SelectOption[]>(() => [{ value: ALL, label: 'Todos los grupos' }, ...this.rows().map((g) => ({ value: g.group.id, label: `${g.group.code} · ${g.group.level}° cuatrimestre` }))]);
  protected readonly groupValue = computed(() => (this.rows().some((g) => g.group.id === this.groupFilter()) ? this.groupFilter() : ALL));

  private readonly detailSource = (): Observable<GroupAnalytics | null> => (this.groupValue() === ALL ? of(null) : this.analytics.group(this.groupValue()));
  protected readonly detail = loadable(() => this.detailSource());

  constructor() {
    // Recarga el detalle al cambiar de grupo y la comparación al cambiar de periodo (cancelando la consulta anterior).
    effect(() => {
      this.groupValue();
      untracked(() => this.detail.reload());
    });
    effect(() => {
      this.termValue();
      untracked(() => this.overview.reload());
    });
  }

  protected setTerm(id: string): void {
    this.termFilter.set(id);
    this.groupFilter.set(ALL);
  }

  protected readonly totals = computed(() => {
    const r = this.rows();
    return [
      { label: 'Grupos', value: String(r.length) },
      { label: 'Alumnos activos', value: String(sum(r.map((g) => g.active_students))) },
      { label: 'Faltas sin justificar', value: String(sum(r.map((g) => g.attendance.unjustified_absences))) },
      { label: 'Alertas abiertas', value: String(sum(r.map((g) => g.open_alerts))) },
    ];
  });

  protected groupKpis(g: GroupAnalytics): readonly { label: string; value: string }[] {
    return [
      { label: 'Alumnos activos', value: String(g.active_students) },
      { label: 'Asistencia', value: g.attendance.attendance_pct === null ? '—' : `${g.attendance.attendance_pct} %` },
      { label: 'Faltas sin justificar', value: String(g.attendance.unjustified_absences) },
      { label: 'Alertas abiertas', value: String(g.open_alerts) },
    ];
  }

  protected readonly students = computed(() => {
    const q = this.query().trim().toLowerCase();
    return (this.detail.value()?.students ?? []).filter((s) => !q || `${s.student.first_name} ${s.student.last_name}`.toLowerCase().includes(q) || s.student.institutional_number.includes(q));
  });

  protected distLabel(g: GradesSummary): string {
    return `NA ${g.na} · SA ${g.sa} · DE ${g.de} · AU ${g.au}`;
  }

  protected segments(g: GradesSummary): readonly { key: string; pct: number; cls: string }[] {
    const total = g.na + g.sa + g.de + g.au;
    if (total === 0) return [];
    return [
      { key: 'na', pct: (g.na / total) * 100, cls: 'bg-danger-fg' },
      { key: 'sa', pct: (g.sa / total) * 100, cls: 'bg-warning-fg' },
      { key: 'de', pct: (g.de / total) * 100, cls: 'bg-info-fg' },
      { key: 'au', pct: (g.au / total) * 100, cls: 'bg-success-fg' },
    ];
  }
}
