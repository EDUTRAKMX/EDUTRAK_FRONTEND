import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { LucideBookOpen, LucideChartColumn, LucideChevronRight, LucideFileText, LucideMoon, LucideSun, LucideTriangleAlert, LucideUserRoundCheck } from '../../../shared/icons/lucide-icons';
import { SessionStore } from '../../../core/auth/session.store';
import { ButtonComponent } from '../../../shared/components/button/button.component';
import { IconComponent } from '../../../shared/components/icon/icon.component';
import { SectionCardComponent } from '../../../shared/components/section-card/section-card.component';
import { StatCardComponent } from '../../../shared/components/stat-card/stat-card.component';
import { EmptyStateComponent } from '../../../shared/components/state/empty-state.component';
import { LoadingStateComponent } from '../../../shared/components/state/loading-state.component';
import { greetingFor, longDayLabel } from '../../../shared/utils/date-format';
import { loadable } from '../../../shared/utils/loadable';
import { durationLabel, time12 } from '../../../shared/utils/schedule-utils';
import { ClassState, Notice, StudentDataService, TodayClass } from '../student-data.service';

/**
 * Inicio del Alumno. Desktop: Figma 134:5465. Mobile: Figma 183:11040. Todo sale de los repositorios compartidos y coincide con
 * Asistencia, Calificaciones, Horario y Justificantes. SIMULADOS (sin contrato): promedio y su variación, «al corriente».
 * «Avisos relevantes» se deriva solo de los datos propios del alumno: las alertas de riesgo de Analytics no son visibles para él.
 */
@Component({
  selector: 'edu-student-home-page',
  imports: [ButtonComponent, EmptyStateComponent, IconComponent, LoadingStateComponent, RouterLink, SectionCardComponent, StatCardComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col gap-[26px]">
      <div class="flex items-start gap-[6px]">
        <edu-icon [name]="greetingIcon" [size]="32" />
        <div class="flex min-w-0 flex-col gap-[2px]">
          <h1 class="m-0 text-[24px] font-bold leading-[normal] text-ink lg:text-[28px]">{{ greeting }}, {{ firstName() }}!</h1>
          <p class="m-0 text-[12px] leading-[normal] text-muted">{{ today }}@if (vm(); as d) { · Grupo {{ d.groupCode }} · {{ d.termName }} }</p>
        </div>
      </div>

      @if (data.loading()) {
        <edu-section-card title="Cargando tu panel"><edu-loading-state label="Cargando tu panel…" /></edu-section-card>
      } @else if (data.error(); as message) {
        <edu-section-card title="No se pudo cargar el panel">
          <edu-empty-state title="Ocurrió un problema" [description]="message">
            <button type="button" class="rounded-button border border-border px-4 py-2 text-[13px] font-semibold text-ink hover:bg-canvas" (click)="data.reload()">Reintentar</button>
          </edu-empty-state>
        </edu-section-card>
      } @else if (vm(); as d) {
        <section class="grid grid-cols-1 gap-[10px] min-[360px]:grid-cols-2 lg:grid-cols-4" aria-label="Indicadores del alumno">
          <edu-stat-card label="Promedio" [value]="d.average === null ? '—' : d.average.toFixed(1)" [icon]="icons.average" tone="success">
            @if (d.averageDelta !== null) { <span class="font-semibold" [class]="d.averageDelta < 0 ? 'text-danger-fg' : 'text-success-fg'">{{ d.averageDelta > 0 ? '+' : '' }}{{ d.averageDelta }}</span> vs unidad anterior } @else { Sin unidades comparables }
          </edu-stat-card>
          <edu-stat-card label="Asistencia" [value]="d.attendancePct === null ? '—' : round(d.attendancePct) + '%'" [icon]="icons.attendance" tone="warning"><span class="font-semibold text-warning-fg">{{ d.absences }}</span> {{ d.absences === 1 ? 'falta' : 'faltas' }}</edu-stat-card>
          <edu-stat-card label="Materias" [value]="'' + d.subjects" [icon]="icons.subjects" tone="info">@if (d.subjectsOnTrack !== null) { {{ d.subjectsOnTrack }} al corriente } @else { Materias del periodo }</edu-stat-card>
          <edu-stat-card label="Justificantes" [value]="'' + d.pendingJustifications" [icon]="icons.requests" tone="danger">{{ d.pendingLabel }}</edu-stat-card>
        </section>

        <div class="grid items-start gap-[10px] lg:grid-cols-2">
          <section class="flex min-w-0 flex-col gap-4 rounded-card border border-border bg-surface px-[21px] py-[17px] shadow-card-lg" aria-labelledby="horario-hoy">
            <header class="flex flex-col">
              <h2 id="horario-hoy" class="m-0 text-[18px] font-bold leading-[normal] tracking-[0.72px] text-ink">Tu horario de hoy</h2>
              <p class="m-0 text-[12px] leading-[normal] text-muted">{{ d.classes.length }} {{ d.classes.length === 1 ? 'clase' : 'clases' }}</p>
            </header>
            @if (d.classes.length === 0) {
              <edu-empty-state title="Sin clases hoy" description="No tienes clases programadas para hoy." />
            } @else {
              <ol class="m-0 flex list-none flex-col gap-2 p-0">
                @for (c of d.classes; track c.id; let i = $index) {
                  <li class="flex gap-3">
                    <div class="flex w-[64px] shrink-0 flex-col items-center whitespace-nowrap pt-3 text-center"><span class="text-[13px] font-bold leading-[normal] text-ink">{{ t12(c.start) }}</span><span class="text-[11px] leading-[normal] text-muted">{{ t12(c.end) }}</span></div>
                    <span class="mt-3 flex size-6 shrink-0 items-center justify-center rounded-full border text-[12px] font-bold leading-[normal]" [class]="marker(c.state)" aria-hidden="true">{{ i + 1 }}</span>
                    <div class="flex min-w-0 flex-1 flex-col gap-1 rounded-panel px-3 py-2" [class]="card(c.state)">
                      <div class="flex items-center gap-2"><span class="rounded-full bg-surface px-2 py-[2px] text-[10px] font-semibold leading-[normal] text-ink">{{ badge(c) }}</span><span class="rounded-full bg-surface px-2 py-[2px] text-[10px] font-semibold leading-[normal] text-muted">{{ dur(c.minutes) }}</span></div>
                      <p class="m-0 text-[16px] font-bold leading-[normal]" [class]="c.state === 'current' || c.state === 'next' ? 'text-success-fg' : 'text-ink'">{{ c.subject }}</p>
                      @if (c.classroom) { <p class="m-0 text-[11px] leading-[normal] text-muted">{{ c.classroom }}</p> }
                    </div>
                  </li>
                }
              </ol>
            }
            <button eduButton type="button" (click)="go('/alumno/horario')">Ver horario</button>
          </section>

          <section class="flex min-w-0 flex-col gap-3 rounded-card border border-border bg-surface px-[21px] py-[17px] shadow-card-lg" aria-labelledby="avisos">
            <h2 id="avisos" class="m-0 text-[18px] font-bold leading-[normal] tracking-[0.72px] text-ink">Avisos relevantes</h2>
            @if (d.notices.length === 0) {
              <edu-empty-state title="Sin avisos" description="Todo en orden por ahora." />
            } @else {
              <ul class="m-0 flex list-none flex-col gap-1 p-0">
                @for (n of d.notices; track n.title) {
                  <li>
                    <a [routerLink]="n.link" class="flex items-center gap-3 rounded-panel py-2 hover:bg-canvas">
                      <span class="flex size-10 shrink-0 items-center justify-center rounded-control" [class]="tone(n)"><edu-icon [name]="iconOf(n)" [size]="22" /></span>
                      <span class="flex min-w-0 flex-1 flex-col"><span class="text-[14px] font-bold leading-[normal] text-ink">{{ n.title }}</span><span class="text-[12px] leading-[normal] text-muted">{{ n.detail }}</span></span>
                      <edu-icon [name]="icons.chevron" [size]="18" class="text-ink" />
                    </a>
                  </li>
                }
              </ul>
            }
          </section>
        </div>
      }
    </div>
  `,
})
export class StudentHomePage {
  private readonly session = inject(SessionStore);
  private readonly service = inject(StudentDataService);
  private readonly router = inject(Router);

  protected readonly data = loadable(() => this.service.dashboard());
  protected readonly vm = computed(() => this.data.value());
  protected readonly firstName = computed(() => this.session.user()?.first_name ?? '');
  private readonly now = new Date();
  protected readonly greeting = greetingFor(this.now);
  protected readonly today = longDayLabel(this.now);
  protected readonly greetingIcon = this.now.getHours() < 19 ? LucideSun : LucideMoon;
  protected readonly icons = { average: LucideChartColumn, attendance: LucideUserRoundCheck, subjects: LucideBookOpen, requests: LucideFileText, chevron: LucideChevronRight, alert: LucideTriangleAlert };

  protected t12 = time12;
  protected dur = durationLabel;
  protected round(v: number): number { return Math.round(v); }
  protected go(path: string): void { void this.router.navigateByUrl(path); }
  protected badge(c: TodayClass): string {
    if (c.state === 'current') return 'En curso';
    if (c.state === 'past') return 'Finalizada';
    if (c.state === 'next') return c.startsInMin !== null && c.startsInMin <= 60 ? `Empieza en ${c.startsInMin} min` : 'Siguiente';
    return 'Más tarde';
  }
  protected card(s: ClassState): string { return s === 'current' || s === 'next' ? 'border border-success-fg/30 bg-success-bg' : 'bg-neutral-bg'; }
  protected marker(s: ClassState): string { return s === 'current' || s === 'next' ? 'border-primary-light bg-primary-light text-white' : 'border-border bg-surface text-muted'; }
  protected tone(n: Notice): string { return n.tone === 'danger' ? 'bg-danger-bg text-danger-fg' : n.tone === 'warning' ? 'bg-warning-bg text-warning-fg' : 'bg-info-bg text-info-fg'; }
  protected iconOf(n: Notice) { return n.link.endsWith('justificantes') ? LucideFileText : LucideTriangleAlert; }
}
