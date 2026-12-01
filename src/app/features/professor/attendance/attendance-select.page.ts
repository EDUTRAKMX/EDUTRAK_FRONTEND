import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { LucideArrowRight, LucideCircleCheck, LucideClock, LucideChevronRight, LucideFileText } from '../../../shared/icons/lucide-icons';
import { forkJoin, of, switchMap, map } from 'rxjs';
import { ATTENDANCE_REPOSITORY } from '../../../core/data/attendance.repository';
import { GROUP_REPOSITORY } from '../../../core/data/group.repository';
import { JUSTIFICATION_REPOSITORY } from '../../../core/data/justification.repository';
import { SCHEDULE_REPOSITORY } from '../../../core/data/schedule.repository';
import { TERM_REPOSITORY } from '../../../core/data/term.repository';
import { BadgeComponent } from '../../../shared/components/badge/badge.component';
import { IconComponent } from '../../../shared/components/icon/icon.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { EmptyStateComponent } from '../../../shared/components/state/empty-state.component';
import { LoadingStateComponent } from '../../../shared/components/state/loading-state.component';
import { AssignmentAttendanceSummary, AttendanceSession } from '../../../shared/models/attendance.model';
import { TeachingAssignment, ScheduleDetail } from '../../../shared/models/academic.model';
import { toIsoDate } from '../../../shared/utils/date-utils';
import { loadable } from '../../../shared/utils/loadable';
import { dayOfWeekOf, time12, toMinutes } from '../../../shared/utils/schedule-utils';
import { SEGMENT_CLASS, STATUS_TONE } from './attendance-ui';
import { StartSessionDialogComponent } from './start-session-dialog.component';

interface OpenCard {
  readonly session: AttendanceSession;
  readonly subject: string;
  readonly group: string;
  readonly students: number;
  readonly time: string;
  readonly counts: { present: number; late: number; absent: number; justified: number };
  readonly registered: number;
}
interface LaterCard { readonly assignment: TeachingAssignment; readonly scheduleId: string; readonly students: number; readonly time: string; readonly past: boolean }
interface DoneCard { readonly session: AttendanceSession; readonly subject: string; readonly group: string; readonly students: number; readonly present: number; readonly time: string }

/**
 * Asistencia: selección. Desktop: Figma 131:3286 ("En curso", banner de justificantes, "Más tarde hoy", "Finalizadas").
 * Mobile: Figma 22:3. Inicia sesiones (`POST /attendance/sessions`) y abre las abiertas. Con `?materia=` (desde "Pasar asistencia")
 * abre directamente la sesión abierta de esa materia o pide confirmar el inicio de una nueva.
 */
@Component({
  selector: 'edu-attendance-select-page',
  imports: [BadgeComponent, EmptyStateComponent, IconComponent, LoadingStateComponent, PageHeaderComponent, RouterLink, StartSessionDialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col gap-5 lg:gap-6">
      <edu-page-header title="Asistencia" subtitle="Elige una materia para pasar asistencia." />

      @if (data.loading()) {
        <edu-loading-state label="Cargando tus clases…" />
      } @else if (data.error(); as message) {
        <edu-empty-state title="No se pudo cargar la asistencia" [description]="message">
          <button type="button" class="rounded-button border border-border px-4 py-2 text-[13px] font-semibold text-ink hover:bg-canvas" (click)="data.reload()">Reintentar</button>
        </edu-empty-state>
      } @else if (vm(); as d) {
        @if (d.open.length) {
          <section class="flex flex-col gap-2" aria-labelledby="en-curso">
            <h2 id="en-curso" class="m-0 text-[12px] font-bold uppercase leading-[normal] tracking-[0.5px] text-muted">En curso</h2>
            @for (c of d.open; track c.session.id) {
              <article class="flex flex-col gap-3 rounded-card border border-border bg-surface px-[21px] py-[17px] shadow-card lg:flex-row lg:items-center lg:gap-8">
                <div class="flex min-w-0 flex-col gap-1 lg:w-[300px] lg:shrink-0">
                  <div class="flex items-start justify-between gap-2">
                    <h3 class="m-0 text-[16px] font-bold uppercase leading-[normal] text-ink">{{ c.subject }}</h3>
                    <edu-badge tone="success"><span class="mr-1 inline-block size-[5px] rounded-full bg-success-fg" aria-hidden="true"></span>Abierta</edu-badge>
                  </div>
                  <p class="m-0 text-[12px] leading-[normal] text-muted">Grupo {{ c.group }} · {{ c.students }} alumnos</p>
                  <p class="m-0 flex items-center gap-1 text-[12px] leading-[normal] text-muted"><edu-icon [name]="icons.clock" [size]="13" />{{ c.time }}</p>
                </div>
                <div class="flex min-w-0 flex-1 flex-col gap-2">
                  <div class="flex items-center justify-between text-[12px] leading-[normal]"><span class="font-bold text-ink">{{ c.registered }} de {{ c.students }} registrados</span><span class="hidden text-muted lg:inline">{{ c.students - c.registered }} pendientes</span></div>
                  <div class="flex h-[8px] w-full overflow-clip rounded-full bg-neutral-bg" role="img" [attr.aria-label]="c.registered + ' de ' + c.students + ' registrados'">
                    <span class="h-full" [class]="seg.PRESENT" [style.width.%]="pct(c.counts.present, c.students)"></span>
                    <span class="h-full" [class]="seg.LATE" [style.width.%]="pct(c.counts.late, c.students)"></span>
                    <span class="h-full" [class]="seg.ABSENT" [style.width.%]="pct(c.counts.absent, c.students)"></span>
                    <span class="h-full" [class]="seg.JUSTIFIED" [style.width.%]="pct(c.counts.justified, c.students)"></span>
                  </div>
                  <ul class="m-0 flex list-none flex-wrap gap-1 p-0 text-[10px] font-semibold leading-[normal]">
                    <li class="rounded-full bg-success-bg px-2 py-[3px] text-success-fg">{{ c.counts.present }} presentes</li>
                    <li class="rounded-full bg-warning-bg px-2 py-[3px] text-warning-fg">{{ c.counts.late }} retardos</li>
                    <li class="rounded-full bg-danger-bg px-2 py-[3px] text-danger-fg">{{ c.counts.absent }} faltas</li>
                    <li class="rounded-full bg-neutral-bg px-2 py-[3px] text-muted">{{ c.students - c.registered }} pendientes</li>
                  </ul>
                </div>
                <a [routerLink]="['/profesor/asistencia', c.session.id]" class="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-button bg-primary-strong px-4 text-[13px] font-semibold text-white hover:opacity-90">Continuar pasando lista <edu-icon [name]="icons.arrow" [size]="16" /></a>
              </article>
            }
          </section>
        }

        <a routerLink="/profesor/justificantes" class="flex items-center gap-3 rounded-card border border-info-fg/20 bg-info-bg px-4 py-3 hover:opacity-90" [attr.aria-label]="d.pendingJustifications + ' solicitudes de justificante por atender'">
          <span class="flex size-9 shrink-0 items-center justify-center rounded-full bg-info-fg text-white"><edu-icon [name]="icons.file" [size]="18" /></span>
          <span class="flex min-w-0 flex-1 flex-col"><span class="text-[13px] font-bold uppercase leading-[normal] text-info-fg">Solicitudes de justificante</span><span class="text-[12px] leading-[normal] text-info-fg"><span class="hidden lg:inline">Revisa y aprueba o rechaza</span><span class="lg:hidden">Revisión para esta clase</span></span></span>
          <span class="flex size-6 items-center justify-center rounded-full bg-info-fg text-[12px] font-bold text-white">{{ d.pendingJustifications }}</span>
          <edu-icon [name]="icons.chevron" [size]="18" class="text-info-fg" />
        </a>

        <div class="grid gap-5 lg:grid-cols-2 lg:gap-[10px]">
          <section class="flex flex-col gap-2" aria-labelledby="mas-tarde">
            <h2 id="mas-tarde" class="m-0 text-[12px] font-bold uppercase leading-[normal] tracking-[0.5px] text-muted">Más tarde hoy</h2>
            @for (c of d.later; track c.scheduleId) {
              <article class="flex items-center gap-3 rounded-card border border-border bg-surface px-4 py-3 shadow-card">
                <div class="flex min-w-0 flex-1 flex-col"><h3 class="m-0 truncate text-[14px] font-bold uppercase leading-[normal] text-ink">{{ c.assignment.subject_name }}</h3><p class="m-0 text-[12px] leading-[normal] text-muted">Grupo {{ c.assignment.group_code }} · {{ c.students }} alumnos · {{ c.time }}{{ c.past ? ' · Hora pasada' : '' }}</p></div>
                <button type="button" class="h-8 shrink-0 rounded-control bg-success-bg px-3 text-[12px] font-bold text-success-fg hover:opacity-90" [attr.aria-label]="'Iniciar asistencia de ' + c.assignment.subject_name" (click)="start(c.assignment, c.scheduleId)">Iniciar</button>
              </article>
            } @empty { <p class="m-0 rounded-card border border-dashed border-border px-4 py-4 text-[13px] text-muted">No hay más clases pendientes de asistencia hoy.</p> }
          </section>
          <section class="flex flex-col gap-2" aria-labelledby="finalizadas">
            <h2 id="finalizadas" class="m-0 text-[12px] font-bold uppercase leading-[normal] tracking-[0.5px] text-muted"><span class="lg:hidden">Finalizadas hoy</span><span class="hidden lg:inline">Finalizadas</span></h2>
            @for (c of d.done; track c.session.id) {
              <a [routerLink]="['/profesor/asistencia', c.session.id]" class="flex items-center gap-3 rounded-card border border-border bg-surface px-4 py-3 shadow-card hover:bg-canvas">
                <div class="flex min-w-0 flex-1 flex-col"><h3 class="m-0 truncate text-[14px] font-bold uppercase leading-[normal] text-ink">{{ c.subject }}</h3><p class="m-0 text-[12px] leading-[normal] text-muted">Grupo {{ c.group }} · {{ c.present }} de {{ c.students }} presentes · {{ c.time }}</p></div>
                <edu-icon [name]="icons.done" [size]="22" class="text-primary-strong" />
              </a>
            } @empty { <p class="m-0 rounded-card border border-dashed border-border px-4 py-4 text-[13px] text-muted">Aún no has finalizado asistencias hoy.</p> }
          </section>
        </div>
      }
    </div>

    @if (starting(); as s) {
      <edu-start-session-dialog [open]="true" (openChange)="!$event && starting.set(null)" [assignmentId]="s.assignment.id" [scheduleId]="s.scheduleId" [subject]="s.assignment.subject_name" [group]="s.assignment.group_code" (started)="onStarted($event)" />
    }
  `,
})
export class AttendanceSelectPage {
  /** `?materia=<assignmentId>` (component input binding). */
  readonly materia = input<string | undefined>();

  private readonly router = inject(Router);
  private readonly groups = inject(GROUP_REPOSITORY);
  private readonly schedules = inject(SCHEDULE_REPOSITORY);
  private readonly attendance = inject(ATTENDANCE_REPOSITORY);
  private readonly justifications = inject(JUSTIFICATION_REPOSITORY);
  private readonly terms = inject(TERM_REPOSITORY);

  protected readonly icons = { arrow: LucideArrowRight, clock: LucideClock, file: LucideFileText, chevron: LucideChevronRight, done: LucideCircleCheck };
  protected readonly seg = SEGMENT_CLASS;
  protected readonly tone = STATUS_TONE;
  protected readonly starting = signal<{ assignment: TeachingAssignment; scheduleId: string | null } | null>(null);

  protected readonly data = loadable(() =>
    forkJoin({
      assignments: this.groups.listAllAssignments(),
      allGroups: this.groups.list(),
      terms: this.terms.list(),
      schedules: this.schedules.list(),
      pending: this.justifications.list({ status: 'PENDING_TEACHER' }),
    }).pipe(
      switchMap((b) => {
        // El backend permite varios periodos activos: se consideran las clases de TODOS (no se oculta ninguno).
        const activeTerms = new Set(b.terms.filter((t) => t.status === 'active').map((t) => t.id));
        const ids = new Set(b.allGroups.filter((g) => activeTerms.has(g.academic_term_id)).map((g) => g.id));
        const mine = b.assignments.filter((a) => ids.has(a.group_id));
        return (mine.length ? forkJoin(mine.map((a) => this.attendance.assignmentSummary(a.id))) : of([] as AssignmentAttendanceSummary[])).pipe(
          map((summaries) => ({ mine, schedules: b.schedules, summaries, pending: b.pending.filter((j) => mine.some((a) => a.id === j.teaching_assignment_id)).length })),
        );
      }),
    ),
  );

  protected readonly vm = computed(() => {
    const d = this.data.value();
    if (!d) return null;
    const now = new Date();
    const today = toIsoDate(now);
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const day = dayOfWeekOf(now);
    const byId = new Map(d.mine.map((a) => [a.id, a]));
    const summaryOf = new Map(d.summaries.map((s) => [s.teaching_assignment_id, s]));
    const slotTime = (assignmentId: string, session: AttendanceSession): string => {
      const slot = d.schedules.find((s: ScheduleDetail) => s.teaching_assignment_id === assignmentId && s.day_of_week === day);
      if (slot) return `Hoy · ${time12(slot.start_time)} – ${time12(slot.end_time)}`;
      return `Hoy · ${time12(new Date(session.opened_at).toTimeString().slice(0, 5))}`;
    };
    const open: OpenCard[] = [];
    const done: DoneCard[] = [];
    for (const s of d.summaries) {
      const a = byId.get(s.teaching_assignment_id);
      if (!a) continue;
      for (const session of s.sessions) {
        if (session.status === 'OPEN') {
          const counts = session.counts;
          open.push({ session, subject: a.subject_name, group: a.group_code, students: s.students.length, time: slotTime(a.id, session), counts, registered: counts.present + counts.late + counts.absent + counts.justified });
        } else if (session.session_date === today) {
          done.push({ session, subject: a.subject_name, group: a.group_code, students: s.students.length, present: session.counts.present + session.counts.late, time: slotTime(a.id, session) });
        }
      }
    }
    const withSession = new Set([...open.map((o) => o.session.teaching_assignment_id), ...d.summaries.flatMap((s) => s.sessions.filter((x) => x.session_date === today).map((x) => x.teaching_assignment_id))]);
    const later: LaterCard[] = d.schedules
      .filter((s) => s.day_of_week === day && byId.has(s.teaching_assignment_id) && !withSession.has(s.teaching_assignment_id))
      .sort((a, b) => a.start_time.localeCompare(b.start_time))
      .map((s) => ({ assignment: byId.get(s.teaching_assignment_id)!, scheduleId: s.id, students: summaryOf.get(s.teaching_assignment_id)?.students.length ?? 0, time: `${time12(s.start_time)} – ${time12(s.end_time)}`, past: toMinutes(s.end_time) <= nowMin }));
    return { open, later, done, pendingJustifications: d.pending };
  });

  constructor() {
    // Con `?materia=` abre la sesión abierta de esa materia o pide confirmar el inicio de una nueva.
    effect(() => {
      const id = this.materia();
      const d = this.data.value();
      if (!id || !d) return;
      untracked(() => {
        const assignment = d.mine.find((a) => a.id === id);
        if (!assignment) return;
        const open = d.summaries.find((s) => s.teaching_assignment_id === id)?.sessions.find((x) => x.status === 'OPEN');
        if (open) void this.router.navigate(['/profesor/asistencia', open.id], { replaceUrl: true });
        else this.starting.set({ assignment, scheduleId: null });
      });
    });
  }

  protected pct(n: number, total: number): number {
    return total ? (n / total) * 100 : 0;
  }

  protected start(assignment: TeachingAssignment, scheduleId: string): void {
    this.starting.set({ assignment, scheduleId });
  }

  protected onStarted(session: AttendanceSession): void {
    this.starting.set(null);
    void this.router.navigate(['/profesor/asistencia', session.id]);
  }
}
