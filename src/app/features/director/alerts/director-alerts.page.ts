import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { forkJoin } from 'rxjs';
import { ANALYTICS_REPOSITORY, listAllAlerts } from '../../../core/data/analytics.repository';
import { GROUP_REPOSITORY } from '../../../core/data/group.repository';
import { TERM_REPOSITORY } from '../../../core/data/term.repository';
import { ApiError } from '../../../core/data/api-error';
import { BadgeComponent, Tone } from '../../../shared/components/badge/badge.component';
import { DialogComponent } from '../../../shared/components/dialog/dialog.component';
import { SearchInputComponent } from '../../../shared/components/form/search-input.component';
import { SelectComponent, SelectOption } from '../../../shared/components/form/select-field.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { PaginationComponent } from '../../../shared/components/pagination/pagination.component';
import { EmptyStateComponent } from '../../../shared/components/state/empty-state.component';
import { LoadingStateComponent } from '../../../shared/components/state/loading-state.component';
import { ToastService } from '../../../shared/components/toast/toast.service';
import { Alert, AlertRule, AlertStatus } from '../../../shared/models/analytics.model';
import { RULE_TITLE, STATUS_LABEL, evidenceSummary } from '../../../shared/utils/alert-presentation';
import { loadable } from '../../../shared/utils/loadable';

const ALL = 'ALL';
const RULES = Object.keys(RULE_TITLE) as AlertRule[];

/**
 * Alertas del Director. SIN frame en Figma: extensión del sistema de diseño actual. Lista las alertas PERSISTIDAS que el backend
 * permite ver al Director (`GET /api/analytics/alerts`, todas las páginas) con filtros de periodo, grupo, estado y tipo, búsqueda
 * por alumno, detalle con la evidencia que explica el riesgo y fechas de evaluación. El recálculo (`POST …/recalculate`, UN grupo,
 * idempotente) está disponible cuando hay un grupo elegido. NO hay resolución manual (sin regla institucional), no se muestran
 * severidades inventadas y no se modifican los umbrales del MVP.
 */
@Component({
  selector: 'edu-director-alerts-page',
  imports: [BadgeComponent, DialogComponent, EmptyStateComponent, LoadingStateComponent, PageHeaderComponent, PaginationComponent, SearchInputComponent, SelectComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col gap-5 lg:gap-[22px]">
      <edu-page-header title="Alertas" subtitle="Alertas académicas persistidas, con la evidencia que explica cada riesgo.">
        <button slot="action" type="button" class="inline-flex h-10 items-center rounded-button bg-primary-strong px-4 text-[14px] font-semibold text-white hover:opacity-90 disabled:opacity-50" [disabled]="groupValue() === 'ALL' || recalculating()" (click)="recalculate()" [attr.title]="groupValue() === 'ALL' ? 'Elige un grupo para recalcular sus alertas' : null">{{ recalculating() ? 'Recalculando…' : 'Recalcular alertas del grupo' }}</button>
      </edu-page-header>

      <div class="flex flex-wrap items-center gap-2" role="search" aria-label="Filtros de alertas">
        <edu-search-input class="min-w-0 flex-1 basis-[200px] lg:max-w-[260px]" label="Buscar alumno" placeholder="Buscar por alumno o matrícula…" [value]="query()" (valueChange)="set(query, $event)" />
        <edu-select class="w-[160px]" ariaLabel="Periodo" [options]="termOptions()" [value]="termValue()" (valueChange)="setTerm($event)" />
        <edu-select class="w-[150px]" ariaLabel="Grupo" [options]="groupOptions()" [value]="groupValue()" (valueChange)="set(groupFilter, $event)" />
        <edu-select class="w-[150px]" ariaLabel="Estado" [options]="statusOptions" [value]="status()" (valueChange)="set(status, $event)" />
        <edu-select class="w-[220px]" ariaLabel="Tipo de alerta" [options]="ruleOptions" [value]="rule()" (valueChange)="set(rule, $event)" />
      </div>

      @if (data.loading()) {
        <edu-loading-state label="Cargando alertas…" />
      } @else if (data.error(); as message) {
        <edu-empty-state title="No se pudieron cargar las alertas" [description]="message">
          <button type="button" class="rounded-button border border-border px-4 py-2 text-[13px] font-semibold text-ink hover:bg-canvas" (click)="data.reload()">Reintentar</button>
        </edu-empty-state>
      } @else if (filtered().length === 0) {
        <edu-empty-state title="Sin alertas" description="No hay alertas que coincidan con los filtros." />
      } @else {
        <div role="table" aria-label="Alertas" class="flex flex-col rounded-card border border-border bg-surface shadow-card">
          <div role="row" class="hidden grid-cols-[1.3fr_1.4fr_90px_110px_130px_90px] gap-3 border-b border-border px-5 py-3 text-[11px] font-bold uppercase tracking-[0.5px] text-muted lg:grid"><span role="columnheader">Alumno</span><span role="columnheader">Tipo y evidencia</span><span role="columnheader">Grupo</span><span role="columnheader">Estado</span><span role="columnheader">Evaluada</span><span role="columnheader">Detalle</span></div>
          @for (a of paged(); track a.id) {
            <div role="row" class="grid grid-cols-2 gap-x-3 gap-y-2 border-b border-dashed border-border px-5 py-4 last:border-b-0 lg:grid-cols-[1.3fr_1.4fr_90px_110px_130px_90px] lg:items-center">
              <span role="cell" class="text-[14px] font-bold text-ink">{{ a.student.first_name }} {{ a.student.last_name }}<span class="block text-[12px] font-normal text-muted">{{ a.student.institutional_number }}</span></span>
              <span role="cell" class="text-[13px] text-ink">{{ title(a) }}<span class="block text-[12px] text-muted">{{ evidence(a) }}</span></span>
              <span role="cell" class="text-[13px] text-ink">{{ a.group.code }}</span>
              <span role="cell"><edu-badge [tone]="tone(a.status)">{{ statusLabel(a.status) }}</edu-badge></span>
              <span role="cell" class="text-[12px] text-muted">{{ date(a.evaluated_at) }}</span>
              <span role="cell"><button type="button" class="inline-flex h-9 items-center rounded-button border border-border bg-surface px-3 text-[13px] font-semibold text-ink hover:bg-canvas" [attr.aria-label]="'Ver el detalle de la alerta de ' + a.student.first_name + ' ' + a.student.last_name" (click)="selected.set(a)">Ver detalle</button></span>
            </div>
          }
        </div>
        <edu-pagination noun="alertas" [total]="filtered().length" [shown]="paged().length" [(page)]="page" [(pageSize)]="pageSize" />
      }
    </div>

    @if (selected(); as a) {
      <edu-dialog [open]="true" (openChange)="!$event && selected.set(null)" [title]="title(a)" [subtitle]="a.student.first_name + ' ' + a.student.last_name + ' · Grupo ' + a.group.code">
        <dl class="m-0 flex flex-col gap-3 text-[14px] text-ink">
          <div><dt class="text-[11px] font-bold uppercase tracking-[0.5px] text-muted">Regla</dt><dd class="m-0">{{ a.rule_description }}</dd></div>
          <div><dt class="text-[11px] font-bold uppercase tracking-[0.5px] text-muted">Por qué se generó</dt><dd class="m-0">{{ a.message }}</dd></div>
          <div><dt class="text-[11px] font-bold uppercase tracking-[0.5px] text-muted">Evidencia</dt><dd class="m-0">{{ evidence(a) }}</dd></div>
          @if (a.subject) { <div><dt class="text-[11px] font-bold uppercase tracking-[0.5px] text-muted">Materia</dt><dd class="m-0">{{ a.subject.name }}</dd></div> }
          <div><dt class="text-[11px] font-bold uppercase tracking-[0.5px] text-muted">Periodo</dt><dd class="m-0">{{ a.academic_term.name }}</dd></div>
          <div><dt class="text-[11px] font-bold uppercase tracking-[0.5px] text-muted">Estado y fechas</dt><dd class="m-0">{{ statusLabel(a.status) }} · creada {{ date(a.created_at) }} · evaluada {{ date(a.evaluated_at) }}@if (a.resolved_at) { · resuelta {{ date(a.resolved_at) }} }</dd></div>
        </dl>
        <p class="m-0 pt-3 text-[11px] leading-4 text-muted">Las alertas se recalculan con reglas explicables y umbrales técnicos del MVP que aún requieren validación institucional. El Director no las resuelve manualmente.</p>
      </edu-dialog>
    }
  `,
})
export class DirectorAlertsPage {
  /** `?grupo=` (enlace desde Analytics). */
  readonly grupo = input<string | undefined>();

  private readonly analytics = inject(ANALYTICS_REPOSITORY);
  private readonly terms = inject(TERM_REPOSITORY);
  private readonly groups = inject(GROUP_REPOSITORY);
  private readonly toast = inject(ToastService);

  protected readonly base = loadable(() => forkJoin({ terms: this.terms.list(), groups: this.groups.list() }));
  protected readonly termFilter = signal<string | null>(null);
  protected readonly groupFilter = signal<string | null>(null);
  protected readonly status = signal<string>('OPEN_ACK');
  protected readonly rule = signal<string>(ALL);
  protected readonly query = signal('');
  protected readonly page = signal(1);
  protected readonly pageSize = signal(10);
  protected readonly selected = signal<Alert | null>(null);
  protected readonly recalculating = signal(false);

  protected readonly statusOptions: SelectOption[] = [
    { value: 'OPEN_ACK', label: 'Sin resolver' }, { value: 'ALL', label: 'Todas' }, { value: 'OPEN', label: 'Abiertas' },
    { value: 'ACKNOWLEDGED', label: 'En atención' }, { value: 'RESOLVED', label: 'Resueltas' },
  ];
  protected readonly ruleOptions: SelectOption[] = [{ value: ALL, label: 'Todos los tipos' }, ...RULES.map((r) => ({ value: r, label: RULE_TITLE[r] }))];

  private readonly allTerms = computed(() => this.base.value()?.terms ?? []);
  /** Valor inicial de PRESENTACIÓN: «todos los periodos» (el backend permite varios activos y no se oculta ninguno). */
  protected readonly termValue = computed(() => this.termFilter() ?? ALL);
  protected readonly termOptions = computed<SelectOption[]>(() => [{ value: ALL, label: 'Todos los periodos' }, ...this.allTerms().map((t) => ({ value: t.id, label: t.name }))]);
  private readonly groupsInTerm = computed(() => (this.base.value()?.groups ?? []).filter((g) => this.termValue() === ALL || g.academic_term_id === this.termValue()));
  protected readonly groupOptions = computed<SelectOption[]>(() => [{ value: ALL, label: 'Todos los grupos' }, ...this.groupsInTerm().map((g) => ({ value: g.id, label: g.code }))]);
  protected readonly groupValue = computed(() => {
    const wanted = this.groupFilter() ?? this.grupo() ?? ALL;
    return this.groupsInTerm().some((g) => g.id === wanted) ? wanted : ALL;
  });

  /** Una consulta (todas las páginas) por combinación de filtros del servidor; búsqueda y paginación locales. */
  protected readonly data = loadable(() =>
    listAllAlerts(this.analytics, {
      academic_term_id: this.termValue() === ALL ? undefined : this.termValue(),
      group_id: this.groupValue() === ALL ? undefined : this.groupValue(),
      rule: this.rule() === ALL ? undefined : (this.rule() as AlertRule),
      status: this.status() === 'OPEN_ACK' ? undefined : (this.status() as AlertStatus | 'ALL'),
    }),
  );

  constructor() {
    effect(() => {
      this.termValue(); this.groupValue(); this.rule(); this.status();
      untracked(() => this.data.reload());
    });
  }

  protected readonly filtered = computed(() => {
    const q = this.query().trim().toLowerCase();
    return (this.data.value() ?? []).filter((a) => !q || `${a.student.first_name} ${a.student.last_name}`.toLowerCase().includes(q) || a.student.institutional_number.includes(q));
  });
  protected readonly paged = computed(() => {
    const size = this.pageSize();
    const page = Math.min(this.page(), Math.max(1, Math.ceil(this.filtered().length / size)));
    return this.filtered().slice((page - 1) * size, page * size);
  });

  protected set<T>(target: { set(value: T): void }, value: T): void {
    target.set(value);
    this.page.set(1);
  }
  protected setTerm(v: string): void {
    this.termFilter.set(v);
    this.groupFilter.set(ALL);
    this.page.set(1);
  }

  protected title = (a: Alert): string => RULE_TITLE[a.rule];
  protected evidence = (a: Alert): string => evidenceSummary(a);
  protected statusLabel = (s: AlertStatus): string => STATUS_LABEL[s];
  protected tone = (s: AlertStatus): Tone => (s === 'OPEN' ? 'warning' : s === 'ACKNOWLEDGED' ? 'info' : 'neutral');
  protected date(iso: string): string {
    return iso.slice(0, 16).replace('T', ' ');
  }

  protected recalculate(): void {
    const id = this.groupValue();
    if (id === ALL || this.recalculating()) return;
    this.recalculating.set(true);
    this.analytics.recalculateAlerts(id).subscribe({
      next: (r) => {
        this.recalculating.set(false);
        this.toast.success('Alertas recalculadas', `Nuevas ${r.created} · actualizadas ${r.updated} · resueltas ${r.resolved}.`);
        this.data.reload();
      },
      error: (e: unknown) => {
        this.recalculating.set(false);
        this.toast.error('No se pudo recalcular', e instanceof ApiError && e.code === 'term_closed' ? 'El periodo está cerrado.' : 'Inténtalo de nuevo.');
      },
    });
  }
}
