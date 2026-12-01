import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { LucideChartColumn, LucideChevronLeft, LucideClock, LucideFileText, LucideSpotlight, LucideTrendingDown, LucideTriangleAlert, LucideUserRoundX } from '../../../shared/icons/lucide-icons';
import { forkJoin } from 'rxjs';
import { ANALYTICS_REPOSITORY } from '../../../core/data/analytics.repository';
import { ApiError } from '../../../core/data/api-error';
import { JUSTIFICATION_REPOSITORY } from '../../../core/data/justification.repository';
import { TUTORING_REPOSITORY } from '../../../core/data/tutoring.repository';
import { AvatarComponent } from '../../../shared/components/avatar/avatar.component';
import { BadgeComponent, Tone } from '../../../shared/components/badge/badge.component';
import { IconComponent } from '../../../shared/components/icon/icon.component';
import { EmptyStateComponent } from '../../../shared/components/state/empty-state.component';
import { LoadingStateComponent } from '../../../shared/components/state/loading-state.component';
import { Alert, AlertRule, GradeCategory, UncontractedStudentIndicator } from '../../../shared/models/analytics.model';
import { Justification, JUSTIFICATION_STATUS_LABEL, JustificationStatus } from '../../../shared/models/justification.model';
import { FollowUp, StudentOverview, parseNote } from '../../../shared/models/tutoring.model';
import { attendancePct } from '../../../shared/utils/attendance';
import { RULE_TITLE, SEVERITY_TONE, STATUS_LABEL, severityOf } from '../../../shared/utils/alert-presentation';
import { formatLongDate, formatShortDate, toIsoDate } from '../../../shared/utils/date-utils';
import { avgText, fullName, groupLabel, initialsOfPerson, pctText } from '../tutor-format';

type Tab = 'resumen' | 'calificaciones' | 'asistencia' | 'justificaciones' | 'alertas' | 'seguimientos';
const TABS: readonly { id: Tab; label: string }[] = [
  { id: 'resumen', label: 'Resumen' }, { id: 'calificaciones', label: 'Calificaciones' }, { id: 'asistencia', label: 'Asistencia' },
  { id: 'justificaciones', label: 'Justificaciones' }, { id: 'alertas', label: 'Alertas' }, { id: 'seguimientos', label: 'Seguimientos' },
];
const RULE_ICON = { GRADE_NA_UNIT: LucideTrendingDown, ATTENDANCE_DROP: LucideClock, UNJUSTIFIED_ABSENCES: LucideUserRoundX, PENDING_JUSTIFICATIONS: LucideFileText } as const;
const CATEGORY_TONE: Record<GradeCategory, string> = { NA: 'bg-danger-bg text-danger-fg', SA: 'bg-warning-bg text-warning-fg', DE: 'bg-info-bg text-info-fg', AU: 'bg-success-bg text-success-fg' };
const JUSTIFICATION_TONE: Record<JustificationStatus, Tone> = { PENDING_TUTOR: 'warning', PENDING_TEACHER: 'info', TUTOR_REJECTED: 'danger', TEACHER_REJECTED: 'danger', JUSTIFIED: 'success' };

/**
 * Detalle del alumno. Desktop: Figma 183:13221. Mobile: Figma 201:3565. Figma solo trae el frame de «Resumen»; las demás
 * pestañas (Calificaciones, Asistencia, Justificaciones, Alertas, Seguimientos) se construyeron con los mismos patrones
 * visuales a partir de los datos reales. SOLO LECTURA: el tutor no modifica calificaciones ni asistencias (el contrato no
 * se lo permite); lo único que escribe es un seguimiento (pantalla Seguimientos). Sin captura ≠ 0: una unidad sin
 * calificación se muestra «—». Promedio, variación de unidad y «Antes» son indicadores SIMULADOS.
 */
@Component({
  selector: 'edu-tutor-student-detail-page',
  imports: [AvatarComponent, BadgeComponent, EmptyStateComponent, IconComponent, LoadingStateComponent, NgTemplateOutlet, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (loading() && !overview()) {
      <edu-loading-state label="Cargando al alumno…" />
    } @else if (error(); as e) {
      <edu-empty-state [title]="e === 'forbidden' ? 'Sin acceso a este alumno' : e === 'missing' ? 'Alumno no encontrado' : 'No se pudo cargar al alumno'" [description]="e === 'forbidden' ? 'Solo puedes consultar alumnos de los grupos que tutoras.' : 'Vuelve a Mis alumnos e inténtalo de nuevo.'">
        <a routerLink="/tutor/alumnos" class="rounded-button border border-border px-4 py-2 text-[13px] font-semibold text-ink hover:bg-canvas">Volver a Mis alumnos</a>
      </edu-empty-state>
    } @else if (overview(); as ov) {
      <div class="flex flex-col gap-4 lg:gap-5">
        <header class="flex items-center gap-3">
          <a routerLink="/tutor/alumnos" class="flex size-8 shrink-0 items-center justify-center rounded-full text-ink hover:bg-canvas lg:hidden" aria-label="Volver a Mis alumnos"><edu-icon [name]="icons.back" [size]="22" /></a>
          <edu-avatar [initials]="initials()" [size]="48" [textSize]="20" />
          <div class="flex min-w-0 flex-col">
            <h1 class="m-0 truncate text-[22px] font-bold leading-[normal] text-ink lg:text-[28px]">{{ name() }}</h1>
            <p class="m-0 text-[12px] leading-[normal] text-muted">{{ ov.enrollment.student.institutional_number }} · {{ group() }} · {{ ov.enrollment.academic_term.name }}</p>
          </div>
        </header>

        <nav class="-mx-4 flex gap-5 overflow-x-auto border-b border-border px-4 lg:mx-0 lg:px-0" role="tablist" aria-label="Secciones del alumno">
          @for (t of tabs; track t.id) {
            <button type="button" role="tab" class="shrink-0 border-b-2 pb-2 text-[14px] leading-[normal]" [class]="tab() === t.id ? 'border-primary font-semibold text-primary-strong' : 'border-transparent text-muted hover:text-ink'" [attr.aria-selected]="tab() === t.id" (click)="setTab(t.id)">{{ t.label }}</button>
          }
        </nav>

        @switch (tab()) {
          @case ('resumen') {
            <section class="grid grid-cols-1 gap-[10px] min-[360px]:grid-cols-2 lg:grid-cols-4" aria-label="Indicadores del alumno">
              <div class="flex min-w-0 flex-col gap-3 rounded-card border border-border bg-surface px-[17px] py-[14px] shadow-card">
                <div class="flex items-center gap-2 border-b border-dashed border-border pb-3"><span class="flex size-9 shrink-0 items-center justify-center rounded-tile bg-warning-bg text-warning-fg"><edu-icon [name]="icons.chart" [size]="20" /></span><h3 class="m-0 text-[16px] font-bold tracking-[0.5px] text-ink">Promedio</h3></div>
                <p class="m-0 text-[30px] font-bold leading-[normal] text-ink" title="Indicador simulado">{{ avg(indicator()?.average_score ?? null) }}</p>
                <p class="m-0 text-[12px] leading-[normal] text-muted">{{ deltaText() }}</p>
              </div>
              <div class="flex min-w-0 flex-col gap-3 rounded-card border border-border bg-surface px-[17px] py-[14px] shadow-card">
                <div class="flex items-center gap-2 border-b border-dashed border-border pb-3"><span class="flex size-9 shrink-0 items-center justify-center rounded-tile bg-warning-bg text-warning-fg"><edu-icon [name]="icons.alert" [size]="20" /></span><h3 class="m-0 text-[16px] font-bold tracking-[0.5px] text-ink">Asistencia</h3></div>
                <p class="m-0 text-[30px] font-bold leading-[normal] text-ink" title="Asistencia ajustada por justificantes">{{ pct(totals().pct) }}</p>
                <p class="m-0 text-[12px] leading-[normal] text-muted">@if (indicator()?.attendance_previous_pct !== null && indicator()?.attendance_previous_pct !== undefined) { Antes <span class="font-semibold text-warning-fg">{{ pct(indicator()?.attendance_previous_pct ?? null) }}</span> } @else { Sin periodo previo }</p>
              </div>
              <div class="flex min-w-0 flex-col gap-3 rounded-card border border-border bg-surface px-[17px] py-[14px] shadow-card">
                <div class="flex items-center gap-2 border-b border-dashed border-border pb-3"><span class="flex size-9 shrink-0 items-center justify-center rounded-tile bg-danger-bg text-danger-fg"><edu-icon [name]="icons.absent" [size]="20" /></span><h3 class="m-0 text-[16px] font-bold tracking-[0.5px] text-ink">Faltas</h3></div>
                <p class="m-0 text-[30px] font-bold leading-[normal] text-ink">{{ totals().absent }}</p>
                <p class="m-0 text-[12px] leading-[normal] text-muted"><span class="font-semibold text-danger-fg">{{ totals().late }}</span> retardos · {{ totals().justified }} justificadas</p>
              </div>
              <div class="flex min-w-0 flex-col gap-3 rounded-card border border-border bg-surface px-[17px] py-[14px] shadow-card">
                <div class="flex items-center gap-2 border-b border-dashed border-border pb-3"><span class="flex size-9 shrink-0 items-center justify-center rounded-tile bg-info-bg text-info-fg"><edu-icon [name]="icons.followUp" [size]="20" /></span><h3 class="m-0 text-[16px] font-bold tracking-[0.5px] text-ink">Seguimientos</h3></div>
                <p class="m-0 text-[30px] font-bold leading-[normal] text-ink">{{ followUps().length }}</p>
                <p class="m-0 text-[12px] leading-[normal] text-muted">@if (nextReview(); as n) { <span class="font-semibold text-info-fg">1</span> próximo · {{ short(n) }} } @else { Sin revisión próxima }</p>
              </div>
            </section>

            <section class="flex min-w-0 flex-col gap-3 rounded-card border border-border bg-surface px-[21px] py-[17px] shadow-card" aria-labelledby="explicables">
              <h2 id="explicables" class="m-0 text-[18px] font-bold leading-[normal] tracking-[0.72px] text-ink">Indicadores explicables</h2>
              @if (openAlerts().length === 0) {
                <p class="m-0 text-[13px] text-muted">El alumno no tiene alertas abiertas. Las alertas se actualizan al recalcularlas (ver Alertas).</p>
              } @else {
                <ul class="m-0 flex list-none flex-col gap-1 p-0">
                  @for (a of openAlerts().slice(0, 2); track a.id) { <li><ng-container *ngTemplateOutlet="alertRow; context: { $implicit: a }" /></li> }
                </ul>
              }
            </section>
            @if (openAlerts().length > 2) {
              <section class="flex min-w-0 flex-col gap-3 rounded-card border border-border bg-surface px-[21px] py-[17px] shadow-card" aria-labelledby="otras">
                <h2 id="otras" class="m-0 text-[18px] font-bold leading-[normal] tracking-[0.72px] text-ink">{{ openAlerts().length - 2 === 1 ? 'Otra alerta abierta del alumno' : 'Otras alertas abiertas del alumno' }}</h2>
                <ul class="m-0 flex list-none flex-col gap-1 p-0">
                  @for (a of openAlerts().slice(2, 5); track a.id) { <li><ng-container *ngTemplateOutlet="alertRow; context: { $implicit: a }" /></li> }
                </ul>
                @if (openAlerts().length > 5) { <button type="button" class="self-start text-[13px] font-semibold text-primary-strong hover:underline" (click)="setTab('alertas')">Ver las {{ openAlerts().length }} alertas</button> }
              </section>
            }
          }
          @case ('calificaciones') {
            <section class="flex min-w-0 flex-col gap-3 rounded-card border border-border bg-surface px-[21px] py-[17px] shadow-card" aria-label="Calificaciones por materia">
              <p class="m-0 text-[12px] leading-5 text-muted">Calificaciones de 0 a 100: NA (menor que 80), SA (80 a 89.99), DE (90 a 99.99) y AU (100). Una unidad sin captura se muestra «—»; no equivale a cero. Solo lectura: las captura el profesor.</p>
              @for (s of overview()?.subjects ?? []; track s.subject_enrollment_id) {
                <div class="flex flex-col gap-2 border-t border-border pt-3 first:border-t-0 first:pt-0">
                  <div class="flex items-baseline justify-between gap-3"><h3 class="m-0 text-[15px] font-bold text-ink">{{ s.subject.name }}</h3><span class="text-[11px] text-muted">{{ s.teacher.name }}</span></div>
                  <ul class="m-0 grid list-none grid-cols-3 gap-2 p-0">
                    @for (u of s.grades.units; track u.subject_unit_id) {
                      <li class="flex flex-col items-center gap-1 rounded-panel bg-canvas px-2 py-2">
                        <span class="text-[10px] font-semibold uppercase text-muted">U{{ u.unit_number }}</span>
                        @if (u.grade; as g) { <span class="text-[16px] font-bold text-ink">{{ g.score }}</span><span class="rounded-full px-2 py-[2px] text-[10px] font-bold" [class]="categoryTone[g.category]" [attr.aria-label]="'Categoría ' + g.category">{{ g.category }}</span> }
                        @else { <span class="text-[16px] font-bold text-muted" aria-label="Sin captura">—</span><span class="text-[10px] text-muted">Pendiente</span> }
                      </li>
                    }
                  </ul>
                </div>
              } @empty { <edu-empty-state title="Sin materias" description="El alumno no tiene materias en este grupo." /> }
            </section>
          }
          @case ('asistencia') {
            <section class="flex min-w-0 flex-col gap-3 rounded-card border border-border bg-surface px-[21px] py-[17px] shadow-card" aria-label="Asistencia por materia">
              <p class="m-0 text-[12px] leading-5 text-muted">Solo cuentan las sesiones cerradas. El porcentaje es asistencia ajustada por justificantes: (presentes + retardos) / (presentes + retardos + faltas); las faltas justificadas salen del denominador. Solo lectura: la registra el profesor.</p>
              @for (s of overview()?.subjects ?? []; track s.subject_enrollment_id) {
                <div class="flex flex-col gap-2 border-t border-border pt-3 first:border-t-0 first:pt-0">
                  <div class="flex items-baseline justify-between gap-3"><h3 class="m-0 text-[15px] font-bold text-ink">{{ s.subject.name }}</h3><span class="text-[13px] font-semibold text-ink">{{ pct(pctOf(s.attendance)) }}</span></div>
                  <ul class="m-0 grid list-none grid-cols-4 gap-2 p-0 text-center">
                    <li class="rounded-panel bg-success-bg px-2 py-2"><span class="block text-[16px] font-bold text-success-fg">{{ s.attendance.present }}</span><span class="text-[10px] text-success-fg">Presentes</span></li>
                    <li class="rounded-panel bg-warning-bg px-2 py-2"><span class="block text-[16px] font-bold text-warning-fg">{{ s.attendance.late }}</span><span class="text-[10px] text-warning-fg">Retardos</span></li>
                    <li class="rounded-panel bg-danger-bg px-2 py-2"><span class="block text-[16px] font-bold text-danger-fg">{{ s.attendance.absent }}</span><span class="text-[10px] text-danger-fg">Faltas</span></li>
                    <li class="rounded-panel bg-info-bg px-2 py-2"><span class="block text-[16px] font-bold text-info-fg">{{ s.attendance.justified }}</span><span class="text-[10px] text-info-fg">Justificadas</span></li>
                  </ul>
                  @if (s.attendance.lates_per_absence) { <p class="m-0 text-[11px] text-muted">Indicador: {{ s.attendance.lates_per_absence }} retardos equivalen a 1 falta → faltas efectivas {{ s.attendance.effective_absences }}. No reescribe los registros.</p> }
                </div>
              } @empty { <edu-empty-state title="Sin materias" description="El alumno no tiene materias en este grupo." /> }
            </section>
          }
          @case ('justificaciones') {
            <section class="flex min-w-0 flex-col gap-3 rounded-card border border-border bg-surface px-[21px] py-[17px] shadow-card" aria-label="Justificaciones del alumno">
              @for (j of justifications(); track j.id) {
                <div class="flex flex-col gap-1 border-t border-border pt-3 first:border-t-0 first:pt-0">
                  <div class="flex flex-wrap items-center gap-2"><edu-badge [tone]="justTone[j.status]">{{ justLabel[j.status] }}</edu-badge><span class="text-[13px] font-bold text-ink">{{ j.absence.subject.name }}</span><span class="text-[11px] text-muted">Falta del {{ long(j.absence.session_date) }}</span></div>
                  <p class="m-0 text-[12px] leading-5 text-ink">{{ j.reason }}</p>
                </div>
              } @empty { <edu-empty-state title="Sin solicitudes" description="El alumno no tiene solicitudes de justificación." /> }
              <a routerLink="/tutor/justificantes" class="self-start text-[13px] font-semibold text-primary-strong hover:underline">Ir a Justificantes</a>
            </section>
          }
          @case ('alertas') {
            <section class="flex min-w-0 flex-col gap-2 rounded-card border border-border bg-surface px-[21px] py-[17px] shadow-card" aria-label="Alertas del alumno">
              @for (a of alerts(); track a.id) {
                <a [routerLink]="['/tutor/alertas', a.id]" class="flex flex-col gap-1 rounded-panel border-t border-border px-1 pt-3 first:border-t-0 first:pt-0 hover:bg-canvas">
                  <span class="flex flex-wrap items-center gap-2"><edu-badge [tone]="a.status === 'RESOLVED' ? 'success' : sevTone[sev(a)]">{{ a.status === 'RESOLVED' ? 'Resuelta' : 'Severidad ' + sev(a).toLowerCase() }}</edu-badge><span class="text-[13px] font-bold text-ink">{{ ruleTitle[a.rule] }}</span></span>
                  <span class="text-[12px] leading-5 text-muted">{{ a.message }}</span>
                </a>
              } @empty { <edu-empty-state title="Sin alertas" description="El alumno no tiene alertas registradas." /> }
            </section>
          }
          @case ('seguimientos') {
            <section class="flex min-w-0 flex-col gap-3 rounded-card border border-border bg-surface px-[21px] py-[17px] shadow-card" aria-label="Historial de seguimientos">
              <div class="flex items-center justify-between gap-3">
                <h2 class="m-0 text-[18px] font-bold tracking-[0.72px] text-ink">Historial</h2>
                @if (canWrite()) { <a routerLink="/tutor/seguimientos" [queryParams]="{ alumno: studentId(), grupo: ov.enrollment.group.id }" class="inline-flex h-9 items-center rounded-button bg-primary-strong px-4 text-[13px] font-semibold text-white hover:opacity-90">Registrar seguimiento</a> }
              </div>
              <p class="m-0 text-[11px] text-muted">Los seguimientos no se editan ni se eliminan: cada intervención es un registro nuevo.</p>
              @for (f of followUps(); track f.id) {
                <article class="flex flex-col gap-1 rounded-panel bg-canvas px-3 py-3">
                  <div class="flex flex-wrap items-center gap-2"><span class="text-[13px] font-bold text-ink">{{ long(f.followup_date) }}</span><span class="text-[11px] text-muted">por {{ f.author.name }}</span>@if (f.next_review_date) { <edu-badge tone="info">Próxima revisión {{ short(f.next_review_date) }}</edu-badge> }</div>
                  @let n = note(f);
                  <p class="m-0 text-[12px] leading-5 text-ink"><strong>Observación:</strong> {{ n.observation }}</p>
                  @if (n.action) { <p class="m-0 text-[12px] leading-5 text-ink"><strong>Acción realizada:</strong> {{ n.action }}</p> }
                  @if (n.agreement) { <p class="m-0 text-[12px] leading-5 text-ink"><strong>Acuerdo:</strong> {{ n.agreement }}</p> }
                </article>
              } @empty { <edu-empty-state title="Sin seguimientos" description="Aún no hay seguimientos registrados para este alumno." /> }
            </section>
          }
        }
      </div>
    }

    <ng-template #alertRow let-a>
      <a [routerLink]="['/tutor/alertas', a.id]" class="flex items-center gap-3 rounded-panel py-2 hover:bg-canvas">
        <span class="flex size-10 shrink-0 items-center justify-center rounded-control" [class]="sev(a) === 'Alta' ? 'bg-danger-bg text-danger-fg' : 'bg-warning-bg text-warning-fg'"><edu-icon [name]="iconOf(a)" [size]="22" /></span>
        <span class="flex min-w-0 flex-1 flex-col"><span class="text-[14px] font-bold leading-[normal] text-ink">{{ titleOf(a) }}</span><span class="truncate text-[12px] leading-[normal] text-muted">{{ a.subject?.name ?? 'Periodo actual' }}</span></span>
        <edu-badge [tone]="sevTone[sev(a)]" title="Severidad simulada">{{ sev(a) === 'Alta' ? 'Alta' : 'Atención' }}</edu-badge>
      </a>
    </ng-template>
  `,
})
export class TutorStudentDetailPage {
  /** `:studentId` de la ruta y `?grupo=` / `?tab=` (component input binding). */
  readonly studentId = input.required<string>();
  readonly grupo = input<string | undefined>(undefined);
  readonly tabParam = input<string | undefined>(undefined, { alias: 'tab' });

  private readonly tutoring = inject(TUTORING_REPOSITORY);
  private readonly analytics = inject(ANALYTICS_REPOSITORY);
  private readonly justRepo = inject(JUSTIFICATION_REPOSITORY);
  private readonly router = inject(Router);

  protected readonly tabs = TABS;
  protected readonly icons = { back: LucideChevronLeft, chart: LucideChartColumn, alert: LucideTriangleAlert, absent: LucideUserRoundX, followUp: LucideSpotlight };
  protected readonly ruleIcon = RULE_ICON;
  protected readonly ruleTitle: Readonly<Record<AlertRule, string>> = RULE_TITLE;
  protected readonly sevTone = SEVERITY_TONE;
  protected readonly categoryTone = CATEGORY_TONE;
  protected readonly justTone = JUSTIFICATION_TONE;
  protected readonly justLabel = JUSTIFICATION_STATUS_LABEL;

  protected readonly loading = signal(true);
  protected readonly error = signal<'forbidden' | 'missing' | 'failed' | null>(null);
  protected readonly overview = signal<StudentOverview | null>(null);
  protected readonly alerts = signal<readonly Alert[]>([]);
  protected readonly followUps = signal<readonly FollowUp[]>([]);
  protected readonly justifications = signal<readonly Justification[]>([]);
  protected readonly indicator = signal<UncontractedStudentIndicator | null>(null);

  protected readonly tab = computed<Tab>(() => (TABS.some((t) => t.id === this.tabParam()) ? (this.tabParam() as Tab) : 'resumen'));
  protected readonly openAlerts = computed(() => this.alerts().filter((a) => a.status !== 'RESOLVED'));
  protected readonly name = computed(() => (this.overview() ? fullName(this.overview()!.enrollment.student) : ''));
  protected readonly initials = computed(() => (this.overview() ? initialsOfPerson(this.overview()!.enrollment.student) : ''));
  protected readonly group = computed(() => {
    const g = this.overview()?.enrollment.group;
    return g ? groupLabel(g.level, g.code) : '';
  });
  protected readonly canWrite = computed(() => this.overview()?.enrollment.academic_term.status !== 'closed');
  protected readonly nextReview = computed(() => {
    const today = toIsoDate(new Date());
    const latest = this.followUps()[0];
    return latest?.next_review_date && latest.next_review_date >= today ? latest.next_review_date : null;
  });
  protected readonly totals = computed(() => {
    const t = { present: 0, late: 0, absent: 0, justified: 0 };
    for (const s of this.overview()?.subjects ?? []) {
      t.present += s.attendance.present; t.late += s.attendance.late; t.absent += s.attendance.absent; t.justified += s.attendance.justified;
    }
    return { ...t, pct: attendancePct(t.present, t.late, t.absent) };
  });
  protected readonly deltaText = computed(() => {
    const i = this.indicator();
    if (!i || i.average_delta === null || i.last_unit === null) return 'Sin unidades comparables';
    const abs = Math.abs(i.average_delta);
    return `U${i.last_unit} ${i.average_delta < 0 ? 'bajó' : 'subió'} ${abs % 1 === 0 ? abs : abs.toFixed(1)}pts`;
  });

  constructor() {
    effect(() => {
      this.studentId();
      this.grupo();
      untracked(() => this.load());
    });
  }

  private load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.tutoring.overview(this.studentId(), this.grupo()).subscribe({
      next: (ov) => {
        const gid = ov.enrollment.group.id;
        forkJoin({
          alerts: this.analytics.alerts({ student_id: this.studentId(), group_id: gid, status: 'ALL', limit: 200 }),
          followUps: this.tutoring.followUps({ student_id: this.studentId(), group_id: gid, limit: 200 }),
          justifications: this.justRepo.list(),
          indicators: this.analytics.uncontractedStudentIndicators(gid),
        }).subscribe({
          next: (r) => {
            this.overview.set(ov);
            this.alerts.set(r.alerts.data);
            this.followUps.set(r.followUps.data);
            this.justifications.set(r.justifications.filter((j) => j.student.id === this.studentId()));
            this.indicator.set(r.indicators.find((i) => i.student_id === this.studentId()) ?? null);
            this.loading.set(false);
          },
          error: () => this.fail(null),
        });
      },
      error: (e: unknown) => this.fail(e),
    });
  }

  private fail(e: unknown): void {
    this.loading.set(false);
    this.error.set(e instanceof ApiError ? (e.status === 403 ? 'forbidden' : e.status === 404 ? 'missing' : 'failed') : 'failed');
  }

  protected setTab(t: Tab): void {
    void this.router.navigate([], { queryParams: { tab: t === 'resumen' ? null : t }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  protected iconOf(a: Alert) {
    return RULE_ICON[a.rule];
  }
  protected titleOf(a: Alert): string {
    return RULE_TITLE[a.rule];
  }
  protected pct = pctText;
  protected avg = avgText;
  protected sev = severityOf;
  protected short = formatShortDate;
  protected long = formatLongDate;
  protected note = (f: FollowUp) => parseNote(f.note);
  protected statusText = STATUS_LABEL;
  protected pctOf(a: { present: number; late: number; absent: number }): number | null {
    return attendancePct(a.present, a.late, a.absent);
  }
}
