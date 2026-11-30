import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { LucideBookMarked, LucideChevronRight, LucideFileText, LucideGraduationCap, LucideMoon, LucideSun, LucideUserRoundCheck, LucideUsers } from '../../../shared/icons/lucide-icons';
import { SessionStore } from '../../../core/auth/session.store';
import { ButtonComponent } from '../../../shared/components/button/button.component';
import { IconComponent } from '../../../shared/components/icon/icon.component';
import { SectionCardComponent } from '../../../shared/components/section-card/section-card.component';
import { StatCardComponent } from '../../../shared/components/stat-card/stat-card.component';
import { EmptyStateComponent } from '../../../shared/components/state/empty-state.component';
import { LoadingStateComponent } from '../../../shared/components/state/loading-state.component';
import { greetingFor, longDayLabel } from '../../../shared/utils/date-format';
import { loadable } from '../../../shared/utils/loadable';
import { time12 } from '../../../shared/utils/schedule-utils';
import { ClassState, PendingItem, TodayClass } from './dashboard.vm';
import { ProfessorHomeService } from './professor-home.service';

const PENDING_ICON = {
  grades: { icon: LucideGraduationCap, tile: 'bg-info-bg text-info-fg' },
  justifications: { icon: LucideFileText, tile: 'bg-danger-bg text-danger-fg' },
  attendance: { icon: LucideUserRoundCheck, tile: 'bg-warning-bg text-warning-fg' },
} as const;

/**
 * Inicio del Profesor. Desktop: Figma 127:829. Mobile: Figma 176:2 (las mismas secciones apiladas). Todo se calcula con
 * los repositorios compartidos: clases de hoy = franjas del Director de SUS asignaciones; pendientes = sesiones,
 * calificaciones y justificantes reales de la base mock. "Clases hoy" depende del día real (sin clases el fin de semana).
 */
@Component({
  selector: 'edu-professor-home-page',
  imports: [RouterLink, ButtonComponent, EmptyStateComponent, IconComponent, LoadingStateComponent, SectionCardComponent, StatCardComponent],
  providers: [ProfessorHomeService],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col gap-[26px]">
      <div class="flex items-start gap-[6px]">
        <edu-icon [name]="greetingIcon" [size]="32" />
        <div class="flex min-w-0 flex-col gap-[2px]">
          <h1 class="m-0 text-[24px] font-bold leading-[normal] text-ink lg:text-[28px]">{{ greeting }}, {{ firstName() }}!</h1>
          <p class="m-0 text-[12px] leading-[normal] text-muted">{{ today }}</p>
        </div>
      </div>

      @if (data.loading()) {
        <edu-section-card title="Cargando tu panel"><edu-loading-state label="Cargando el panel del Profesor…" /></edu-section-card>
      } @else if (data.error(); as message) {
        <edu-section-card title="No se pudo cargar el panel">
          <edu-empty-state title="Ocurrió un problema" [description]="message">
            <button type="button" class="rounded-button border border-border px-4 py-2 text-[13px] font-semibold text-ink hover:bg-canvas" (click)="data.reload()">Reintentar</button>
          </edu-empty-state>
        </edu-section-card>
      } @else if (vm(); as d) {
        <section class="grid grid-cols-2 gap-[10px] lg:grid-cols-4" aria-label="Indicadores del día">
          <edu-stat-card label="Clases hoy" [value]="'' + d.classes.length" [icon]="icons.classes" tone="success">
            @if (d.nextStart; as start) { Próxima clase <span class="font-semibold text-success-fg">{{ t12(start) }}</span> } @else { Sin más clases hoy }
          </edu-stat-card>
          <edu-stat-card [value]="'' + d.attendancePending.count" [icon]="icons.attendance" tone="warning" label="Asistencia pendiente">
            @if (d.attendancePending.firstGroup; as group) { <span class="hidden lg:inline">Grupo </span><span class="lg:hidden">Grupo pendiente </span><span class="font-semibold text-warning-fg">{{ group }}</span> } @else { Todo registrado }
          </edu-stat-card>
          <edu-stat-card label="Calificaciones" [value]="'' + d.gradesPending" [icon]="icons.grades" tone="info">Capturas pendientes</edu-stat-card>
          <edu-stat-card label="Justificantes" [value]="'' + d.justifications" [icon]="icons.justifications" tone="danger">Solicitudes por atender</edu-stat-card>
        </section>

        <div class="grid items-start gap-[10px] lg:grid-cols-2">
          <section class="flex min-w-0 flex-col gap-4 rounded-card border border-border bg-surface px-[21px] py-[17px] shadow-card-lg" aria-labelledby="horario-hoy">
            <header class="flex flex-col">
              <h2 id="horario-hoy" class="m-0 text-[18px] font-bold leading-[normal] tracking-[0.72px] text-ink">Tu horario de hoy</h2>
              <p class="m-0 text-[12px] leading-[normal] text-muted">{{ d.classes.length }} {{ d.classes.length === 1 ? 'clase' : 'clases' }} · {{ total(d.totalMinutes) }} frente a grupo</p>
            </header>
            @if (d.classes.length === 0) {
              <edu-empty-state title="Sin clases hoy" description="No tienes franjas programadas para hoy en tu horario." />
            } @else {
              <ol class="m-0 flex list-none flex-col gap-2 p-0">
                @for (c of d.classes; track c.scheduleId; let i = $index) {
                  <li class="flex gap-3">
                    <div class="flex w-[64px] shrink-0 flex-col items-center whitespace-nowrap pt-3 text-center">
                      <span class="text-[13px] font-bold leading-[normal] text-ink">{{ t12(c.start) }}</span>
                      <span class="text-[11px] leading-[normal] text-muted">{{ t12(c.end) }}</span>
                    </div>
                    <span class="mt-3 flex size-6 shrink-0 items-center justify-center rounded-full border text-[12px] font-bold leading-[normal]" [class]="marker(c.state)" aria-hidden="true">{{ i + 1 }}</span>
                    <div class="flex min-w-0 flex-1 flex-col gap-1 rounded-panel px-3 py-2" [class]="card(c.state)">
                      <div class="flex items-center gap-2">
                        <span class="rounded-full bg-surface px-2 py-[2px] text-[10px] font-semibold leading-[normal] text-ink">{{ badge(c) }}</span>
                        <span class="rounded-full bg-surface px-2 py-[2px] text-[10px] font-semibold leading-[normal] text-muted">{{ short(c.minutes) }}</span>
                      </div>
                      <p class="m-0 text-[16px] font-bold leading-[normal]" [class]="c.state === 'current' || c.state === 'next' ? 'text-success-fg' : 'text-ink'">{{ c.subject }}</p>
                      <p class="m-0 flex items-center gap-3 text-[11px] leading-[normal] text-muted">
                        <span class="inline-flex items-center gap-1"><edu-icon [name]="icons.students" [size]="12" />{{ c.students }} alumnos</span>
                        <span class="inline-flex items-center gap-1"><edu-icon [name]="icons.grades" [size]="12" />Grupo {{ c.group }}</span>
                      </p>
                    </div>
                  </li>
                }
              </ol>
              @if (d.focus; as f) {
                <button eduButton type="button" (click)="startAttendance(f, d.openSessionId)">{{ d.openSessionId ? 'Continuar asistencia' : 'Iniciar asistencia' }}</button>
              }
            }
          </section>

          <section class="flex min-w-0 flex-col gap-3 rounded-card border border-border bg-surface px-[21px] py-[17px] shadow-card-lg" aria-labelledby="pendientes">
            <header class="flex items-center justify-between gap-3">
              <h2 id="pendientes" class="m-0 text-[18px] font-bold leading-[normal] tracking-[0.72px] text-ink">Pendientes</h2>
              @if (d.pending.length) { <span class="rounded-full bg-warning-bg px-[9px] py-[3px] text-[10px] font-semibold leading-[normal] text-warning-fg">{{ d.pending.length }} por atender</span> }
            </header>
            @if (d.pending.length === 0) {
              <edu-empty-state title="Sin pendientes" description="No tienes capturas, solicitudes ni asistencias abiertas." />
            } @else {
              <ul class="m-0 flex list-none flex-col gap-1 p-0">
                @for (p of d.pending; track p.title) {
                  <li>
                    <a [routerLink]="p.link" class="flex items-center gap-3 rounded-panel py-2 hover:bg-canvas">
                      <span class="flex size-10 shrink-0 items-center justify-center rounded-control" [class]="tile(p)"><edu-icon [name]="iconOf(p)" [size]="22" /></span>
                      <span class="flex min-w-0 flex-1 flex-col"><span class="text-[14px] font-bold leading-[normal] text-ink">{{ p.title }}</span><span class="text-[12px] leading-[normal] text-muted">{{ p.detail }}</span></span>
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
export class ProfessorHomePage {
  private readonly router = inject(Router);
  private readonly session = inject(SessionStore);
  private readonly service = inject(ProfessorHomeService);

  protected readonly data = loadable(() => this.service.load());
  protected readonly vm = computed(() => this.data.value());
  protected readonly firstName = computed(() => this.session.user()?.first_name ?? '');

  private readonly now = new Date();
  protected readonly greeting = greetingFor(this.now);
  protected readonly today = longDayLabel(this.now);
  protected readonly greetingIcon = this.now.getHours() < 19 ? LucideSun : LucideMoon;
  protected readonly icons = {
    classes: LucideBookMarked, attendance: LucideUserRoundCheck, grades: LucideGraduationCap,
    justifications: LucideFileText, students: LucideUsers, chevron: LucideChevronRight,
  };

  protected t12(time: string): string {
    return time12(time);
  }

  /** "1h 30min". */
  protected short(minutes: number): string {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return h === 0 ? `${m}min` : m === 0 ? `${h}h` : `${h}h ${m}min`;
  }

  /** "4hrs 30 min". */
  protected total(minutes: number): string {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return m === 0 ? `${h}hrs` : `${h}hrs ${m} min`;
  }

  protected badge(c: TodayClass): string {
    if (c.state === 'current') return 'En curso';
    if (c.state === 'past') return 'Finalizada';
    if (c.state === 'next') return c.startsInMin !== null && c.startsInMin <= 60 ? `Empieza en ${c.startsInMin} min` : 'Siguiente';
    return 'Más tarde';
  }

  protected card(state: ClassState): string {
    return state === 'current' || state === 'next' ? 'border border-success-fg/30 bg-success-bg' : 'bg-neutral-bg';
  }

  protected marker(state: ClassState): string {
    return state === 'current' || state === 'next' ? 'border-primary-light bg-primary-light text-white' : 'border-border bg-surface text-muted';
  }

  protected tile(p: PendingItem): string {
    return PENDING_ICON[p.kind].tile;
  }

  protected iconOf(p: PendingItem) {
    return PENDING_ICON[p.kind].icon;
  }

  protected startAttendance(c: TodayClass, openSessionId: string | null): void {
    void this.router.navigate(openSessionId ? ['/profesor/asistencia', openSessionId] : ['/profesor/asistencia'], {
      queryParams: openSessionId ? {} : { materia: c.assignmentId },
    });
  }
}
