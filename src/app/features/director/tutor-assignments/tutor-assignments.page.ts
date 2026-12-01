import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { ANALYTICS_REPOSITORY } from '../../../core/data/analytics.repository';
import { DIRECTORY_REPOSITORY } from '../../../core/data/directory.repository';
import { GROUP_REPOSITORY } from '../../../core/data/group.repository';
import { TERM_REPOSITORY } from '../../../core/data/term.repository';
import { BadgeComponent } from '../../../shared/components/badge/badge.component';
import { SearchInputComponent } from '../../../shared/components/form/search-input.component';
import { SelectComponent, SelectOption } from '../../../shared/components/form/select-field.component';
import { SegmentedComponent } from '../../../shared/components/form/segmented.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { PaginationComponent } from '../../../shared/components/pagination/pagination.component';
import { EmptyStateComponent } from '../../../shared/components/state/empty-state.component';
import { LoadingStateComponent } from '../../../shared/components/state/loading-state.component';
import { ToastService } from '../../../shared/components/toast/toast.service';
import { Group } from '../../../shared/models/academic.model';
import { loadable } from '../../../shared/utils/loadable';
import { AssignTutorDialogComponent } from '../groups/assign-tutor-dialog.component';
import { GroupCardVm, buildGroupCards, matchesGroupQuery } from '../groups/groups.vm';

const ALL = 'ALL';
type Mode = 'all' | 'without' | 'with';

/**
 * Asignaciones de tutores (Director). SIN frame en Figma: extensión coherente del sistema de diseño actual (misma tabla, filtros,
 * paginación y modal que «Grupos»). Muestra cada grupo con su tutor, identifica los grupos SIN tutor y permite asignar o cambiar
 * el tutor con la operación real `PUT /api/academic/groups/{id}/tutor` (reutiliza `AssignTutorDialog`). Un periodo cerrado no
 * admite cambios (409 `term_closed`, también aquí); el backend permite retirar el tutor (`tutor_id: null`) y el diálogo ya lo ofrece.
 * El cambio es inmediato para el tutor: pierde o gana acceso al grupo en Tutoría, Analytics y Justificantes.
 */
@Component({
  selector: 'edu-tutor-assignments-page',
  imports: [AssignTutorDialogComponent, BadgeComponent, EmptyStateComponent, LoadingStateComponent, PageHeaderComponent, PaginationComponent, RouterLink, SearchInputComponent, SegmentedComponent, SelectComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col gap-5 lg:gap-[22px]">
      <edu-page-header title="Asignaciones de tutores" subtitle="Consulta qué tutor atiende cada grupo y asigna tutor a los grupos que no lo tienen." />

      <div class="flex flex-wrap items-center gap-2" role="search" aria-label="Filtros de asignaciones">
        <edu-search-input class="min-w-0 flex-1 basis-[200px] lg:max-w-[280px]" label="Buscar grupo o tutor" placeholder="Buscar por grupo o tutor…" [value]="query()" (valueChange)="set(query, $event)" />
        <edu-select class="w-[160px]" ariaLabel="Periodo" [options]="termOptions()" [value]="termValue()" (valueChange)="set(termFilter, $event)" />
        <edu-segmented label="Estado de la asignación" [options]="modeOptions()" [value]="mode()" (valueChange)="set(mode, $any($event))" />
      </div>

      @if (data.loading()) {
        <edu-loading-state label="Cargando asignaciones…" />
      } @else if (data.error(); as message) {
        <edu-empty-state title="No se pudieron cargar las asignaciones" [description]="message">
          <button type="button" class="rounded-button border border-border px-4 py-2 text-[13px] font-semibold text-ink hover:bg-canvas" (click)="data.reload()">Reintentar</button>
        </edu-empty-state>
      } @else if (filtered().length === 0) {
        <edu-empty-state title="Sin grupos" description="Ningún grupo coincide con los filtros seleccionados." />
      } @else {
        <div role="table" aria-label="Asignaciones de tutores" class="flex flex-col rounded-card border border-border bg-surface shadow-card">
          <div role="row" class="hidden grid-cols-[100px_1fr_1.2fr_80px_150px] gap-3 border-b border-border px-5 py-3 text-[11px] font-bold uppercase tracking-[0.5px] text-muted lg:grid">
            <span role="columnheader">Grupo</span><span role="columnheader">Periodo</span><span role="columnheader">Tutor</span><span role="columnheader">Alumnos</span><span role="columnheader">Acción</span>
          </div>
          @for (g of paged(); track g.id) {
            <div role="row" class="grid grid-cols-2 gap-x-3 gap-y-2 border-b border-dashed border-border px-5 py-4 last:border-b-0 lg:grid-cols-[100px_1fr_1.2fr_80px_150px] lg:items-center">
              <a role="cell" [routerLink]="['/director/grupos', g.id]" class="text-[15px] font-bold text-ink hover:underline" [attr.aria-label]="'Ver el detalle del grupo ' + g.code">{{ g.code }} <span class="font-normal text-muted">· {{ g.level }}°</span></a>
              <span role="cell" class="text-[13px] text-muted">{{ g.termName }}</span>
              <span role="cell" class="text-[14px] text-ink">
                @if (g.tutorName; as tutor) { {{ tutor }} } @else { <edu-badge tone="warning">Sin tutor</edu-badge> }
              </span>
              <span role="cell" class="text-[14px] text-ink">{{ g.students }}</span>
              <span role="cell">
                @if (g.termStatus !== 'closed') {
                  <button type="button" class="inline-flex h-9 items-center rounded-button border border-border bg-surface px-3 text-[13px] font-semibold text-ink hover:bg-canvas" [attr.aria-label]="(g.tutorName ? 'Cambiar tutor del grupo ' : 'Asignar tutor al grupo ') + g.code" (click)="assigning.set(g)">{{ g.tutorName ? 'Cambiar tutor' : 'Asignar tutor' }}</button>
                } @else { <edu-badge tone="neutral">Periodo cerrado</edu-badge> }
              </span>
            </div>
          }
        </div>
        <edu-pagination noun="grupos" [total]="filtered().length" [shown]="paged().length" [(page)]="page" [(pageSize)]="pageSize" />
      }
    </div>

    @if (assigning(); as target) {
      <edu-assign-tutor-dialog [open]="true" (openChange)="!$event && assigning.set(null)" [groupId]="target.id" [currentTutorId]="target.tutorId" [currentTutorName]="target.tutorName" (assigned)="onAssigned($event, target)" />
    }
  `,
})
export class TutorAssignmentsPage {
  private readonly termRepo = inject(TERM_REPOSITORY);
  private readonly groupRepo = inject(GROUP_REPOSITORY);
  private readonly analytics = inject(ANALYTICS_REPOSITORY);
  private readonly directory = inject(DIRECTORY_REPOSITORY);
  private readonly toast = inject(ToastService);

  protected readonly data = loadable(() =>
    forkJoin({ terms: this.termRepo.list(), groups: this.groupRepo.list(), overview: this.analytics.overview(), tutors: this.directory.tutors() }),
  );
  protected readonly query = signal('');
  protected readonly termFilter = signal<string | null>(null);
  protected readonly mode = signal<Mode>('all');
  protected readonly page = signal(1);
  protected readonly pageSize = signal(10);
  protected readonly assigning = signal<GroupCardVm | null>(null);

  private readonly terms = computed(() => this.data.value()?.terms ?? []);
  /** Valor inicial de PRESENTACIÓN: «todos» si hay varios periodos activos (no se oculta ninguno); el único activo si es uno. */
  protected readonly termValue = computed(() => {
    const active = this.terms().filter((t) => t.status === 'active');
    return this.termFilter() ?? (active.length === 1 ? active[0].id : ALL);
  });
  private readonly cards = computed(() => {
    const d = this.data.value();
    return d ? buildGroupCards(d.groups, d.overview, d.tutors, d.terms) : [];
  });
  private readonly inTerm = computed(() => this.cards().filter((c) => this.termValue() === ALL || c.termId === this.termValue()));
  protected readonly termOptions = computed<SelectOption[]>(() => [
    { value: ALL, label: 'Todos los periodos' },
    ...[...this.terms()].sort((a, b) => b.start_date.localeCompare(a.start_date)).map((t) => ({ value: t.id, label: t.name })),
  ]);
  protected readonly modeOptions = computed(() => {
    const c = this.inTerm();
    return [
      { value: 'all', label: `Todos · ${c.length}` },
      { value: 'without', label: `Sin tutor · ${c.filter((x) => !x.tutorId).length}` },
      { value: 'with', label: `Con tutor · ${c.filter((x) => !!x.tutorId).length}` },
    ];
  });
  protected readonly filtered = computed(() =>
    this.inTerm().filter((c) => matchesGroupQuery(c, this.query()) && (this.mode() === 'all' || (this.mode() === 'without' ? !c.tutorId : !!c.tutorId))),
  );
  protected readonly paged = computed(() => {
    const size = this.pageSize();
    const page = Math.min(this.page(), Math.max(1, Math.ceil(this.filtered().length / size)));
    return this.filtered().slice((page - 1) * size, page * size);
  });

  protected set<T>(target: { set(value: T): void }, value: T): void {
    target.set(value);
    this.page.set(1);
  }

  protected onAssigned(group: Group, previous: GroupCardVm): void {
    this.toast.success(group.tutor_id ? 'Tutor asignado' : 'Tutor retirado', `Grupo ${previous.code} actualizado.`);
    this.data.reload();
  }
}
