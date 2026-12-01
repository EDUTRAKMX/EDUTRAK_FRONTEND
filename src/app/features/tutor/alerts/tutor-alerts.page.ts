import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideBellRing, LucideChevronRight, LucideCircleCheck, LucideClock, LucideFileText, LucideRefreshCw, LucideTrendingDown, LucideTriangleAlert, LucideUserRoundX } from '../../../shared/icons/lucide-icons';
import { forkJoin, of, switchMap } from 'rxjs';
import { ANALYTICS_REPOSITORY, listAllAlerts } from '../../../core/data/analytics.repository';
import { ApiError } from '../../../core/data/api-error';
import { AvatarComponent } from '../../../shared/components/avatar/avatar.component';
import { BadgeComponent } from '../../../shared/components/badge/badge.component';
import { SearchInputComponent } from '../../../shared/components/form/search-input.component';
import { IconComponent } from '../../../shared/components/icon/icon.component';
import { PaginationComponent } from '../../../shared/components/pagination/pagination.component';
import { StatCardComponent } from '../../../shared/components/stat-card/stat-card.component';
import { EmptyStateComponent } from '../../../shared/components/state/empty-state.component';
import { LoadingStateComponent } from '../../../shared/components/state/loading-state.component';
import { ToastService } from '../../../shared/components/toast/toast.service';
import { Alert } from '../../../shared/models/analytics.model';
import { RULE_TITLE, SEVERITY_TONE, evidenceSummary, severityOf } from '../../../shared/utils/alert-presentation';
import { formatShortDate } from '../../../shared/utils/date-utils';
import { loadable } from '../../../shared/utils/loadable';
import { TutorDataService } from '../tutor-data.service';
import { fullName, initialsOfPerson } from '../tutor-format';

type Chip = 'all' | 'open' | 'resolved';
export const RULE_ICON = { GRADE_NA_UNIT: LucideTrendingDown, ATTENDANCE_DROP: LucideClock, UNJUSTIFIED_ABSENCES: LucideUserRoundX, PENDING_JUSTIFICATIONS: LucideFileText } as const;

/**
 * Alertas de riesgo académico. Desktop: Figma 186:14270. Mobile: Figma 201:3256. Son las alertas PERSISTIDAS del backend
 * (Analytics), tan frescas como la última reevaluación: ninguna lectura recalcula. «Actualizar alertas» llama al recálculo
 * real por grupo (`POST /api/analytics/alerts/recalculate`) y muestra `evaluated_at`. Las reglas son explicables
 * (faltas, calificaciones NA, descenso de asistencia, justificantes pendientes); no hay predicción ni IA.
 * DISCREPANCIA: la «severidad» de Figma no existe en el backend; se muestra como indicador SIMULADO. No hay endpoint para
 * reconocer ni resolver una alerta: pasa a «Resuelta» solo cuando la condición deja de cumplirse y se recalcula.
 */
@Component({
  selector: 'edu-tutor-alerts-page',
  imports: [AvatarComponent, BadgeComponent, EmptyStateComponent, IconComponent, LoadingStateComponent, PaginationComponent, RouterLink, SearchInputComponent, StatCardComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col gap-4 lg:gap-5">
      <header class="flex flex-wrap items-start justify-between gap-3">
        <div class="flex flex-col gap-[2px]">
          <h1 class="m-0 text-[24px] font-bold leading-[normal] text-ink lg:text-[28px]">Alertas</h1>
          <p class="m-0 text-[12px] leading-[normal] text-muted">Señales detectadas en tus alumnos tutorados · {{ termName() }}</p>
        </div>
        <div class="flex flex-col items-start gap-1 lg:items-end">
          <button type="button" class="inline-flex h-10 items-center gap-2 rounded-button border border-border bg-surface px-4 text-[13px] font-semibold text-ink hover:bg-canvas disabled:opacity-50" [disabled]="refreshing() || groups().length === 0" [attr.aria-busy]="refreshing()" (click)="refresh()"><edu-icon [name]="icons.refresh" [size]="16" /> {{ refreshing() ? 'Actualizando…' : 'Actualizar alertas' }}</button>
          @if (evaluatedAt(); as at) { <span class="text-[11px] text-muted">Evaluadas el {{ at }}</span> }
        </div>
      </header>

      @if (data.loading() && !data.value()) {
        <edu-loading-state label="Cargando alertas…" />
      } @else if (data.error(); as message) {
        <edu-empty-state title="No se pudieron cargar las alertas" [description]="message">
          <button type="button" class="rounded-button border border-border px-4 py-2 text-[13px] font-semibold text-ink hover:bg-canvas" (click)="data.reload()">Reintentar</button>
        </edu-empty-state>
      } @else {
        <section class="grid grid-cols-1 gap-[10px] lg:grid-cols-3" aria-label="Resumen de alertas">
          <edu-stat-card label="Alertas abiertas" [value]="'' + open().length" [icon]="icons.bell" tone="warning"><span class="font-semibold text-warning-fg">{{ high() }}</span> {{ high() === 1 ? 'alta requiere' : 'altas requieren' }} atención</edu-stat-card>
          <edu-stat-card label="Severidad alta" [value]="'' + high()" [icon]="icons.alert" tone="danger">{{ groupCodes() }}</edu-stat-card>
          <edu-stat-card label="Resueltas" [value]="'' + resolved().length" [icon]="icons.check" tone="success">Al actualizar las alertas</edu-stat-card>
        </section>

        <section class="flex min-w-0 flex-col gap-3 rounded-card border border-border bg-surface px-4 py-4 shadow-card-lg" aria-label="Listado de alertas">
          <div class="flex flex-col gap-2 lg:flex-row lg:items-center">
            <edu-search-input class="min-w-0 lg:flex-1 lg:max-w-[360px]" label="Buscar alerta" placeholder="Buscar por alumno o tipo…" [value]="query()" (valueChange)="setQuery($event)" />
            <div class="flex flex-wrap gap-2" role="group" aria-label="Filtrar por estado">
              @for (c of chips(); track c.id) {
                <button type="button" class="rounded-full px-3 py-[5px] text-[11px] font-semibold leading-[normal]" [class]="chip() === c.id ? 'bg-primary-strong text-white' : 'border border-border bg-surface text-ink hover:bg-canvas'" [attr.aria-pressed]="chip() === c.id" (click)="setChip(c.id)">{{ c.label }} · {{ c.count }}</button>
              }
            </div>
          </div>

          @if (filtered().length === 0) {
            <edu-empty-state title="Sin alertas" [description]="query() ? 'Ninguna alerta coincide con la búsqueda.' : 'No hay alertas en esta vista. Usa «Actualizar alertas» para reevaluar las reglas.'" />
          } @else {
            <div role="table" aria-label="Alertas" class="flex flex-col gap-2 lg:gap-0">
              <div role="row" class="hidden grid-cols-[minmax(0,1.3fr)_minmax(0,1.2fr)_120px_90px_100px_70px_24px] items-center gap-2 border-y border-border bg-canvas px-3 py-3 text-[11px] font-semibold uppercase tracking-[0.5px] text-muted lg:grid">
                <span role="columnheader">Alumno</span><span role="columnheader">Tipo</span><span role="columnheader">Evidencia</span><span role="columnheader" title="Indicador simulado">Severidad</span><span role="columnheader">Estado</span><span role="columnheader">Fecha</span><span role="columnheader"><span class="sr-only">Ver detalle</span></span>
              </div>
              @for (a of paged(); track a.id) {
                <a role="row" [routerLink]="['/tutor/alertas', a.id]" [attr.aria-label]="'Ver alerta: ' + title(a) + ' de ' + name(a)"
                   class="flex flex-col gap-2 rounded-card border border-border bg-surface px-3 py-3 hover:bg-canvas lg:grid lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1.2fr)_120px_90px_100px_70px_24px] lg:items-center lg:gap-2 lg:rounded-none lg:border-0 lg:border-b">
                  <span role="cell" class="flex min-w-0 items-center gap-3"><edu-avatar [initials]="initials(a)" [size]="32" [textSize]="13" /><span class="truncate text-[14px] font-bold leading-[normal] text-ink">{{ name(a) }}</span></span>
                  <span role="cell" class="flex items-center gap-2"><span class="flex size-8 shrink-0 items-center justify-center rounded-control" [class]="sev(a) === 'Alta' ? 'bg-danger-bg text-danger-fg' : 'bg-warning-bg text-warning-fg'"><edu-icon [name]="iconOf(a)" [size]="16" /></span><span class="text-[13px] leading-[normal] text-ink">{{ title(a) }}</span></span>
                  <span role="cell" class="text-[13px] text-ink"><span class="text-[10px] font-semibold uppercase text-muted lg:hidden">Evidencia: </span>{{ evidence(a) }}</span>
                  <span role="cell"><edu-badge [tone]="sevTone[sev(a)]" title="Severidad simulada">{{ sev(a) }}</edu-badge></span>
                  <span role="cell" class="inline-flex items-center gap-1 text-[12px] text-ink"><span class="size-[7px] rounded-full" [class]="a.status === 'RESOLVED' ? 'bg-success-fg' : 'bg-warning-fg'" aria-hidden="true"></span>{{ statusLabel(a) }}</span>
                  <span role="cell" class="text-[12px] text-muted">{{ date(a) }}</span>
                  <span role="cell" class="hidden lg:inline"><edu-icon [name]="icons.chevron" [size]="18" class="text-ink" /></span>
                </a>
              }
            </div>
            <edu-pagination class="border-t border-border" noun="resultados" [total]="filtered().length" [shown]="paged().length" [(page)]="page" [(pageSize)]="pageSize" />
          }
        </section>
      }
    </div>
  `,
})
export class TutorAlertsPage {
  private readonly analytics = inject(ANALYTICS_REPOSITORY);
  private readonly tutorData = inject(TutorDataService);
  private readonly toast = inject(ToastService);

  protected readonly icons = { chevron: LucideChevronRight, bell: LucideBellRing, alert: LucideTriangleAlert, check: LucideCircleCheck, refresh: LucideRefreshCw };
  protected readonly sevTone = SEVERITY_TONE;
  protected readonly data = loadable(() => forkJoin({ alerts: listAllAlerts(this.analytics, { status: 'ALL' }), roster: this.tutorData.roster() }));
  protected readonly query = signal('');
  protected readonly chip = signal<Chip>('all');
  protected readonly page = signal(1);
  protected readonly pageSize = signal(10);
  protected readonly refreshing = signal(false);
  private readonly lastRefresh = signal<string | null>(null);

  protected readonly all = computed<readonly Alert[]>(() => (this.data.value()?.alerts ?? []).filter((a) => this.activeGroupIds().has(a.group.id)));
  private readonly activeGroupIds = computed(() => new Set(this.groups().map((g) => g.id)));
  protected readonly groups = computed(() => (this.data.value()?.roster.groups ?? []).filter((g) => g.termActive));
  protected readonly groupCodes = computed(() => (this.groups().length ? `${this.groups().length === 1 ? 'Grupo' : 'Grupos'} ${this.groups().map((g) => g.code).join(', ')}` : 'Sin grupos'));
  protected readonly termName = computed(() => this.groups()[0]?.termName ?? 'Periodo vigente');
  protected readonly open = computed(() => this.all().filter((a) => a.status !== 'RESOLVED'));
  protected readonly resolved = computed(() => this.all().filter((a) => a.status === 'RESOLVED'));
  protected readonly high = computed(() => this.open().filter((a) => severityOf(a) === 'Alta').length);
  protected readonly chips = computed(() => [
    { id: 'all' as const, label: 'Todas', count: this.all().length },
    { id: 'open' as const, label: 'Abiertas', count: this.open().length },
    { id: 'resolved' as const, label: 'Resueltas', count: this.resolved().length },
  ]);
  /** «Evaluadas el …»: la evaluación más reciente de las alertas visibles. */
  protected readonly evaluatedAt = computed(() => {
    const latest = this.lastRefresh() ?? this.all().map((a) => a.evaluated_at).sort().at(-1) ?? null;
    return latest ? new Date(latest).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : null;
  });
  protected readonly filtered = computed(() => {
    const q = this.query().trim().toLowerCase();
    const base = this.chip() === 'open' ? this.open() : this.chip() === 'resolved' ? this.resolved() : this.all();
    return base
      .filter((a) => !q || fullName(a.student).toLowerCase().includes(q) || a.student.institutional_number.includes(q) || RULE_TITLE[a.rule].toLowerCase().includes(q))
      .sort((a, b) => (a.status === 'RESOLVED' ? 1 : 0) - (b.status === 'RESOLVED' ? 1 : 0) || b.created_at.localeCompare(a.created_at) || fullName(a.student).localeCompare(fullName(b.student)));
  });
  protected readonly paged = computed(() => {
    const size = this.pageSize();
    const page = Math.min(this.page(), Math.max(1, Math.ceil(this.filtered().length / size)));
    return this.filtered().slice((page - 1) * size, page * size);
  });

  protected name = (a: Alert): string => fullName(a.student);
  protected initials = (a: Alert): string => initialsOfPerson(a.student);
  protected title = (a: Alert): string => RULE_TITLE[a.rule];
  protected iconOf = (a: Alert) => RULE_ICON[a.rule];
  protected sev = severityOf;
  protected evidence = evidenceSummary;
  protected statusLabel = (a: Alert): string => (a.status === 'RESOLVED' ? 'Resuelta' : a.status === 'ACKNOWLEDGED' ? 'En atención' : 'Abierta');
  protected date = (a: Alert): string => formatShortDate(a.created_at.slice(0, 10)).replace(/ \d{4}$/, '');

  protected setQuery(v: string): void { this.query.set(v); this.page.set(1); }
  protected setChip(c: Chip): void { this.chip.set(c); this.page.set(1); }

  /** Recalcula las reglas de CADA grupo tutorado (un POST por grupo) y recarga la lista. */
  protected refresh(): void {
    if (this.refreshing()) return;
    this.refreshing.set(true);
    const calls = this.groups().map((g) => this.analytics.recalculateAlerts(g.id));
    (calls.length ? forkJoin(calls) : of([])).pipe(switchMap((results) => of(results))).subscribe({
      next: (results) => {
        const sum = (k: 'created' | 'updated' | 'resolved') => results.reduce((n, r) => n + r[k], 0);
        this.lastRefresh.set(results.at(-1)?.evaluated_at ?? null);
        this.refreshing.set(false);
        this.toast.success('Alertas actualizadas', `${sum('created')} nuevas, ${sum('updated')} actualizadas y ${sum('resolved')} resueltas.`);
        this.data.reload();
      },
      error: (e: unknown) => {
        this.refreshing.set(false);
        this.toast.error('No se pudieron actualizar', e instanceof ApiError && e.code === 'term_closed' ? 'El periodo está cerrado.' : 'Inténtalo de nuevo.');
      },
    });
  }
}
