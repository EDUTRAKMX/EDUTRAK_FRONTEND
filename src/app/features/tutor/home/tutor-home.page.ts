import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideChevronRight, LucideFileText, LucideMoon, LucideSpotlight, LucideSun, LucideTriangleAlert, LucideUsers } from '../../../shared/icons/lucide-icons';
import { SessionStore } from '../../../core/auth/session.store';
import { initialsOf } from '../../../core/auth/profile';
import { AvatarComponent } from '../../../shared/components/avatar/avatar.component';
import { IconComponent } from '../../../shared/components/icon/icon.component';
import { SectionCardComponent } from '../../../shared/components/section-card/section-card.component';
import { StatCardComponent } from '../../../shared/components/stat-card/stat-card.component';
import { EmptyStateComponent } from '../../../shared/components/state/empty-state.component';
import { LoadingStateComponent } from '../../../shared/components/state/loading-state.component';
import { Person } from '../../../shared/models/academic.model';
import { formatShortDate } from '../../../shared/utils/date-utils';
import { greetingFor, longDayLabel } from '../../../shared/utils/date-format';
import { loadable } from '../../../shared/utils/loadable';
import { TutorDataService } from '../tutor-data.service';

/**
 * Inicio del Tutor. Desktop: Figma 161:2153. Mobile: Figma 201:2709 (las mismas secciones apiladas). Cada cifra sale de los
 * repositorios compartidos y coincide con su listado: alumnos (Tutoring), alertas abiertas (Analytics, persistidas),
 * justificantes pendientes de SU revisión (Justification) y revisiones próximas (fecha demostrativa «Próxima revisión»).
 * «Requieren atención» usa la severidad SIMULADA de la interfaz (el backend no la define).
 */
@Component({
  selector: 'edu-tutor-home-page',
  imports: [AvatarComponent, EmptyStateComponent, IconComponent, LoadingStateComponent, RouterLink, SectionCardComponent, StatCardComponent],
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
        <edu-section-card title="Cargando tu panel"><edu-loading-state label="Cargando el panel del Tutor…" /></edu-section-card>
      } @else if (data.error(); as message) {
        <edu-section-card title="No se pudo cargar el panel">
          <edu-empty-state title="Ocurrió un problema" [description]="message">
            <button type="button" class="rounded-button border border-border px-4 py-2 text-[13px] font-semibold text-ink hover:bg-canvas" (click)="data.reload()">Reintentar</button>
          </edu-empty-state>
        </edu-section-card>
      } @else if (vm(); as d) {
        <section class="grid grid-cols-2 gap-[10px] lg:grid-cols-4" aria-label="Indicadores del tutor">
          <edu-stat-card label="Alumnos asignados" [value]="'' + d.students" [icon]="icons.students" tone="success">
            @if (d.groupCodes.length) { {{ d.groupCodes.length === 1 ? 'Grupo' : 'Grupos' }} <span class="font-semibold text-success-fg">{{ d.groupCodes.join(', ') }}</span> } @else { Sin grupos asignados }
          </edu-stat-card>
          <edu-stat-card label="Alertas abiertas" [value]="'' + d.openAlerts" [icon]="icons.alerts" tone="warning">
            <span class="font-semibold text-warning-fg">{{ d.highAlerts }}</span> {{ d.highAlerts === 1 ? 'requiere' : 'requieren' }} atención
          </edu-stat-card>
          <edu-stat-card label="Justificantes" [value]="'' + d.pendingJustifications" [icon]="icons.justifications" tone="info">Pendientes</edu-stat-card>
          <edu-stat-card label="Seguimientos" [value]="'' + d.upcomingCount" [icon]="icons.followUps" tone="success">Próximos 7 días</edu-stat-card>
        </section>

        <div class="grid items-start gap-[10px] lg:grid-cols-2">
          <section class="flex min-w-0 flex-col gap-3 rounded-card border border-border bg-surface px-[21px] py-[17px] shadow-card-lg" aria-labelledby="casos">
            <h2 id="casos" class="m-0 text-[18px] font-bold leading-[normal] tracking-[0.72px] text-ink">Casos que requieren revisión</h2>
            @if (d.cases.length === 0) {
              <edu-empty-state title="Sin casos abiertos" description="Ningún alumno tiene alertas sin resolver." />
            } @else {
              <ul class="m-0 flex list-none flex-col gap-1 p-0">
                @for (c of d.cases; track c.student.id) {
                  <li>
                    <a [routerLink]="['/tutor/alumnos', c.student.id]" [queryParams]="{ grupo: c.groupId }" class="flex items-center gap-3 rounded-panel py-2 hover:bg-canvas">
                      <edu-avatar [initials]="initials(c.student)" [size]="32" [textSize]="13" />
                      <span class="flex min-w-0 flex-1 flex-col"><span class="truncate text-[14px] font-bold leading-[normal] text-ink">{{ fullName(c.student) }}</span><span class="text-[11px] leading-[normal] text-muted">{{ c.student.institutional_number }}</span></span>
                      <span class="shrink-0 rounded-full px-[9px] py-[3px] text-[10px] font-semibold leading-[normal]" [class]="c.tone === 'danger' ? 'bg-danger-bg text-danger-fg' : 'bg-warning-bg text-warning-fg'">{{ c.label }}</span>
                    </a>
                  </li>
                }
              </ul>
            }
          </section>

          <section class="flex min-w-0 flex-col gap-3 rounded-card border border-border bg-surface px-[21px] py-[17px] shadow-card-lg" aria-labelledby="proximos">
            <header class="flex items-center justify-between gap-3">
              <h2 id="proximos" class="m-0 text-[18px] font-bold leading-[normal] tracking-[0.72px] text-ink">Próximos seguimientos</h2>
              @if (d.upcomingCount) { <span class="rounded-full bg-warning-bg px-[9px] py-[3px] text-[10px] font-semibold leading-[normal] text-warning-fg">{{ d.upcomingCount }} por atender</span> }
            </header>
            @if (d.upcoming.length === 0) {
              <edu-empty-state title="Sin revisiones próximas" description="No hay revisiones programadas para los próximos 7 días." />
            } @else {
              <ul class="m-0 flex list-none flex-col gap-1 p-0">
                @for (u of d.upcoming; track u.student.id) {
                  <li>
                    <a routerLink="/tutor/seguimientos" [queryParams]="{ alumno: u.student.id, grupo: u.groupId }" class="flex items-center gap-3 rounded-panel py-2 hover:bg-canvas">
                      <edu-avatar [initials]="initials(u.student)" [size]="32" [textSize]="13" />
                      <span class="min-w-0 flex-1 truncate text-[14px] font-bold leading-[normal] text-ink">{{ fullName(u.student) }}</span>
                      <span class="shrink-0 rounded-full bg-neutral-bg px-[9px] py-[3px] text-[10px] font-semibold uppercase leading-[normal] text-muted">{{ short(u.date) }}</span>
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
export class TutorHomePage {
  private readonly session = inject(SessionStore);
  private readonly service = inject(TutorDataService);

  protected readonly data = loadable(() => this.service.dashboard());
  protected readonly vm = computed(() => this.data.value());
  protected readonly firstName = computed(() => this.session.user()?.first_name ?? '');

  private readonly now = new Date();
  protected readonly greeting = greetingFor(this.now);
  protected readonly today = longDayLabel(this.now);
  protected readonly greetingIcon = this.now.getHours() < 19 ? LucideSun : LucideMoon;
  protected readonly icons = { students: LucideUsers, alerts: LucideTriangleAlert, justifications: LucideFileText, followUps: LucideSpotlight, chevron: LucideChevronRight };

  protected initials(p: Person): string {
    return initialsOf(`${p.first_name} ${p.last_name}`);
  }
  protected fullName(p: Person): string {
    return `${p.first_name} ${p.last_name}`;
  }
  protected short(date: string): string {
    return formatShortDate(date);
  }
}
