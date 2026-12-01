import { ChangeDetectionStrategy, Component, computed, effect, untracked, inject, input, model } from '@angular/core';
import { LucideCheck, LucideDownload, LucideFileText, LucideX } from '../../../shared/icons/lucide-icons';
import { DialogComponent } from '../../../shared/components/dialog/dialog.component';
import { IconComponent } from '../../../shared/components/icon/icon.component';
import { ToastService } from '../../../shared/components/toast/toast.service';
import { Justification, JustificationEvidence } from '../../../shared/models/justification.model';
import { EvidenceDownloadService } from '../../justifications/evidence-download.service';
import { JustificationDetailService } from '../../justifications/justification-detail.service';
import { formatLongDate, formatShortDate } from '../../../shared/utils/date-utils';
import { parseReason, requestCode } from '../student-format';

interface Step {
  readonly title: string;
  readonly detail: string;
  readonly state: 'done' | 'rejected' | 'waiting' | 'skipped';
}

/**
 * Consultar justificante. Desktop: modal Figma 158:1381. Mobile: bottom sheet Figma 183:11770. Solo lectura: el alumno no puede
 * editar, cancelar ni aprobar su solicitud (el contrato no lo permite). La línea «Seguimiento» refleja el flujo real
 * Alumno → Tutor → Profesor con los estados del backend. El «#JUS-1042» de Figma es un código derivado del UUID. EVIDENCIA DEMO:
 * la descarga entrega un texto de ejemplo, nunca el documento original (con el backend real se pedirá con `fetch` y token).
 */
@Component({
  selector: 'edu-request-detail-dialog',
  providers: [JustificationDetailService],
  imports: [DialogComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <edu-dialog [open]="open()" (openChange)="open.set($event)" [title]="'Justificante #' + code()" [icon]="icons.file">
      @if (view(); as j) {
        <div class="flex flex-col gap-4">
          <div class="flex flex-wrap gap-1">
            <span class="inline-flex items-center gap-1 rounded-full bg-danger-bg px-[9px] py-[3px] text-[11px] font-semibold text-danger-fg"><edu-icon [name]="icons.x" [size]="12" /> Falta · {{ date(j.absence.session_date) }}</span>
            <span class="inline-flex items-center rounded-full bg-neutral-bg px-[9px] py-[3px] text-[11px] font-semibold text-muted">{{ j.absence.subject.name }} · {{ j.absence.group_code }}</span>
          </div>
          <div class="flex flex-col gap-1">
            <p class="m-0 text-[11px] font-bold uppercase tracking-[0.5px] text-muted">{{ reason().category }}</p>
            <p class="m-0 text-[13px] leading-5 text-ink">{{ reason().description }}</p>
          </div>
          <div class="flex flex-col gap-2">
            <h3 class="m-0 text-[11px] font-bold uppercase leading-[normal] tracking-[0.5px] text-muted">Evidencia</h3>
            @for (e of j.evidence; track e.id) {
              <div class="flex items-center gap-3 rounded-panel border border-border bg-canvas px-3 py-2">
                <span class="flex size-9 shrink-0 items-center justify-center rounded-control bg-danger-bg text-[10px] font-bold text-danger-fg">{{ ext(e) }}</span>
                <span class="flex min-w-0 flex-1 flex-col"><span class="truncate text-[12px] font-bold leading-[normal] text-ink">{{ e.original_filename }}</span><span class="text-[11px] leading-[normal] text-muted">{{ ext(e) }} · {{ size(e) }} · evidencia demo</span></span>
                <button type="button" class="flex size-8 items-center justify-center rounded-full border border-border bg-surface text-ink hover:bg-canvas" [attr.aria-label]="'Descargar ' + e.original_filename" (click)="download(e)"><edu-icon [name]="icons.download" [size]="16" /></button>
              </div>
            } @empty { <p class="m-0 rounded-panel border border-dashed border-border px-3 py-3 text-[12px] text-muted">Sin evidencia adjunta.</p> }
          </div>
          <div class="flex flex-col gap-2">
            <h3 class="m-0 text-[11px] font-bold uppercase leading-[normal] tracking-[0.5px] text-muted">Seguimiento</h3>
            <ol class="m-0 flex list-none flex-col p-0" aria-label="Seguimiento de la solicitud">
              @for (s of steps(); track s.title) {
                <li class="flex gap-3 pb-3 last:pb-0">
                  <span class="mt-[2px] flex size-6 shrink-0 items-center justify-center rounded-full border-2" [class]="s.state === 'done' ? 'border-primary-light bg-primary-light text-white' : s.state === 'rejected' ? 'border-danger-fg bg-danger-bg text-danger-fg' : 'border-border bg-success-bg text-muted'" aria-hidden="true">
                    @if (s.state === 'done') { <edu-icon [name]="icons.check" [size]="14" /> } @else if (s.state === 'rejected') { <edu-icon [name]="icons.x" [size]="14" /> }
                  </span>
                  <span class="flex min-w-0 flex-col"><span class="text-[14px] font-bold leading-[normal] text-ink">{{ s.title }}</span><span class="text-[12px] leading-5 text-muted">{{ s.detail }}</span></span>
                </li>
              }
            </ol>
          </div>
          @if (j.status === 'JUSTIFIED') { <p class="m-0 rounded-panel bg-success-bg px-3 py-2 text-[12px] font-semibold leading-5 text-success-fg" role="status">La falta quedó registrada como justificada.</p> }
          @else if (j.status === 'PENDING_TUTOR' || j.status === 'PENDING_TEACHER') { <p class="m-0 rounded-panel bg-warning-bg px-3 py-2 text-[12px] font-semibold leading-5 text-warning-fg" role="status">La falta sigue registrada como falta hasta que el profesor apruebe la solicitud.</p> }
        </div>
      }
      <div slot="footer"><button type="button" class="inline-flex h-11 w-full items-center justify-center rounded-button border border-border bg-surface px-4 text-[16px] font-semibold text-ink hover:bg-canvas" (click)="open.set(false)">Cerrar</button></div>
    </edu-dialog>
  `,
})
export class RequestDetailDialogComponent {
  readonly request = input<Justification | null>(null);
  readonly open = model<boolean>(false);
  private readonly toast = inject(ToastService);
  private readonly evidence = inject(EvidenceDownloadService);
  private readonly details = inject(JustificationDetailService);

  protected readonly icons = { file: LucideFileText, download: LucideDownload, check: LucideCheck, x: LucideX };

  constructor() {
    // Detalle bajo demanda: solo cuando el diálogo se abre (una vez por solicitud).
    effect(() => {
      const id = this.open() ? this.request()?.id : undefined;
      if (id) untracked(() => this.details.ensure(id));
    });
  }
  /** La solicitud con su detalle completo (evidencias y revisiones) cuando ya se cargó; si no, el resumen del listado. */
  protected readonly view = computed(() => {
    const r = this.request();
    return r ? this.details.merge(r) : null;
  });
  protected readonly code = computed(() => (this.request() ? requestCode(this.request() as Justification) : ''));
  protected readonly reason = computed(() => parseReason(this.request()?.reason ?? ''));

  /** Línea de tiempo con las etapas REALES: solicitud → tutor → profesor (los rechazos terminan el flujo). */
  protected readonly steps = computed<Step[]>(() => {
    const j = this.view();
    if (!j) return [];
    const review = (stage: 'TUTOR' | 'TEACHER') => j.reviews.find((r) => r.stage === stage);
    const tutor = review('TUTOR');
    const teacher = review('TEACHER');
    const out: Step[] = [{ title: 'Solicitud enviada', detail: this.short(j.created_at), state: 'done' }];
    if (!tutor) out.push({ title: 'Tutor pendiente de revisión', detail: 'Esperando revisión', state: 'waiting' });
    else if (tutor.decision === 'REJECTED') out.push({ title: 'Tutor rechazó', detail: `${this.short(tutor.reviewed_at)}${tutor.comment ? ' · ' + tutor.comment : ''}`, state: 'rejected' });
    else out.push({ title: 'Tutor aprobó', detail: this.short(tutor.reviewed_at), state: 'done' });
    if (tutor?.decision === 'APPROVED') {
      if (!teacher) out.push({ title: 'Profesor pendiente de aprobación', detail: 'Esperando revisión', state: 'waiting' });
      else if (teacher.decision === 'REJECTED') out.push({ title: 'Profesor rechazó', detail: `${this.short(teacher.reviewed_at)}${teacher.comment ? ' · ' + teacher.comment : ''}`, state: 'rejected' });
      else out.push({ title: 'Profesor aprobó', detail: `${this.short(teacher.reviewed_at)} · falta justificada`, state: 'done' });
    }
    return out;
  });

  protected date = formatLongDate;
  protected short(iso: string): string {
    return formatShortDate(iso.slice(0, 10));
  }
  protected ext(e: JustificationEvidence): string {
    return e.mime_type === 'application/pdf' ? 'PDF' : e.mime_type === 'image/png' ? 'PNG' : 'JPG';
  }
  protected size(e: JustificationEvidence): string {
    return `${Math.max(1, Math.round(e.size_bytes / 1024))} KB`;
  }
  /** Descarga autorizada vía API (en demo, un marcador de texto). */
  protected download(e: JustificationEvidence): void {
    const id = this.request()?.id;
    if (id) this.evidence.download(id, e);
  }
}
