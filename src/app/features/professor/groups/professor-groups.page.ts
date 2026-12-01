import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideArrowRight } from '../../../shared/icons/lucide-icons';
import { forkJoin, of, switchMap, map } from 'rxjs';
import { ATTENDANCE_REPOSITORY } from '../../../core/data/attendance.repository';
import { GROUP_REPOSITORY } from '../../../core/data/group.repository';
import { SCHEDULE_REPOSITORY } from '../../../core/data/schedule.repository';
import { TERM_REPOSITORY } from '../../../core/data/term.repository';
import { BadgeComponent } from '../../../shared/components/badge/badge.component';
import { SearchInputComponent } from '../../../shared/components/form/search-input.component';
import { SelectComponent, SelectOption } from '../../../shared/components/form/select-field.component';
import { IconComponent } from '../../../shared/components/icon/icon.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { PaginationComponent } from '../../../shared/components/pagination/pagination.component';
import { ProgressBarComponent, ProgressTone } from '../../../shared/components/progress-bar/progress-bar.component';
import { EmptyStateComponent } from '../../../shared/components/state/empty-state.component';
import { LoadingStateComponent } from '../../../shared/components/state/loading-state.component';
import { AssignmentAttendanceSummary } from '../../../shared/models/attendance.model';
import { loadable } from '../../../shared/utils/loadable';
import { DAY_SHORT } from '../../../shared/utils/schedule-utils';
import { AssignmentCardVm, buildAssignmentCards, compactTime } from './professor-groups.vm';

const TILE = ['bg-success-bg text-success-fg', 'bg-warning-bg text-warning-fg', 'bg-danger-bg text-danger-fg', 'bg-info-bg text-info-fg', 'bg-purple-bg text-purple-fg', 'bg-neutral-bg text-ink'];
const ALL = 'ALL';

/**
 * Mis grupos y materias. Desktop: Figma 122:3. Mobile: Figma 176:258 (misma tarjeta en una columna). Cada tarjeta es una
 * asignación docente (materia × grupo) del docente autenticado: el mock solo devuelve las suyas. "Pasar asistencia" abre la
 * selección de asistencia con esa materia; el título abre sus calificaciones. El profesor NO modifica asignaciones (solo el Director).
 */
@Component({
  selector: 'edu-professor-groups-page',
  imports: [BadgeComponent, EmptyStateComponent, IconComponent, LoadingStateComponent, PageHeaderComponent, PaginationComponent, ProgressBarComponent, RouterLink, SearchInputComponent, SelectComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col gap-5 lg:gap-[22px]">
      <edu-page-header title="Mis grupos y materias" subtitle="Elige una materia para pasar asistencia." />
      <div class="flex flex-wrap items-center gap-2" role="search" aria-label="Filtros de materias">
        <edu-search-input class="min-w-0 flex-1 basis-[200px] lg:max-w-[260px]" label="Buscar por grupo o materia" placeholder="Buscar por grupo o tutor…" [value]="query()" (valueChange)="setQuery($event)" />
        <edu-select class="w-[150px]" ariaLabel="Periodo" [options]="termOptions()" [value]="termValue()" (valueChange)="setTerm($event)" />
      </div>

      @if (data.loading()) {
        <div class="grid gap-[10px] lg:grid-cols-3">@for (n of [1, 2, 3]; track n) { <div class="rounded-card border border-border bg-surface px-[21px] py-[17px]"><edu-loading-state label="Cargando tus materias…" /></div> }</div>
      } @else if (data.error(); as message) {
        <edu-empty-state title="No se pudieron cargar tus materias" [description]="message">
          <button type="button" class="rounded-button border border-border px-4 py-2 text-[13px] font-semibold text-ink hover:bg-canvas" (click)="data.reload()">Reintentar</button>
        </edu-empty-state>
      } @else if (filtered().length === 0) {
        <edu-empty-state title="Sin materias" description="No tienes materias asignadas que coincidan con la búsqueda o el periodo." />
      } @else {
        <ul class="m-0 grid list-none grid-cols-1 gap-[10px] p-0 lg:grid-cols-3" aria-label="Materias asignadas">
          @for (c of paged(); track c.id) {
            <li>
              <article class="flex h-full flex-col gap-4 rounded-card border border-border bg-surface px-[21px] py-[17px] shadow-card">
                <header class="flex items-start gap-3 border-b border-dashed border-border pb-3">
                  <span class="flex size-10 shrink-0 items-center justify-center rounded-tile text-[16px] font-bold leading-[normal]" [class]="tile(c)">{{ c.group }}</span>
                  <div class="flex min-w-0 flex-1 flex-col">
                    <h3 class="m-0 truncate text-[16px] font-bold leading-[normal] text-ink"><a [routerLink]="['/profesor/calificaciones', c.id]" class="hover:underline" [attr.aria-label]="'Calificaciones de ' + c.subject + ' ' + c.group">{{ c.subject }}</a></h3>
                    <p class="m-0 text-[12px] leading-[normal] text-muted">Grupo {{ c.group }} · {{ c.students }} alumnos</p>
                  </div>
                  @if (c.nextLabel; as next) { <edu-badge tone="success">{{ next }}</edu-badge> } @else if (!c.termActive) { <edu-badge tone="neutral">Periodo cerrado</edu-badge> }
                </header>
                <div class="flex flex-col gap-1">
                  <span class="text-[10px] font-semibold uppercase leading-[normal] tracking-[0.5px] text-muted">Horario</span>
                  <ul class="m-0 flex list-none flex-wrap gap-1 p-0">
                    @for (s of c.slots; track $index) { <li class="rounded-control bg-neutral-bg px-2 py-[3px] text-[10px] font-semibold leading-[normal] text-muted">{{ day(s.day) }} {{ compact(s.start) }} - {{ compact(s.end) }}</li> }
                    @empty { <li class="text-[12px] text-muted">Sin horario asignado.</li> }
                  </ul>
                </div>
                <div class="flex flex-col gap-1">
                  <div class="flex items-center justify-between"><span class="text-[10px] font-semibold uppercase leading-[normal] tracking-[0.5px] text-muted">Asistencia del grupo</span><span class="text-[12px] font-bold leading-[normal] text-ink">{{ pct(c.attendancePct) }}</span></div>
                  <edu-progress-bar [value]="c.attendancePct ?? 0" [tone]="tone(c.attendancePct)" [label]="'Asistencia del grupo ' + c.group" />
                </div>
                @if (c.termActive) {
                  <a [routerLink]="['/profesor/asistencia']" [queryParams]="{ materia: c.id }" class="mt-auto inline-flex h-11 w-full items-center justify-center gap-2 rounded-button bg-primary-strong text-[15px] font-semibold text-white hover:opacity-90">
                    Pasar asistencia <edu-icon [name]="arrow" [size]="18" />
                  </a>
                }
              </article>
            </li>
          }
        </ul>
        <edu-pagination class="rounded-card border border-border bg-surface shadow-card lg:border-0 lg:bg-transparent lg:shadow-none" noun="grupos" [total]="filtered().length" [shown]="paged().length" [(page)]="page" [(pageSize)]="pageSize" />
      }
    </div>
  `,
})
export class ProfessorGroupsPage {
  private readonly groupsRepo = inject(GROUP_REPOSITORY);
  private readonly schedulesRepo = inject(SCHEDULE_REPOSITORY);
  private readonly attendance = inject(ATTENDANCE_REPOSITORY);
  private readonly termsRepo = inject(TERM_REPOSITORY);

  protected readonly arrow = LucideArrowRight;
  protected readonly data = loadable(() =>
    forkJoin({
      assignments: this.groupsRepo.listAllAssignments(),
      groups: this.groupsRepo.list(),
      terms: this.termsRepo.list(),
      schedules: this.schedulesRepo.list(),
    }).pipe(
      switchMap((base) =>
        (base.assignments.length ? forkJoin(base.assignments.map((a) => this.attendance.assignmentSummary(a.id))) : of([] as AssignmentAttendanceSummary[])).pipe(
          map((summaries) => ({
            terms: base.terms,
            cards: buildAssignmentCards(base.assignments, base.groups, base.terms, base.schedules, new Map(summaries.map((s) => [s.teaching_assignment_id, s])), new Date()),
          })),
        ),
      ),
    ),
  );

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
    return this.cards().filter(
      (c) => (this.termValue() === ALL || c.termId === this.termValue()) && (!q || c.group.toLowerCase().includes(q) || c.subject.toLowerCase().includes(q)),
    );
  });
  protected readonly paged = computed(() => {
    const size = this.pageSize();
    const page = Math.min(this.page(), Math.max(1, Math.ceil(this.filtered().length / size)));
    return this.filtered().slice((page - 1) * size, page * size);
  });

  protected tile(c: AssignmentCardVm): string {
    return TILE[c.color % TILE.length];
  }
  protected day(d: number): string {
    return DAY_SHORT[d - 1];
  }
  protected compact(t: string): string {
    return compactTime(t);
  }
  protected pct(v: number | null): string {
    return v === null ? '—' : `${Math.round(v)}%`;
  }
  protected tone(v: number | null): ProgressTone {
    return (v ?? 0) >= 80 ? 'primary' : (v ?? 0) >= 60 ? 'warning' : 'danger';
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
