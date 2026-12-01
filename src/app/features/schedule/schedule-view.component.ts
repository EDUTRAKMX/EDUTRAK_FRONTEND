import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { LucideDownload } from '../../shared/icons/lucide-icons';
import { forkJoin } from 'rxjs';
import { GROUP_REPOSITORY } from '../../core/data/group.repository';
import { SCHEDULE_REPOSITORY } from '../../core/data/schedule.repository';
import { TERM_REPOSITORY } from '../../core/data/term.repository';
import { CalendarSlot, WeekCalendarComponent } from '../../shared/components/week-calendar/week-calendar.component';
import { IconComponent } from '../../shared/components/icon/icon.component';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { EmptyStateComponent } from '../../shared/components/state/empty-state.component';
import { LoadingStateComponent } from '../../shared/components/state/loading-state.component';
import { ToastService } from '../../shared/components/toast/toast.service';
import { downloadCsv } from '../../shared/utils/csv';
import { compactTermName } from '../../shared/utils/date-format';
import { loadable } from '../../shared/utils/loadable';
import { defaultConfig, breakOf } from '../../shared/utils/schedule-grid';
import { DAY_LONG, fromMinutes, toMinutes } from '../../shared/utils/schedule-utils';

/**
 * Horario semanal de solo lectura COMPARTIDO por Profesor (Figma 131:4809 / 176:583) y Alumno (Figma 159:1648 / 183:11189).
 * Usa las MISMAS franjas que arma el Director (`GET /academic/schedules`: cada rol solo recibe las franjas visibles para él).
 * El horario no se edita aquí (solo el Director). "Descargar horario" genera un CSV en el navegador (el backend no exporta).
 */
@Component({
  selector: 'edu-schedule-view',
  // `role="student"` es un input de datos, no un rol ARIA: no debe quedar como atributo del elemento (axe: aria-roles).
  host: { '[attr.role]': 'null' },
  imports: [EmptyStateComponent, IconComponent, LoadingStateComponent, PageHeaderComponent, WeekCalendarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col gap-5 lg:gap-[22px]">
      <edu-page-header title="Horario" [subtitle]="'Tus clases de la semana' + (termLabel() ? ' · ' + termLabel() : '')">
        <button slot="action" type="button" class="inline-flex h-10 items-center justify-center gap-2 rounded-button border border-border bg-surface px-4 text-[13px] font-semibold text-ink hover:bg-canvas" (click)="download()">
          <edu-icon [name]="icons.download" [size]="16" /> Descargar horario
        </button>
      </edu-page-header>

      @if (data.loading()) {
        <edu-loading-state label="Cargando tu horario…" />
      } @else if (data.error(); as message) {
        <edu-empty-state title="No se pudo cargar tu horario" [description]="message">
          <button type="button" class="rounded-button border border-border px-4 py-2 text-[13px] font-semibold text-ink hover:bg-canvas" (click)="data.reload()">Reintentar</button>
        </edu-empty-state>
      } @else if (slots().length === 0) {
        <edu-empty-state title="Sin clases" description="Todavía no tienes franjas en tu horario. El Director las asigna." />
      } @else {
        <section class="hidden rounded-card border border-border bg-surface px-4 py-4 shadow-card-lg lg:block" aria-label="Calendario semanal">
          <edu-week-calendar [slots]="slots()" [startMin]="bounds().start" [endMin]="bounds().end" [breakStart]="breakBand().start" [breakMinutes]="breakBand().minutes" />
        </section>

        <section class="flex flex-col gap-[10px] lg:hidden" aria-label="Horario por día">
          <article class="flex flex-col gap-1 rounded-card border border-border bg-surface px-[17px] py-[14px] shadow-card">
            <h2 class="m-0 text-[16px] font-bold leading-[normal] text-ink">Jornada e intervalos</h2>
            <p class="m-0 text-[12px] leading-5 text-muted">{{ classrooms() }}</p>
            <p class="m-0 rounded-control bg-info-bg px-3 py-2 text-[12px] font-semibold leading-[normal] text-info-fg">Receso diario · {{ breakText() }}</p>
          </article>
          @for (d of days; track d) {
            <article class="flex flex-col gap-2 rounded-card border border-border bg-surface px-[17px] py-[14px] shadow-card">
              <h3 class="m-0 text-[14px] font-bold leading-[normal] text-ink">{{ long[d] }}</h3>
              <ul class="m-0 flex list-none flex-col p-0">
                @for (s of byDay(d + 1); track s.id) {
                  <li class="flex flex-col gap-[2px] border-t border-border py-2 first:border-t-0">
                    <span class="text-[12px] font-semibold leading-[normal] text-info-fg">{{ time(s) }}</span>
                    <span class="text-[14px] font-bold leading-[normal] text-ink">{{ s.title }}</span>
                    <span class="text-[11px] leading-[normal] text-muted">{{ s.subtitle }}</span>
                  </li>
                } @empty { <li class="py-2 text-[13px] text-muted">Sin clases.</li> }
              </ul>
            </article>
          }
        </section>
      }
    </div>
  `,
})
export class ScheduleViewComponent {
  /** `teacher`: subtítulo = grupo; `student`: subtítulo = docente (Figma 159:1648 / 183:11189). */
  readonly role = input.required<'teacher' | 'student'>();

  private readonly groups = inject(GROUP_REPOSITORY);
  private readonly schedules = inject(SCHEDULE_REPOSITORY);
  private readonly terms = inject(TERM_REPOSITORY);
  private readonly toast = inject(ToastService);

  protected readonly icons = { download: LucideDownload };
  protected readonly days = [0, 1, 2, 3, 4];
  protected readonly long = DAY_LONG;
  protected readonly data = loadable(() =>
    forkJoin({ assignments: this.groups.listAllAssignments(), allGroups: this.groups.list(), slots: this.schedules.list(), terms: this.terms.list() }),
  );

  /** Varios periodos activos posibles: el horario incluye los de TODOS; la etiqueta muestra el más reciente (o cuántos hay). */
  private readonly activeTerms = computed(() => (this.data.value()?.terms ?? []).filter((t) => t.status === 'active'));
  protected readonly termLabel = computed(() => (this.activeTerms().length > 1 ? `${this.activeTerms().length} periodos activos` : this.activeTerms()[0] ? compactTermName(this.activeTerms()[0].name) : ''));

  /** Franjas del periodo activo con color estable por materia. */
  protected readonly slots = computed<CalendarSlot[]>(() => {
    const d = this.data.value();
    if (!d) return [];
    const activeGroups = new Set(d.allGroups.filter((g) => this.activeTerms().some((t) => t.id === g.academic_term_id)).map((g) => g.id));
    const mine = d.assignments.filter((a) => activeGroups.has(a.group_id));
    const color = new Map(mine.map((a, i) => [a.id, i]));
    return d.slots
      .filter((s) => color.has(s.teaching_assignment_id) && s.day_of_week <= 5)
      .map((s) => ({ id: s.id, day: s.day_of_week, start: toMinutes(s.start_time), end: toMinutes(s.end_time), title: s.subject_name, subtitle: this.role() === 'student' ? s.teacher_name : s.group_code, color: color.get(s.teaching_assignment_id) ?? 0 }));
  });

  protected readonly bounds = computed(() => {
    const base = defaultConfig();
    const s = this.slots();
    return {
      start: Math.min(base.start, Math.floor(Math.min(...s.map((x) => x.start), base.start) / 30) * 30),
      end: Math.max(base.end, Math.ceil(Math.max(...s.map((x) => x.end), base.end) / 30) * 30),
    };
  });
  protected readonly breakBand = computed(() => {
    const b = breakOf(defaultConfig(), 0);
    return { start: b.start, minutes: b.end - b.start };
  });
  protected readonly breakText = computed(() => `${fromMinutes(this.breakBand().start)}–${fromMinutes(this.breakBand().start + this.breakBand().minutes)}`);
  protected readonly classrooms = computed(() => {
    const rooms = [...new Set((this.data.value()?.slots ?? []).map((s) => s.classroom).filter((r): r is string => !!r))].sort();
    return rooms.length ? `Aulas: ${rooms.join(', ')}` : 'Sin aula asignada';
  });

  protected byDay(day: number): CalendarSlot[] {
    return this.slots().filter((s) => s.day === day).sort((a, b) => a.start - b.start);
  }
  protected time(s: CalendarSlot): string {
    return `${fromMinutes(s.start)}–${fromMinutes(s.end)}`;
  }

  /** CSV generado en el navegador a partir de las franjas ya cargadas. */
  protected download(): void {
    const rows = [['Día', 'Inicio', 'Fin', 'Materia', 'Grupo'], ...[...this.slots()].sort((a, b) => a.day - b.day || a.start - b.start).map((s) => [DAY_LONG[s.day - 1], fromMinutes(s.start), fromMinutes(s.end), s.title, s.subtitle])];
    downloadCsv(this.role() === 'student' ? 'horario-alumno.csv' : 'horario-profesor.csv', rows);
    this.toast.info('Horario descargado', `Se exportaron ${this.slots().length} franjas.`);
  }
}
