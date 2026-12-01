import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { BadgeComponent } from '../../../shared/components/badge/badge.component';
import { SearchInputComponent } from '../../../shared/components/form/search-input.component';
import { SelectComponent, SelectOption } from '../../../shared/components/form/select-field.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { PaginationComponent } from '../../../shared/components/pagination/pagination.component';
import { EmptyStateComponent } from '../../../shared/components/state/empty-state.component';
import { LoadingStateComponent } from '../../../shared/components/state/loading-state.component';
import { loadable } from '../../../shared/utils/loadable';
import { ProfessorAssignmentsService } from '../professor-assignments.service';
import { AssignmentCardVm } from '../groups/professor-groups.vm';

const TILE = ['bg-success-bg text-success-fg', 'bg-warning-bg text-warning-fg', 'bg-danger-bg text-danger-fg', 'bg-info-bg text-info-fg', 'bg-purple-bg text-purple-fg', 'bg-neutral-bg text-ink'];
const ALL = 'ALL';

/**
 * Calificaciones: selección de materia. Desktop: Figma 128:2163 (chip de próxima clase). Mobile: Figma 176:687 (estado
 * Activa / Finalizada). Cada tarjeta abre la captura de esa asignación (solo las del docente autenticado).
 */
@Component({
  selector: 'edu-grades-list-page',
  imports: [BadgeComponent, EmptyStateComponent, LoadingStateComponent, PageHeaderComponent, PaginationComponent, RouterLink, SearchInputComponent, SelectComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col gap-5 lg:gap-[22px]">
      <edu-page-header title="Calificaciones" subtitle="Elige una materia para ver más detalles." />
      <div class="flex flex-wrap items-center gap-2" role="search" aria-label="Filtros de materias">
        <edu-search-input class="min-w-0 flex-1 basis-[200px] lg:max-w-[260px]" label="Buscar por grupo o materia" placeholder="Buscar por grupo o tutor…" [value]="query()" (valueChange)="setQuery($event)" />
        <edu-select class="w-[150px]" ariaLabel="Periodo" [options]="termOptions()" [value]="termValue()" (valueChange)="setTerm($event)" />
      </div>
      @if (data.loading()) {
        <div class="grid grid-cols-1 gap-[10px] lg:grid-cols-3">@for (n of [1, 2, 3]; track n) { <div class="rounded-card border border-border bg-surface px-[21px] py-[17px]"><edu-loading-state label="Cargando tus materias…" /></div> }</div>
      } @else if (data.error(); as message) {
        <edu-empty-state title="No se pudieron cargar tus materias" [description]="message">
          <button type="button" class="rounded-button border border-border px-4 py-2 text-[13px] font-semibold text-ink hover:bg-canvas" (click)="data.reload()">Reintentar</button>
        </edu-empty-state>
      } @else if (filtered().length === 0) {
        <edu-empty-state title="Sin materias" description="No tienes materias asignadas que coincidan con la búsqueda o el periodo." />
      } @else {
        <ul class="m-0 grid list-none grid-cols-1 gap-[10px] p-0 lg:grid-cols-3" aria-label="Materias para calificar">
          @for (c of paged(); track c.id) {
            <li class="min-w-0">
              <a [routerLink]="['/profesor/calificaciones', c.id]" class="flex items-center gap-3 rounded-card border border-border bg-surface px-[17px] py-[14px] shadow-card hover:bg-canvas" [attr.aria-label]="'Calificaciones de ' + c.subject + ' grupo ' + c.group">
                <span class="flex size-10 shrink-0 items-center justify-center rounded-tile text-[16px] font-bold leading-[normal]" [class]="tile(c)">{{ c.group }}</span>
                <span class="flex min-w-0 flex-1 flex-col"><span class="truncate text-[15px] font-bold leading-[normal] text-ink">{{ c.subject }}</span><span class="text-[12px] leading-[normal] text-muted">Grupo {{ c.group }} · {{ c.students }} alumnos</span></span>
                @if (c.nextLabel; as next) { <edu-badge tone="success" class="hidden lg:inline-flex">{{ next }}</edu-badge> }
                <edu-badge [tone]="c.termActive ? 'success' : 'neutral'" [class]="c.nextLabel ? 'lg:hidden' : ''">{{ c.termActive ? 'Activa' : 'Finalizada' }}</edu-badge>
              </a>
            </li>
          }
        </ul>
        <edu-pagination class="rounded-card border border-border bg-surface shadow-card lg:border-0 lg:bg-transparent lg:shadow-none" noun="grupos" [total]="filtered().length" [shown]="paged().length" [(page)]="page" [(pageSize)]="pageSize" />
      }
    </div>
  `,
})
export class GradesListPage {
  private readonly service = inject(ProfessorAssignmentsService);
  protected readonly data = loadable(() => this.service.cards());
  protected readonly query = signal('');
  private readonly termFilter = signal<string | null>(null);
  protected readonly page = signal(1);
  protected readonly pageSize = signal(10);

  private readonly cards = computed<AssignmentCardVm[]>(() => this.data.value()?.cards ?? []);
  /** Con VARIOS periodos activos (el backend lo permite) no se oculta ninguno: por defecto «todos»; con uno solo, ese periodo. */
  private readonly defaultTerm = computed(() => {
    const active = [...new Set(this.cards().filter((c) => c.termActive).map((c) => c.termId))];
    return active.length === 1 ? active[0] : ALL;
  });
  protected readonly termValue = computed(() => this.termFilter() ?? this.defaultTerm());
  protected readonly termOptions = computed<SelectOption[]>(() => {
    const seen = new Map<string, string>();
    for (const c of this.cards()) seen.set(c.termId, c.termName);
    return [{ value: ALL, label: 'Todos los periodos' }, ...[...seen].map(([value, label]) => ({ value, label }))];
  });
  protected readonly filtered = computed(() => {
    const q = this.query().trim().toLowerCase();
    return this.cards().filter((c) => (this.termValue() === ALL || c.termId === this.termValue()) && (!q || c.group.toLowerCase().includes(q) || c.subject.toLowerCase().includes(q)));
  });
  protected readonly paged = computed(() => {
    const size = this.pageSize();
    const page = Math.min(this.page(), Math.max(1, Math.ceil(this.filtered().length / size)));
    return this.filtered().slice((page - 1) * size, page * size);
  });
  protected tile(c: AssignmentCardVm): string {
    return TILE[c.color % TILE.length];
  }
  protected setQuery(v: string): void {
    this.query.set(v);
    this.page.set(1);
  }
  protected setTerm(v: string): void {
    this.termFilter.set(v);
    this.page.set(1);
  }
}
