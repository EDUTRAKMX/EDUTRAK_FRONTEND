import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { LucideInfo } from '../../../shared/icons/lucide-icons';
import { forkJoin, of, switchMap } from 'rxjs';
import { ANALYTICS_REPOSITORY } from '../../../core/data/analytics.repository';
import { IconComponent } from '../../../shared/components/icon/icon.component';
import { SelectComponent, SelectOption } from '../../../shared/components/form/select-field.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { EmptyStateComponent } from '../../../shared/components/state/empty-state.component';
import { LoadingStateComponent } from '../../../shared/components/state/loading-state.component';
import { UncontractedGroupSeries } from '../../../shared/models/analytics.model';
import { attendancePct } from '../../../shared/utils/attendance';
import { loadable } from '../../../shared/utils/loadable';
import { TutorDataService } from '../tutor-data.service';

interface Bar {
  readonly label: string;
  readonly title: string;
  /** 0–100 o `null` sin dato (nunca se dibuja como 0). */
  readonly value: number | null;
}

const SKIP = new Set(['de', 'del', 'la', 'el', 'y', 'en', 'para', 'a']);
/** «Desarrollo WEB Profesional» → «DWP»; una sola palabra → primeras letras. */
function abbreviation(name: string): string {
  const words = name.split(/\s+/).filter((w) => w && !SKIP.has(w.toLowerCase()));
  return (words.length <= 1 ? (words[0] ?? name).slice(0, 5) : words.map((w) => w[0]).join('').slice(0, 4)).toUpperCase();
}

const ALL = 'ALL';

/**
 * Estadísticas del Tutor. Desktop: Figma 186:14358. Mobile: Figma 201:3503 (Figma las muestra como tarjetas plegadas; aquí
 * quedan desplegadas para que la gráfica sea consultable). Solo grupos y alumnos del tutor. Gráficas con barras CSS (sin
 * librería): cada una trae su tabla de datos para lectores de pantalla. «Asistencia semanal» y «Promedio por materia» NO
 * tienen contrato en el backend: son series SIMULADAS calculadas con los mismos registros y calificaciones que las demás
 * pantallas. «Alumnos con alerta» sale de las alertas persistidas (Analytics), igual que Inicio y Mis alumnos.
 */
@Component({
  selector: 'edu-tutor-stats-page',
  imports: [EmptyStateComponent, IconComponent, LoadingStateComponent, NgTemplateOutlet, PageHeaderComponent, SelectComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col gap-4 lg:gap-5">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <edu-page-header title="Estadísticas" />
        @if (groupOptions().length > 2) { <edu-select class="w-full lg:w-[180px]" ariaLabel="Filtrar por grupo" [options]="groupOptions()" [value]="group()" (valueChange)="group.set($event)" /> }
      </div>
      @if (data.loading() && !data.value()) {
        <edu-loading-state label="Cargando estadísticas…" />
      } @else if (data.error(); as message) {
        <edu-empty-state title="No se pudieron cargar las estadísticas" [description]="message">
          <button type="button" class="rounded-button border border-border px-4 py-2 text-[13px] font-semibold text-ink hover:bg-canvas" (click)="data.reload()">Reintentar</button>
        </edu-empty-state>
      } @else if (series().length === 0) {
        <edu-empty-state title="Sin datos" description="No tienes grupos tutorados en el periodo vigente." />
      } @else {
        <div class="grid items-start gap-[10px] lg:grid-cols-2">
          <section class="flex min-w-0 flex-col gap-3 rounded-card border border-border bg-surface px-[21px] py-[17px] shadow-card-lg" aria-labelledby="asist-sem">
            <h2 id="asist-sem" class="m-0 text-[18px] font-bold leading-[normal] tracking-[0.72px] text-ink">Asistencia semanal</h2>
            @if (weekly().length === 0) { <p class="m-0 text-[13px] text-muted">Aún no hay sesiones cerradas.</p> } @else {
              <ng-container *ngTemplateOutlet="chart; context: { bars: weekly(), color: 'bg-primary', caption: 'Asistencia ajustada por justificantes por semana (%). Serie simulada.' }" />
            }
          </section>
          <section class="flex min-w-0 flex-col gap-3 rounded-card border border-border bg-surface px-[21px] py-[17px] shadow-card-lg" aria-labelledby="prom-mat">
            <h2 id="prom-mat" class="m-0 text-[18px] font-bold leading-[normal] tracking-[0.72px] text-ink">Promedio por materia</h2>
            @if (subjects().length === 0) { <p class="m-0 text-[13px] text-muted">Aún no hay calificaciones capturadas.</p> } @else {
              <ng-container *ngTemplateOutlet="chart; context: { bars: subjects(), color: 'bg-secondary', caption: 'Promedio de las calificaciones capturadas por materia (0 a 100). Indicador simulado.' }" />
            }
          </section>
        </div>

        <section class="flex gap-3 rounded-card border border-border bg-surface px-[21px] py-[17px] shadow-card" aria-labelledby="hallazgos">
          <span class="flex size-9 shrink-0 items-center justify-center rounded-control bg-info-bg text-info-fg"><edu-icon [name]="icons.info" [size]="20" /></span>
          <div class="flex min-w-0 flex-col gap-1">
            <h2 id="hallazgos" class="m-0 text-[16px] font-bold leading-[normal] text-ink">Hallazgos objetivos</h2>
            <ul class="m-0 flex list-disc flex-col gap-[2px] pl-5 text-[13px] leading-5 text-ink">
              @for (f of findings(); track f) { <li>{{ f }}</li> }
            </ul>
          </div>
        </section>
      }
    </div>

    <ng-template #chart let-bars="bars" let-color="color" let-caption="caption">
      <figure class="m-0 flex flex-col gap-2">
        <div class="flex h-[160px] items-end justify-around gap-3 border-b border-border px-2 pt-6" role="img" [attr.aria-label]="caption">
          @for (b of bars; track b.label) {
            <div class="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
              <span class="text-[11px] font-semibold text-ink">{{ b.value === null ? '—' : round(b.value) }}</span>
              <div class="w-full max-w-[34px] rounded-t-[8px]" [class]="color" [style.height.%]="b.value ?? 0" [attr.title]="b.title"></div>
            </div>
          }
        </div>
        <div class="flex justify-around gap-3 px-2">
          @for (b of bars; track b.label) { <span class="min-w-0 flex-1 truncate text-center text-[11px] text-muted" [attr.title]="b.title">{{ b.label }}</span> }
        </div>
        <figcaption class="text-[11px] text-muted">{{ caption }}</figcaption>
        <ul class="sr-only" [attr.aria-label]="'Datos: ' + caption">@for (b of bars; track b.label) { <li>{{ b.title }}: {{ b.value === null ? 'sin dato' : b.value }}</li> }</ul>
      </figure>
    </ng-template>
  `,
})
export class TutorStatsPage {
  private readonly analytics = inject(ANALYTICS_REPOSITORY);
  private readonly tutorData = inject(TutorDataService);

  protected readonly icons = { info: LucideInfo };
  protected readonly group = signal(ALL);
  protected readonly data = loadable(() =>
    this.tutorData.roster().pipe(
      switchMap((roster) => {
        const groups = roster.groups.filter((g) => g.termActive);
        const series = groups.length ? forkJoin(groups.map((g) => this.analytics.uncontractedGroupSeries(g.id))) : of([] as UncontractedGroupSeries[]);
        return series.pipe(switchMap((s) => of({ roster, series: s })));
      }),
    ),
  );

  protected readonly groupOptions = computed<SelectOption[]>(() => [
    { value: ALL, label: 'Todos los grupos' },
    ...(this.data.value()?.roster.groups ?? []).filter((g) => g.termActive).map((g) => ({ value: g.id, label: `Grupo ${g.code}` })),
  ]);
  protected readonly series = computed(() => (this.data.value()?.series ?? []).filter((s) => this.group() === ALL || s.group_id === this.group()));

  /** Asistencia por semana: suma numeradores y denominadores de los grupos (nunca promedia porcentajes). */
  protected readonly weekly = computed<Bar[]>(() => {
    const byWeek = new Map<string, { p: number; l: number; a: number }>();
    for (const s of this.series()) {
      for (const w of s.weekly) {
        const cur = byWeek.get(w.week_start) ?? { p: 0, l: 0, a: 0 };
        byWeek.set(w.week_start, { p: cur.p + w.present, l: cur.l + w.late, a: cur.a + w.absent });
      }
    }
    return [...byWeek.entries()].sort(([a], [b]) => a.localeCompare(b)).slice(-5).map(([week, c], i) => ({ label: `S${i + 1}`, title: `Semana del ${week}`, value: attendancePct(c.p, c.l, c.a) }));
  });

  protected readonly subjects = computed<Bar[]>(() => {
    const many = this.series().length > 1;
    return this.series().flatMap((s) => s.subjects.map((x) => ({ label: abbreviation(x.name), title: `${x.name}${many ? ` · ${s.group_code}` : ''}`, value: x.average })));
  });

  protected readonly findings = computed<string[]>(() => {
    const out: string[] = [];
    const w = this.weekly().filter((b) => b.value !== null);
    if (w.length >= 2) {
      const first = w[0].value as number;
      const last = w.at(-1)?.value as number;
      const diff = Math.round(Math.abs(last - first));
      out.push(diff === 0 ? 'La asistencia semanal se mantiene estable.' : `La asistencia del grupo ${last < first ? 'disminuyó' : 'aumentó'} ${diff}pp entre la ${w[0].label} y la ${w.at(-1)?.label}.`);
    }
    const graded = this.subjects().filter((b) => b.value !== null);
    if (graded.length) {
      const low = graded.reduce((m, b) => ((b.value as number) < (m.value as number) ? b : m));
      out.push(`${low.title} tiene el promedio más bajo: ${Math.round(low.value as number)}.`);
    }
    const ids = new Set(this.series().map((s) => s.group_id));
    const withAlerts = (this.data.value()?.roster.rows ?? []).filter((r) => ids.has(r.groupId) && r.openAlerts > 0).length;
    out.push(withAlerts === 1 ? '1 alumno tiene al menos una alerta abierta.' : `${withAlerts} alumnos tienen al menos una alerta abierta.`);
    return out;
  });

  protected round(v: number): number {
    return Math.round(v);
  }
}
