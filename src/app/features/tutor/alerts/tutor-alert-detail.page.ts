import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideArrowRight, LucideChevronLeft, LucideChevronRight, LucideInfo, LucidePlus, LucideRefreshCw } from '../../../shared/icons/lucide-icons';
import { forkJoin } from 'rxjs';
import { ANALYTICS_REPOSITORY } from '../../../core/data/analytics.repository';
import { ApiError } from '../../../core/data/api-error';
import { TUTORING_REPOSITORY } from '../../../core/data/tutoring.repository';
import { AvatarComponent } from '../../../shared/components/avatar/avatar.component';
import { BadgeComponent } from '../../../shared/components/badge/badge.component';
import { IconComponent } from '../../../shared/components/icon/icon.component';
import { EmptyStateComponent } from '../../../shared/components/state/empty-state.component';
import { LoadingStateComponent } from '../../../shared/components/state/loading-state.component';
import { ToastService } from '../../../shared/components/toast/toast.service';
import { Alert } from '../../../shared/models/analytics.model';
import { FollowUp, parseNote } from '../../../shared/models/tutoring.model';
import { RULE_TITLE, SEVERITY_TONE, severityOf } from '../../../shared/utils/alert-presentation';
import { formatLongDate, formatShortDate } from '../../../shared/utils/date-utils';
import { fullName, initialsOfPerson } from '../tutor-format';

const num = (v: unknown): number => (typeof v === 'number' ? v : Number.parseFloat(String(v)));

interface Fact {
  readonly label: string;
  readonly value: string;
  readonly tone?: 'danger' | 'warning' | 'success';
}

/**
 * Detalle de alerta. Desktop: Figma 187:19220. Mobile: Figma 201:3411. Explica POR QUÉ se detectó el riesgo con la evidencia
 * objetiva del backend (cifras y umbral aplicados) y el `message` tal cual. Acciones soportadas: registrar un seguimiento
 * (Tutoring) y actualizar las alertas del alumno (recálculo real, con `student_id`). DISCREPANCIA: Figma muestra «Marcar
 * como resuelta», pero el backend no tiene endpoint de resolución: una alerta pasa a RESOLVED cuando la condición deja de
 * cumplirse al recalcular (aquí el botón se sustituye por «Actualizar alertas del alumno»).
 */
@Component({
  selector: 'edu-tutor-alert-detail-page',
  imports: [AvatarComponent, BadgeComponent, EmptyStateComponent, IconComponent, LoadingStateComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (loading() && !alert()) {
      <edu-loading-state label="Cargando la alerta…" />
    } @else if (error(); as e) {
      <edu-empty-state [title]="e === 'forbidden' ? 'Sin acceso a esta alerta' : e === 'missing' ? 'Alerta no encontrada' : 'No se pudo cargar la alerta'" [description]="e === 'forbidden' ? 'Solo puedes consultar alertas de los alumnos que tutoras.' : 'Vuelve a Alertas e inténtalo de nuevo.'">
        <a routerLink="/tutor/alertas" class="rounded-button border border-border px-4 py-2 text-[13px] font-semibold text-ink hover:bg-canvas">Volver a Alertas</a>
      </edu-empty-state>
    } @else if (alert(); as a) {
      <div class="flex flex-col gap-4 lg:gap-5">
        <header class="flex items-start gap-3">
          <a routerLink="/tutor/alertas" class="mt-1 flex size-8 shrink-0 items-center justify-center rounded-full text-ink hover:bg-canvas lg:hidden" aria-label="Volver a Alertas"><edu-icon [name]="icons.back" [size]="22" /></a>
          <div class="flex min-w-0 flex-col gap-2">
            <h1 class="m-0 text-[22px] font-bold leading-[normal] text-ink lg:text-[28px]">{{ title() }}</h1>
            <div class="flex flex-wrap items-center gap-2">
              <edu-badge [tone]="a.status === 'RESOLVED' ? 'success' : 'warning'">{{ a.status === 'RESOLVED' ? 'Resuelta' : a.status === 'ACKNOWLEDGED' ? 'En atención' : 'Abierta' }}</edu-badge>
              <edu-badge [tone]="sevTone[sev()]" title="Severidad simulada: el backend no la define">Severidad {{ sev().toLowerCase() }}</edu-badge>
              <span class="text-[12px] text-muted">Detectada el {{ detected() }}</span>
            </div>
          </div>
        </header>

        <section class="flex flex-wrap items-center gap-3 rounded-card border border-border bg-surface px-4 py-3 shadow-card" aria-label="Alumno">
          <edu-avatar [initials]="initials()" [size]="40" [textSize]="15" />
          <div class="flex min-w-0 flex-1 flex-col gap-1"><span class="truncate text-[16px] font-bold leading-[normal] text-ink">{{ name() }}</span><span class="flex flex-wrap gap-1"><span class="rounded-full bg-neutral-bg px-[9px] py-[2px] text-[10px] font-semibold text-muted">{{ a.student.institutional_number }}</span><span class="rounded-full bg-info-bg px-[9px] py-[2px] text-[10px] font-semibold text-info-fg">Grupo {{ a.group.code }}</span></span></div>
          <a [routerLink]="['/tutor/alumnos', a.student.id]" [queryParams]="{ grupo: a.group.id }" class="inline-flex shrink-0 items-center gap-1 text-[12px] font-semibold text-primary-strong hover:underline">Ver historial <span class="hidden lg:inline">académico</span><edu-icon [name]="icons.chevron" [size]="14" /></a>
        </section>

        <div class="grid items-start gap-[10px] lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <section class="flex min-w-0 flex-col gap-4 rounded-card border border-border bg-surface px-[21px] py-[17px] shadow-card-lg" aria-labelledby="evidencia">
            <header class="flex flex-col"><h2 id="evidencia" class="m-0 text-[18px] font-bold leading-[normal] tracking-[0.72px] text-ink">Evidencia que originó la alerta</h2><p class="m-0 text-[12px] text-muted">{{ a.subject ? a.subject.name : 'Solicitudes de justificación del alumno' }}</p></header>

            @if (a.rule === 'ATTENDANCE_DROP') {
              <div class="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                <div class="flex min-w-0 flex-col gap-1 rounded-panel bg-canvas px-3 py-3 lg:px-4"><span class="text-[10px] font-bold uppercase tracking-[0.5px] text-muted">Asistencia anterior</span><span class="text-[26px] lg:text-[32px] font-bold leading-[normal] text-ink">{{ pct(ev('previous_pct')) }}</span></div>
                <span class="flex size-8 items-center justify-center rounded-full bg-danger-bg text-danger-fg"><edu-icon [name]="icons.arrow" [size]="16" /></span>
                <div class="flex min-w-0 flex-col gap-1 rounded-panel bg-danger-bg px-3 py-3 lg:px-4"><span class="text-[10px] font-bold uppercase tracking-[0.5px] text-danger-fg">Asistencia actual</span><span class="text-[26px] lg:text-[32px] font-bold leading-[normal] text-danger-fg">{{ pct(ev('recent_pct')) }}</span></div>
              </div>
              <div class="flex flex-col gap-2" aria-label="Comparación de asistencia">
                <div class="flex flex-col gap-1"><div class="flex justify-between text-[12px] text-muted"><span>Anterior</span><span>{{ pct(ev('previous_pct')) }}</span></div><div class="h-2 overflow-hidden rounded-full bg-neutral-bg"><div class="h-full rounded-full bg-primary-light" [style.width.%]="ev('previous_pct')"></div></div></div>
                <div class="flex flex-col gap-1"><div class="flex justify-between text-[12px] text-muted"><span>Actual</span><span>{{ pct(ev('recent_pct')) }}</span></div><div class="h-2 overflow-hidden rounded-full bg-neutral-bg"><div class="h-full rounded-full bg-warning-fg" [style.width.%]="ev('recent_pct')"></div></div></div>
                <span class="w-fit rounded-full bg-warning-bg px-[9px] py-[3px] text-[11px] font-semibold text-warning-fg">−{{ ev('drop_points') }} pp (umbral: {{ ev('threshold_points') }} pp en {{ ev('window_sessions') }} sesiones)</span>
              </div>
            } @else {
              <ul class="m-0 grid list-none grid-cols-2 gap-2 p-0 lg:grid-cols-3">
                @for (f of facts(); track f.label) {
                  <li class="flex flex-col gap-1 rounded-panel px-4 py-3" [class]="f.tone === 'danger' ? 'bg-danger-bg' : f.tone === 'warning' ? 'bg-warning-bg' : 'bg-canvas'">
                    <span class="text-[10px] font-bold uppercase tracking-[0.5px]" [class]="f.tone === 'danger' ? 'text-danger-fg' : f.tone === 'warning' ? 'text-warning-fg' : 'text-muted'">{{ f.label }}</span>
                    <span class="text-[24px] font-bold leading-[normal]" [class]="f.tone === 'danger' ? 'text-danger-fg' : f.tone === 'warning' ? 'text-warning-fg' : 'text-ink'">{{ f.value }}</span>
                  </li>
                }
              </ul>
            }

            <div class="flex flex-col gap-1 rounded-panel bg-info-bg px-4 py-3 text-info-fg" role="note">
              <p class="m-0 flex items-start gap-2 text-[13px] leading-5"><edu-icon [name]="icons.info" [size]="18" class="mt-[1px] shrink-0" /><span>{{ a.message }}</span></p>
              <p class="m-0 pl-[26px] text-[12px] leading-5">El sistema presenta evidencia objetiva. La decisión de intervenir corresponde al Tutor.</p>
            </div>
            <p class="m-0 text-[11px] leading-4 text-muted">Regla aplicada ({{ a.rule }}): {{ a.rule_description }} Los umbrales son propuestas técnicas del MVP, no reglas institucionales. Evaluada el {{ evaluated() }}; las alertas guardadas solo cambian al actualizarlas.@if (a.resolved_at) { Resuelta el {{ resolved() }}. }</p>
          </section>

          <aside class="flex min-w-0 flex-col gap-3" aria-label="Acciones">
            <div class="flex flex-col gap-3 rounded-card border border-border bg-surface px-[21px] py-[17px] shadow-card">
              <h2 class="m-0 text-[18px] font-bold leading-[normal] tracking-[0.72px] text-ink">Acciones</h2>
              <a [routerLink]="'/tutor/seguimientos'" [queryParams]="{ alumno: a.student.id, grupo: a.group.id }" class="inline-flex h-11 items-center justify-center gap-2 rounded-button bg-primary-strong px-4 text-[15px] font-semibold text-white hover:opacity-90"><edu-icon [name]="icons.plus" [size]="18" /> Registrar seguimiento</a>
              <button type="button" class="inline-flex h-10 items-center justify-center gap-2 rounded-button border border-border bg-surface px-4 text-[13px] font-semibold text-ink hover:bg-canvas disabled:opacity-50" [disabled]="refreshing()" [attr.aria-busy]="refreshing()" (click)="refresh()"><edu-icon [name]="icons.refresh" [size]="16" /> {{ refreshing() ? 'Actualizando…' : 'Actualizar alertas del alumno' }}</button>
              <p class="m-0 border-t border-dashed border-border pt-3 text-[12px] leading-5 text-muted">Registrar un seguimiento deja constancia de lo conversado y de la próxima revisión. Una alerta se resuelve sola cuando la condición deja de cumplirse y se actualizan las alertas.</p>
            </div>
            <div class="flex flex-col gap-2 rounded-card border border-border bg-surface px-[21px] py-[17px] shadow-card">
              <h2 class="m-0 text-[16px] font-bold leading-[normal] tracking-[0.5px] text-ink">Seguimientos recientes</h2>
              @for (f of followUps().slice(0, 3); track f.id) {
                <div class="flex flex-col gap-[2px] rounded-panel bg-canvas px-3 py-2"><span class="text-[12px] font-bold text-ink">{{ long(f.followup_date) }}</span><span class="text-[12px] leading-5 text-muted">{{ observation(f) }}</span></div>
              } @empty { <p class="m-0 text-[12px] text-muted">El alumno aún no tiene seguimientos.</p> }
            </div>
          </aside>
        </div>
      </div>
    }
  `,
})
export class TutorAlertDetailPage {
  /** `:alertId` de la ruta (component input binding). */
  readonly alertId = input.required<string>();

  private readonly analytics = inject(ANALYTICS_REPOSITORY);
  private readonly tutoring = inject(TUTORING_REPOSITORY);
  private readonly toast = inject(ToastService);

  protected readonly icons = { back: LucideChevronLeft, chevron: LucideChevronRight, arrow: LucideArrowRight, info: LucideInfo, plus: LucidePlus, refresh: LucideRefreshCw };
  protected readonly sevTone = SEVERITY_TONE;
  protected readonly loading = signal(true);
  protected readonly error = signal<'forbidden' | 'missing' | 'failed' | null>(null);
  protected readonly alert = signal<Alert | null>(null);
  protected readonly followUps = signal<readonly FollowUp[]>([]);
  protected readonly refreshing = signal(false);

  protected readonly title = computed(() => (this.alert() ? RULE_TITLE[(this.alert() as Alert).rule] : ''));
  protected readonly sev = computed(() => severityOf(this.alert() as Alert));
  protected readonly name = computed(() => fullName((this.alert() as Alert).student));
  protected readonly initials = computed(() => initialsOfPerson((this.alert() as Alert).student));
  protected readonly detected = computed(() => formatShortDate((this.alert() as Alert).created_at.slice(0, 10)).replace(/ \d{4}$/, ''));
  protected readonly evaluated = computed(() => new Date((this.alert() as Alert).evaluated_at).toLocaleString('es-MX', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }));
  protected readonly resolved = computed(() => formatShortDate(((this.alert() as Alert).resolved_at ?? '').slice(0, 10)));

  /** Cifras objetivas de la evidencia de cada regla (las que el backend calcula y cita en el mensaje). */
  protected readonly facts = computed<readonly Fact[]>(() => {
    const a = this.alert();
    if (!a) return [];
    const e = a.evidence;
    switch (a.rule) {
      case 'GRADE_NA_UNIT':
        return [
          { label: `Unidad ${String(e['unit_number'])}`, value: num(e['score']).toFixed(2), tone: 'danger' },
          { label: 'Categoría', value: String(e['category']), tone: 'danger' },
          { label: 'Mínimo para no ser NA', value: '80.00' },
        ];
      case 'UNJUSTIFIED_ABSENCES':
        return [
          { label: 'Faltas sin justificar', value: String(e['unjustified_absences']), tone: 'danger' },
          { label: 'Umbral de la regla', value: String(e['threshold']) },
          { label: 'Sesiones cerradas', value: String(e['closed_session_records']) },
          { label: 'Retardos', value: String(e['lates']), tone: 'warning' },
          { label: 'Justificadas', value: String(e['justified_absences']) },
          { label: 'Con solicitud pendiente', value: String(e['absences_with_pending_request']) },
        ];
      default:
        return [
          { label: 'Pendientes del tutor', value: String(e['pending_tutor']), tone: 'warning' },
          { label: 'Pendientes del profesor', value: String(e['pending_teacher']) },
          { label: 'Solicitud más antigua', value: formatShortDate(String(e['oldest_pending_request_date'])) },
        ];
    }
  });

  constructor() {
    effect(() => {
      this.alertId();
      untracked(() => this.load());
    });
  }

  private load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.analytics.alert(this.alertId()).subscribe({
      next: (a) => {
        this.tutoring.followUps({ student_id: a.student.id, group_id: a.group.id, limit: 50 }).subscribe({
          next: (f) => { this.alert.set(a); this.followUps.set(f.data); this.loading.set(false); },
          error: () => { this.alert.set(a); this.loading.set(false); },
        });
      },
      error: (e: unknown) => { this.loading.set(false); this.error.set(e instanceof ApiError ? (e.status === 403 ? 'forbidden' : e.status === 404 ? 'missing' : 'failed') : 'failed'); },
    });
  }

  protected ev(key: string): number {
    return num((this.alert() as Alert).evidence[key]);
  }
  protected pct(v: number): string {
    return `${Math.round(v)}%`;
  }
  protected long = formatLongDate;
  protected observation = (f: FollowUp): string => parseNote(f.note).observation;

  /** Recalcula solo a este alumno en su grupo; la alerta puede resolverse si la condición ya no se cumple. */
  protected refresh(): void {
    const a = this.alert();
    if (!a || this.refreshing()) return;
    this.refreshing.set(true);
    forkJoin({ r: this.analytics.recalculateAlerts(a.group.id, a.student.id) }).subscribe({
      next: ({ r }) => {
        this.refreshing.set(false);
        this.toast.success('Alertas del alumno actualizadas', `${r.created} nuevas, ${r.updated} actualizadas y ${r.resolved} resueltas.`);
        this.load();
      },
      error: (e: unknown) => {
        this.refreshing.set(false);
        this.toast.error('No se pudieron actualizar', e instanceof ApiError && e.code === 'term_closed' ? 'El periodo está cerrado.' : 'Inténtalo de nuevo.');
      },
    });
  }
}
