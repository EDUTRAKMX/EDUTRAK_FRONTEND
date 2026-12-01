import { APP_ENV } from '../../../core/config/app-config';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { LucideInfo } from '../../../shared/icons/lucide-icons';
import { BadgeComponent } from '../../../shared/components/badge/badge.component';
import { SearchInputComponent } from '../../../shared/components/form/search-input.component';
import { SelectComponent, SelectOption } from '../../../shared/components/form/select-field.component';
import { IconComponent } from '../../../shared/components/icon/icon.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { PaginationComponent } from '../../../shared/components/pagination/pagination.component';
import { EmptyStateComponent } from '../../../shared/components/state/empty-state.component';
import { LoadingStateComponent } from '../../../shared/components/state/loading-state.component';
import { StudentSubjectGrades } from '../../../shared/models/grades.model';
import { loadable } from '../../../shared/utils/loadable';
import { CATEGORY_TONE, ESTADO_TONE, estadoOf } from '../student-format';
import { StudentDataService, averageOf } from '../student-data.service';

const ALL = 'ALL';

/**
 * Mis calificaciones. Desktop: Figma 133:5148. Mobile: Figma 183:11207. Solo lectura y solo las PROPIAS (el repositorio
 * responde 403 a otro id). DISCREPANCIAS: Figma usa escala 0–10; el backend 0–100 con categorías NA (< 80), SA, DE y AU (= 100),
 * que se muestran junto a cada calificación. «Promedio», «Estado» y la «Tendencia reciente» son indicadores SIMULADOS (el backend
 * no define promedio final). Una unidad sin captura se muestra «—», nunca 0.
 */
@Component({
  selector: 'edu-student-grades-page',
  imports: [BadgeComponent, EmptyStateComponent, IconComponent, LoadingStateComponent, PageHeaderComponent, PaginationComponent, SearchInputComponent, SelectComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col gap-4 lg:gap-5">
      <edu-page-header title="Mis calificaciones" />
      @if (data.loading() && !data.value()) {
        <edu-loading-state label="Cargando tus calificaciones…" />
      } @else if (data.error(); as message) {
        <edu-empty-state title="No se pudieron cargar tus calificaciones" [description]="message">
          <button type="button" class="rounded-button border border-border px-4 py-2 text-[13px] font-semibold text-ink hover:bg-canvas" (click)="data.reload()">Reintentar</button>
        </edu-empty-state>
      } @else {
        <aside class="flex gap-3 rounded-card border border-border bg-surface px-4 py-3 shadow-card" role="note">
          <span class="flex size-8 shrink-0 items-center justify-center rounded-control bg-info-bg text-info-fg"><edu-icon [name]="icons.info" [size]="18" /></span>
          <div class="flex flex-col gap-[2px]"><p class="m-0 text-[14px] font-bold leading-[normal] text-ink">Tendencia reciente</p><p class="m-0 text-[12px] leading-5 text-muted">@if (derived) { {{ trend() }} El sistema muestra la tendencia, no emite un diagnóstico (indicador simulado). }Escala de 0 a 100: NA menor que 80, SA 80 a 89.99, DE 90 a 99.99 y AU 100.</p></div>
        </aside>

        <section class="flex min-w-0 flex-col gap-3 rounded-card border border-border bg-surface px-4 py-4 shadow-card-lg" aria-label="Calificaciones por materia">
          <div class="flex flex-col gap-2 lg:flex-row lg:items-center" role="search">
            <edu-search-input class="min-w-0 lg:flex-1 lg:max-w-[360px]" label="Buscar materia" placeholder="Buscar materia…" [value]="query()" (valueChange)="setQuery($event)" />
            @if (termOptions().length > 2) { <edu-select class="w-full lg:w-[200px]" ariaLabel="Filtrar por periodo" [options]="termOptions()" [value]="term()" (valueChange)="setTerm($event)" /> }
          </div>
          @if (filtered().length === 0) {
            <edu-empty-state title="Sin materias" [description]="query() ? 'Ninguna materia coincide con la búsqueda.' : 'No tienes materias inscritas.'" />
          } @else {
            <div role="table" aria-label="Calificaciones" class="flex flex-col gap-3 lg:gap-0">
              <div role="row" class="hidden grid-cols-[minmax(0,1.5fr)_repeat(3,minmax(0,1fr))_90px_130px] items-center gap-2 border-y border-border bg-canvas px-3 py-3 text-[11px] font-semibold uppercase tracking-[0.5px] text-muted lg:grid">
                <span role="columnheader">Materia</span><span role="columnheader" class="text-center">U1</span><span role="columnheader" class="text-center">U2</span><span role="columnheader" class="text-center">U3</span><span role="columnheader" class="text-center" title="Indicador simulado">Promedio</span><span role="columnheader" title="Indicador simulado">Estado</span>
              </div>
              @for (s of paged(); track s.subject_enrollment_id) {
                <div role="row" class="flex flex-col gap-3 rounded-card border border-border bg-surface px-4 py-3 shadow-card lg:grid lg:grid-cols-[minmax(0,1.5fr)_repeat(3,minmax(0,1fr))_90px_130px] lg:items-center lg:gap-2 lg:rounded-none lg:border-0 lg:border-b lg:px-3 lg:shadow-none">
                  <span role="cell" class="flex items-center justify-between gap-2"><span class="text-[14px] font-bold leading-[normal] text-ink">{{ s.subject.name }}</span><edu-badge class="lg:hidden" [tone]="estadoTone[estado(s)]">{{ estado(s) }}</edu-badge></span>
                  <span role="cell" class="grid grid-cols-4 gap-2 text-center lg:contents">
                    @for (u of s.units; track u.subject_unit_id) {
                      <span class="flex flex-col items-center gap-[2px]">
                        <span class="text-[10px] font-semibold uppercase text-muted lg:hidden">U{{ u.unit_number }}</span>
                        @if (u.grade; as g) { <span class="text-[14px] font-bold text-ink">{{ g.score }}</span><span class="rounded-full px-2 py-[1px] text-[10px] font-bold" [class]="catTone[g.category]" [attr.aria-label]="'Categoría ' + g.category">{{ g.category }}</span> }
                        @else { <span class="text-[14px] font-bold text-muted" aria-label="Sin captura">—</span><span class="text-[10px] text-muted">Pendiente</span> }
                      </span>
                    }
                    <span class="flex flex-col items-center gap-[2px]"><span class="text-[10px] font-semibold uppercase text-muted lg:hidden">Prom.</span><span class="text-[14px] font-bold text-ink" title="Indicador simulado">{{ derived ? avg(s) : '—' }}</span></span>
                  </span>
                  <span role="cell" class="hidden lg:inline">@if (derived) { <edu-badge [tone]="estadoTone[estado(s)]">{{ estado(s) }}</edu-badge> } @else { <span class="text-muted" title="Sin definición institucional">—</span> }</span>
                </div>
              }
            </div>
            <edu-pagination class="rounded-card border border-border bg-surface shadow-card lg:rounded-none lg:border-0 lg:border-t lg:shadow-none" noun="materias" [total]="filtered().length" [shown]="paged().length" [(page)]="page" [(pageSize)]="pageSize" />
            <p class="m-0 text-[11px] leading-4 text-muted">@if (derived) { Promedio y estado son indicadores simulados: el backend solo define la categoría por unidad. } @else { El promedio y el estado de la materia no están definidos institucionalmente: solo se muestra la categoría de cada unidad que calcula el backend. } Solo lectura: las calificaciones las captura el profesor.</p>
          }
        </section>
      }
    </div>
  `,
})
export class StudentGradesPage {
  private readonly service = inject(StudentDataService);
  protected readonly icons = { info: LucideInfo };
  protected readonly estadoTone = ESTADO_TONE;
  protected readonly catTone = CATEGORY_TONE;
  protected readonly data = loadable(() => this.service.sheet());
  protected readonly query = signal('');
  protected readonly termFilter = signal<string | null>(null);
  protected readonly page = signal(1);
  protected readonly pageSize = signal(10);

  private readonly rows = computed<readonly StudentSubjectGrades[]>(() => this.data.value()?.data ?? []);
  protected readonly termOptions = computed<SelectOption[]>(() => {
    const seen = new Map<string, string>();
    for (const r of this.rows()) seen.set(r.academic_term.id, r.academic_term.name);
    return [{ value: ALL, label: 'Todos los periodos' }, ...[...seen].map(([value, label]) => ({ value, label }))];
  });
  protected readonly term = computed(() => this.termFilter() ?? ALL);
  protected readonly filtered = computed(() => {
    const q = this.query().trim().toLowerCase();
    return this.rows().filter((s) => (this.term() === ALL || s.academic_term.id === this.term()) && (!q || s.subject.name.toLowerCase().includes(q)));
  });
  protected readonly paged = computed(() => {
    const size = this.pageSize();
    const page = Math.min(this.page(), Math.max(1, Math.ceil(this.filtered().length / size)));
    return this.filtered().slice((page - 1) * size, page * size);
  });
  /** «U1 91 → U2 84 → U3 68»: promedio por unidad de todas las materias (simulado). */
  protected readonly trend = computed(() => {
    const perUnit = new Map<number, number[]>();
    for (const s of this.filtered()) for (const u of s.units) if (u.grade) perUnit.set(u.unit_number, [...(perUnit.get(u.unit_number) ?? []), u.grade.score]);
    const parts = [...perUnit.keys()].sort((a, b) => a - b).map((n) => `U${n} ${Math.round(averageOf(perUnit.get(n) as number[]) as number)}`);
    return parts.length ? parts.join(' → ') + '.' : 'Aún no hay calificaciones capturadas.';
  });

  /** Promedio/estado/tendencia derivados en el navegador: solo en la demostración (sin definición institucional). */
  protected readonly derived = inject(APP_ENV).dataSource !== 'http';
  protected estado = (s: StudentSubjectGrades) => estadoOf(s.units.map((u) => u.grade?.score ?? null));
  protected avg = (s: StudentSubjectGrades): string => {
    const v = averageOf(s.units.flatMap((u) => (u.grade ? [u.grade.score] : [])));
    return v === null ? '—' : v.toFixed(1);
  };
  protected setQuery(v: string): void { this.query.set(v); this.page.set(1); }
  protected setTerm(v: string): void { this.termFilter.set(v); this.page.set(1); }
}
