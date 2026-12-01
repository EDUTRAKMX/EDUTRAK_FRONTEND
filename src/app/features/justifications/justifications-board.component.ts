import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { LucideChevronLeft, LucideCircleAlert, LucideDownload, LucideFileText, LucideX, LucideArrowRight } from '../../shared/icons/lucide-icons';
import { initialsOf } from '../../core/auth/profile';
import { ApiError } from '../../core/data/api-error';
import { JUSTIFICATION_REPOSITORY } from '../../core/data/justification.repository';
import { AvatarComponent } from '../../shared/components/avatar/avatar.component';
import { BadgeComponent } from '../../shared/components/badge/badge.component';
import { ConfirmDialogComponent } from '../../shared/components/dialog/confirm-dialog.component';
import { DialogComponent } from '../../shared/components/dialog/dialog.component';
import { ButtonComponent } from '../../shared/components/button/button.component';
import { FieldComponent } from '../../shared/components/form/field.component';
import { SearchInputComponent } from '../../shared/components/form/search-input.component';
import { IconComponent } from '../../shared/components/icon/icon.component';
import { EmptyStateComponent } from '../../shared/components/state/empty-state.component';
import { LoadingStateComponent } from '../../shared/components/state/loading-state.component';
import { ToastService } from '../../shared/components/toast/toast.service';
import { DecisionRequest, Justification, JustificationEvidence, JUSTIFICATION_STATUS_LABEL, JustificationStatus } from '../../shared/models/justification.model';
import { BreakpointService } from '../../shared/services/breakpoint.service';
import { EvidenceDownloadService } from './evidence-download.service';
import { JustificationDetailService } from './justification-detail.service';
import { MONTHS_SHORT, WEEKDAYS_LONG, parseIsoDate, toIsoDate } from '../../shared/utils/date-utils';
import { timeAgo } from '../../shared/utils/date-format';
import { loadable } from '../../shared/utils/loadable';

type Tab = 'pending' | 'resolved' | 'tutor';
const DECISION_ERROR: Record<string, string> = {
  justification_finalized: 'La solicitud ya fue resuelta.',
  wrong_review_stage: 'La solicitud ya no espera tu decisión.',
  absence_not_eligible: 'La falta ya no está registrada como falta: no se realizó ningún cambio.',
  comment_required: 'Escribe el motivo del rechazo.',
  forbidden: 'No tienes permiso para decidir esta solicitud.',
};

/**
 * Bandeja de Justificantes compartida por Profesor y Tutor (UNA sola implementación del flujo Alumno → Tutor → Profesor). Profesor. Desktop: Figma 131:3877 (lista a la izquierda y detalle a la derecha). Mobile: Figma 41:11418
 * (tarjetas con "Ver más información") + bottom sheet "Razón de la solicitud" (Status Sheet 41:11360; Container 41:11358 es
 * su contenedor). Flujo real: Alumno → Tutor → Profesor: el docente SOLO decide en `PENDING_TEACHER` de sus asignaciones.
 * Aprobar pasa la falta ABSENT → JUSTIFIED (mismo estado que ve el Director); rechazar exige comentario.
 * Evidencia SIMULADA (solo metadatos; la descarga genera un texto de ejemplo, nunca un documento real).
 * La pestaña "Con el tutor" no está en Figma: muestra las solicitudes que aún esperan al tutor (visibles para el docente, no accionables).
 */
@Component({
  selector: 'edu-justifications-board',
  providers: [JustificationDetailService],
  imports: [AvatarComponent, BadgeComponent, ButtonComponent, ConfirmDialogComponent, DialogComponent, EmptyStateComponent, FieldComponent, IconComponent, LoadingStateComponent, NgTemplateOutlet, ReactiveFormsModule, SearchInputComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col gap-4 lg:gap-5">
      <header class="flex items-center gap-3">
        <h1 class="m-0 text-[24px] font-bold leading-[normal] text-ink lg:text-[28px]">Justificantes</h1>
      </header>

      @if (data.loading() && !data.value()) {
        <edu-loading-state label="Cargando solicitudes…" />
      } @else if (data.error(); as message) {
        <edu-empty-state title="No se pudieron cargar las solicitudes" [description]="message">
          <button type="button" class="rounded-button border border-border px-4 py-2 text-[13px] font-semibold text-ink hover:bg-canvas" (click)="data.reload()">Reintentar</button>
        </edu-empty-state>
      } @else {
        <div class="grid items-start gap-[10px] lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)]">
          <section class="flex min-w-0 flex-col gap-3 rounded-card border border-border bg-surface p-4 shadow-card-lg lg:min-h-[425px]" aria-label="Solicitudes">
            <div class="inline-flex w-full gap-1 rounded-button bg-neutral-bg p-[3px]" role="tablist" aria-label="Estado de las solicitudes">
              @for (t of tabs(); track t.id) {
                <button type="button" role="tab" class="h-9 flex-1 rounded-control px-2 text-[12px] font-semibold leading-[normal]" [class]="tab() === t.id ? 'bg-surface text-primary-strong shadow-dot' : 'text-muted hover:text-ink'" [attr.aria-selected]="tab() === t.id" (click)="setTab(t.id)">{{ t.label }} · {{ t.count }}</button>
              }
            </div>
            <edu-search-input label="Buscar solicitud" placeholder="Buscar por nombre o matrícula…" [value]="query()" (valueChange)="query.set($event)" />
            @if (list().length === 0) {
              <edu-empty-state title="Sin solicitudes" [description]="query() ? 'Ninguna solicitud coincide con la búsqueda.' : 'No hay solicitudes en esta pestaña.'" />
            } @else {
              <ul class="m-0 flex list-none flex-col gap-2 p-0">
                @for (j of list(); track j.id) {
                  <li>
                    <!-- Escritorio: selecciona y muestra el detalle a la derecha -->
                    <button type="button" class="hidden w-full items-center gap-3 rounded-panel px-3 py-2 text-left hover:bg-canvas lg:flex" [class.bg-canvas]="selectedId() === j.id" [attr.aria-current]="selectedId() === j.id ? 'true' : null" (click)="selectedId.set(j.id)">
                      <edu-avatar [initials]="initials(j)" [size]="32" [textSize]="13" />
                      <span class="flex min-w-0 flex-1 flex-col"><span class="truncate text-[13px] font-bold uppercase leading-[normal] text-ink">{{ name(j) }}</span><span class="text-[11px] leading-[normal] text-muted">{{ absenceLabel(j) }}</span></span>
                      <span class="shrink-0 text-[11px] leading-[normal] text-muted">{{ ago(j) }}</span>
                    </button>
                    <!-- Móvil: tarjeta con "Ver más información" -->
                    <article class="flex flex-col gap-3 rounded-card border border-border bg-surface px-4 py-3 shadow-card lg:hidden">
                      <div class="flex items-center gap-3">
                        <edu-avatar [initials]="initials(j)" [size]="36" [textSize]="13" />
                        <span class="flex min-w-0 flex-1 flex-col"><span class="truncate text-[15px] font-bold leading-[normal] text-ink">{{ name(j) }}</span><span class="text-[11px] leading-[normal] text-muted">{{ j.student.institutional_number }}</span></span>
                        <span class="text-[11px] leading-[normal] text-muted">{{ ago(j) }}</span>
                      </div>
                      <div class="flex flex-wrap gap-1"><edu-badge tone="danger">{{ absenceLabel(j) }}</edu-badge><edu-badge tone="neutral">{{ j.absence.subject.name }} · {{ j.absence.group_code }}</edu-badge></div>
                      <p class="m-0 text-[12px] leading-5 text-ink">{{ j.reason }}</p>
                      <button eduButton type="button" class="!h-10 !py-0 !text-[13px]" (click)="openSheet(j)">Ver más información <edu-icon [name]="icons.arrow" [size]="16" /></button>
                    </article>
                  </li>
                }
              </ul>
            }
          </section>

          <section class="hidden min-w-0 rounded-card border border-border bg-surface p-5 shadow-card-lg lg:block" aria-label="Detalle de la solicitud">
            @if (selected(); as j) { <ng-container *ngTemplateOutlet="detail; context: { $implicit: j }" /> } @else { <edu-empty-state title="Selecciona una solicitud" description="Elige una solicitud de la lista para ver su detalle." /> }
          </section>
        </div>
      }
    </div>

    <!-- Detalle compartido (panel de escritorio y bottom sheet móvil) -->
    <ng-template #detail let-j>
      <div class="flex flex-col gap-4">
        <div class="flex items-start gap-3">
          <edu-avatar [initials]="initials(j)" [size]="40" [textSize]="15" />
          <div class="flex min-w-0 flex-1 flex-col"><h2 class="m-0 text-[18px] font-bold leading-[normal] text-ink">{{ name(j) }}</h2><p class="m-0 text-[12px] leading-[normal] text-muted">{{ j.student.institutional_number }} · Enviada {{ ago(j).toLowerCase() }}</p></div>
          <div class="hidden flex-wrap justify-end gap-1 lg:flex"><edu-badge tone="danger">{{ absenceLabel(j) }}</edu-badge><edu-badge tone="neutral">{{ j.absence.subject.name }} · {{ j.absence.group_code }}</edu-badge></div>
        </div>
        <div class="flex flex-wrap gap-1 lg:hidden"><edu-badge tone="danger">{{ absenceLabel(j) }}</edu-badge><edu-badge tone="neutral">{{ j.absence.subject.name }} · {{ j.absence.group_code }}</edu-badge></div>
        <p class="m-0 text-[13px] leading-5 text-ink">{{ j.reason }}</p>
        <div class="flex flex-col gap-2">
          <h3 class="m-0 text-[11px] font-bold uppercase leading-[normal] tracking-[0.5px] text-muted">Documentos</h3>
          @for (e of j.evidence; track e.id) {
            <div class="flex items-center gap-3 rounded-panel border border-border bg-canvas px-3 py-2">
              <span class="flex size-9 shrink-0 items-center justify-center rounded-control bg-danger-bg text-[10px] font-bold text-danger-fg">PDF</span>
              <span class="flex min-w-0 flex-1 flex-col"><span class="truncate text-[12px] font-bold leading-[normal] text-ink">{{ e.original_filename }}</span><span class="text-[11px] leading-[normal] text-muted">PDF · {{ size(e) }} · evidencia simulada</span></span>
              <button type="button" class="flex size-8 items-center justify-center rounded-full border border-border bg-surface text-ink hover:bg-canvas" [attr.aria-label]="'Descargar ' + e.original_filename" (click)="downloadEvidence(j, e)"><edu-icon [name]="icons.download" [size]="16" /></button>
            </div>
          } @empty { <p class="m-0 rounded-panel border border-dashed border-border px-3 py-3 text-[12px] text-muted">Sin documentos adjuntos.</p> }
        </div>
        @if (j.reviews.length) {
          <div class="flex flex-col gap-1">
            <h3 class="m-0 text-[11px] font-bold uppercase leading-[normal] tracking-[0.5px] text-muted">Historial</h3>
            @for (r of j.reviews; track r.id) { <p class="m-0 text-[12px] leading-5 text-muted"><strong class="text-ink">{{ r.stage === 'TUTOR' ? 'Tutor' : 'Profesor' }}</strong> · {{ r.reviewer.name }}: {{ r.decision === 'APPROVED' ? 'aprobó' : 'rechazó' }}{{ r.comment ? ' — ' + r.comment : '' }}</p> }
          </div>
        }
        @if (j.status === actionable()) {
          <div class="flex flex-col-reverse gap-2 lg:flex-row lg:gap-3">
            <button type="button" class="h-11 w-full rounded-button border border-danger-fg lg:flex-1 bg-surface text-[14px] font-semibold text-danger-fg hover:bg-danger-bg disabled:opacity-50" [disabled]="busy()" (click)="askReject(j)">Rechazar</button>
            <button eduButton type="button" class="lg:flex-1" [disabled]="busy()" (click)="askApprove(j)">Aprobar</button>
          </div>
        } @else {
          <p class="m-0 rounded-panel px-3 py-2 text-[12px] font-semibold leading-5" [class]="j.status === 'JUSTIFIED' ? 'bg-success-bg text-success-fg' : j.status === 'PENDING_TUTOR' ? 'bg-warning-bg text-warning-fg' : 'bg-neutral-bg text-muted'" role="status">{{ statusText(j) }}{{ hint(j) }}</p>
        }
      </div>
    </ng-template>

    <!-- Bottom sheet móvil: Razón de la solicitud -->
    <edu-dialog [open]="sheetOpen() && !desktop()" (openChange)="!$event && sheetOpen.set(false)" title="Razón de la solicitud">
      @if (sheetItem(); as j) { <ng-container *ngTemplateOutlet="detail; context: { $implicit: j }" /> }
      <div slot="footer" class="hidden"></div>
    </edu-dialog>

    <edu-confirm-dialog [open]="!!approving()" (openChange)="!$event && !busy() && approving.set(null)" title="Aprobar justificante" [message]="approveMessage()" confirmLabel="Aprobar" [busy]="busy()" [icon]="icons.file" (confirmed)="approve()" />

    <edu-dialog [open]="!!rejecting()" (openChange)="!$event && !busy() && rejecting.set(null)" title="Rechazar justificante" subtitle="Indica el motivo para el alumno." [icon]="icons.alert" [dismissable]="!busy()">
      <form id="reject-form" [formGroup]="rejectForm" (ngSubmit)="reject()" novalidate>
        <edu-field for="reject-comment" label="Motivo del rechazo" [required]="true" [error]="rejectError()">
          <textarea id="reject-comment" rows="4" maxlength="500" class="w-full resize-none rounded-button border bg-surface px-3 py-2 text-[14px] text-ink" [class]="rejectError() ? 'border-danger-fg' : 'border-border'" [formControl]="rejectForm.controls.comment" [attr.aria-invalid]="rejectError() ? 'true' : null" [attr.aria-describedby]="rejectError() ? 'reject-comment-error' : null" data-autofocus></textarea>
        </edu-field>
      </form>
      <div slot="footer" class="flex flex-col-reverse gap-2 lg:flex-row lg:gap-3">
        <button eduButton variant="secondary" type="button" [disabled]="busy()" (click)="rejecting.set(null)">Cancelar</button>
        <button type="submit" form="reject-form" class="inline-flex h-11 w-full items-center justify-center rounded-button bg-danger-fg px-4 text-[16px] font-semibold text-white hover:opacity-90 disabled:opacity-50" [disabled]="busy()" [attr.aria-busy]="busy()">{{ busy() ? 'Rechazando…' : 'Rechazar' }}</button>
      </div>
    </edu-dialog>
  `,
})
export class JustificationsBoardComponent {
  /** Etapa que decide: `TEACHER` (Profesor, Figma 131:3877) o `TUTOR` (Tutor, Figma 183:13667). */
  readonly stage = input.required<'TUTOR' | 'TEACHER'>();

  private readonly repo = inject(JUSTIFICATION_REPOSITORY);
  private readonly toast = inject(ToastService);
  private readonly evidence = inject(EvidenceDownloadService);
  private readonly details = inject(JustificationDetailService);
  protected readonly desktop = inject(BreakpointService).isDesktop;

  protected readonly icons = { back: LucideChevronLeft, alert: LucideCircleAlert, download: LucideDownload, file: LucideFileText, x: LucideX, arrow: LucideArrowRight };
  protected readonly data = loadable(() => this.repo.list());
  protected readonly tab = signal<Tab>('pending');
  protected readonly query = signal('');
  protected readonly selectedId = signal<string | null>(null);
  protected readonly sheetOpen = signal(false);
  private readonly sheetId = signal<string | null>(null);
  protected readonly approving = signal<Justification | null>(null);
  protected readonly rejecting = signal<Justification | null>(null);
  protected readonly busy = signal(false);
  protected readonly rejectForm = new FormGroup({ comment: new FormControl('', { nonNullable: true, validators: [Validators.required] }) });
  private readonly submittedReject = signal(false);
  private readonly commentValue = signal('');

  private readonly all = computed<readonly Justification[]>(() => this.data.value() ?? []);
  private readonly byTab = computed(() => {
    const items = this.all();
    return {
      pending: items.filter((j) => j.status === this.actionable()),
      resolved: items.filter((j) => j.status === 'JUSTIFIED' || j.status === 'TEACHER_REJECTED' || j.status === 'TUTOR_REJECTED' || (this.stage() === 'TUTOR' && j.status === 'PENDING_TEACHER')),
      tutor: items.filter((j) => j.status === 'PENDING_TUTOR'),
    };
  });
  /** Estado en el que ESTA etapa puede decidir. */
  private readonly actionable = computed<JustificationStatus>(() => (this.stage() === 'TUTOR' ? 'PENDING_TUTOR' : 'PENDING_TEACHER'));
  protected readonly tabs = computed(() => [
    { id: 'pending' as const, label: 'Pendientes', count: this.byTab().pending.length },
    { id: 'resolved' as const, label: 'Resueltas', count: this.byTab().resolved.length },
    ...(this.stage() === 'TEACHER' ? [{ id: 'tutor' as const, label: 'Con el tutor', count: this.byTab().tutor.length }] : []),
  ]);
  protected readonly list = computed(() => {
    const q = this.query().trim().toLowerCase();
    return this.byTab()[this.tab()].filter((j) => !q || this.name(j).toLowerCase().includes(q) || j.student.institutional_number.includes(q));
  });
  /** La solicitud elegida con su detalle completo (evidencias y revisiones) cuando ya se cargó; si no, el resumen. */
  protected readonly selected = computed(() => {
    const j = this.list().find((x) => x.id === this.selectedId()) ?? this.list()[0] ?? null;
    return j ? this.details.merge(j) : null;
  });
  protected readonly sheetItem = computed(() => {
    const j = this.all().find((x) => x.id === this.sheetId()) ?? null;
    return j ? this.details.merge(j) : null;
  });
  protected readonly approveMessage = computed(() => {
    const j = this.approving();
    if (!j) return '';
    return this.stage() === 'TUTOR'
      ? `La solicitud de ${this.name(j)} (${this.absenceLabel(j)}) pasará a revisión del profesor. La falta solo quedará justificada si el profesor la aprueba.`
      : `La falta de ${this.name(j)} (${this.absenceLabel(j)}) pasará de falta a justificada. Esta acción es definitiva.`;
  });
  protected readonly rejectError = computed(() => (this.submittedReject() && !this.commentValue().trim() ? 'Escribe el motivo del rechazo.' : null));

  constructor() {
    // Detalle bajo demanda: solo de la solicitud visible (desktop: la elegida; móvil: la de la hoja inferior).
    effect(() => {
      const id = this.sheetOpen() ? this.sheetItem()?.id : this.desktop() ? this.selected()?.id : undefined;
      if (id) untracked(() => this.details.ensure(id));
    });
    // Un nuevo listado (tras aprobar/rechazar o recargar) invalida lo cargado para no mostrar revisiones obsoletas.
    effect(() => {
      this.data.value();
      untracked(() => this.details.invalidate());
    });
    this.rejectForm.controls.comment.valueChanges.subscribe((v) => this.commentValue.set(v));
    effect(() => {
      if (this.rejecting()) {
        untracked(() => {
          this.rejectForm.reset({ comment: '' });
          this.commentValue.set('');
          this.submittedReject.set(false);
        });
      }
    });
  }

  protected name(j: Justification): string {
    return `${j.student.first_name} ${j.student.last_name}`;
  }
  protected initials(j: Justification): string {
    return initialsOf(this.name(j));
  }
  protected ago(j: Justification): string {
    return timeAgo(j.created_at, new Date());
  }
  protected size(e: JustificationEvidence): string {
    return `${Math.round(e.size_bytes / 1024)} KB`;
  }
  /** "Falta · Jueves 8 Oct · Hoy". */
  protected absenceLabel(j: Justification): string {
    const d = parseIsoDate(j.absence.session_date);
    const base = j.absence.attendance_status === 'JUSTIFIED' ? 'Justificada' : 'Falta';
    if (!d) return base;
    const today = j.absence.session_date === toIsoDate(new Date());
    return `${base} · ${WEEKDAYS_LONG[d.getDay()]} ${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}${today ? ' · Hoy' : ''}`;
  }
  /** Complemento del estado cuando ESTA etapa no puede decidir. */
  protected hint(j: Justification): string {
    if (this.stage() === 'TEACHER' && j.status === 'PENDING_TUTOR') return ': el tutor debe aprobar antes de que puedas decidir.';
    if (this.stage() === 'TUTOR' && j.status === 'PENDING_TEACHER') return ': ya la aprobaste; falta la decisión del profesor.';
    return '.';
  }
  private decide(id: string, request: DecisionRequest) {
    return this.stage() === 'TUTOR' ? this.repo.tutorDecision(id, request) : this.repo.teacherDecision(id, request);
  }
  protected statusText(j: Justification): string {
    return JUSTIFICATION_STATUS_LABEL[j.status];
  }
  protected setTab(t: Tab): void {
    this.tab.set(t);
    this.selectedId.set(null);
  }
  protected openSheet(j: Justification): void {
    this.sheetId.set(j.id);
    this.sheetOpen.set(true);
  }

  /** Descarga autorizada de la evidencia vía API (en demo, un marcador de texto). */
  protected downloadEvidence(j: Justification, e: JustificationEvidence): void {
    this.evidence.download(j.id, e);
  }

  protected askApprove(j: Justification): void {
    this.approving.set(j);
  }
  protected askReject(j: Justification): void {
    this.rejecting.set(j);
  }

  protected approve(): void {
    const j = this.approving();
    if (!j || this.busy()) return;
    this.busy.set(true);
    this.decide(j.id, { decision: 'APPROVED' }).subscribe({
      next: () => this.done(this.stage() === 'TUTOR' ? 'Solicitud aprobada' : 'Justificante aprobado', this.stage() === 'TUTOR' ? `La solicitud de ${this.name(j)} pasó a revisión del profesor.` : `La falta de ${this.name(j)} quedó justificada.`),
      error: (e: unknown) => this.failed(e),
    });
  }

  protected reject(): void {
    const j = this.rejecting();
    if (!j || this.busy()) return;
    this.submittedReject.set(true);
    const comment = this.rejectForm.controls.comment.value.trim();
    if (!comment) return;
    this.busy.set(true);
    this.decide(j.id, { decision: 'REJECTED', comment }).subscribe({
      next: () => this.done(this.stage() === 'TUTOR' ? 'Solicitud rechazada' : 'Justificante rechazado', `Se registró el motivo para ${this.name(j)}.`),
      error: (e: unknown) => this.failed(e),
    });
  }

  private done(title: string, message: string): void {
    this.busy.set(false);
    this.approving.set(null);
    this.rejecting.set(null);
    this.sheetOpen.set(false);
    this.selectedId.set(null);
    this.toast.success(title, message);
    this.data.reload();
  }

  private failed(e: unknown): void {
    this.busy.set(false);
    this.approving.set(null);
    this.rejecting.set(null);
    this.toast.error('No se pudo completar la acción', e instanceof ApiError ? (DECISION_ERROR[e.code] ?? 'Inténtalo de nuevo.') : 'Inténtalo de nuevo.');
    this.data.reload();
  }
}
