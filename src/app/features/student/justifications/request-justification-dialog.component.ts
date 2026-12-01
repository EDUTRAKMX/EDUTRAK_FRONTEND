import { APP_ENV } from '../../../core/config/app-config';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { LucideFilePlus, LucideFileText, LucideUploadCloud, LucideX } from '../../../shared/icons/lucide-icons';
import { ApiError } from '../../../core/data/api-error';
import { JUSTIFICATION_REPOSITORY } from '../../../core/data/justification.repository';
import { DialogComponent } from '../../../shared/components/dialog/dialog.component';
import { FieldComponent } from '../../../shared/components/form/field.component';
import { SelectComponent, SelectOption } from '../../../shared/components/form/select-field.component';
import { IconComponent } from '../../../shared/components/icon/icon.component';
import { ToastService } from '../../../shared/components/toast/toast.service';
import {
  EVIDENCE_MIME_TYPES,
  EvidenceDraft,
  JUSTIFICATION_ERROR_TEXT,
  Justification,
  MAX_EVIDENCE_BYTES,
  MAX_EVIDENCE_FILES,
  MAX_REASON_LENGTH,
} from '../../../shared/models/justification.model';
import { formatLongDate } from '../../../shared/utils/date-utils';
import { REASON_OPTIONS, composeReason } from '../student-format';

export interface RequestTarget {
  readonly recordId: string;
  readonly date: string;
  readonly subject: string;
}

const EXT_MIME: Record<string, EvidenceDraft['mime_type']> = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png' };
const kb = (n: number): string => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/**
 * Solicitar justificación. Desktop: modal Figma 156:59. Mobile: bottom sheet Figma 183:11724 (el diálogo común se convierte en
 * hoja inferior en móvil). Crea la solicitud sobre UNA falta propia (`attendance_record_id`); nace en «pendiente de tutor» y NO
 * cambia la asistencia. DISCREPANCIAS: Figma pide «motivo» (lista) + «descripción», pero el backend guarda un solo texto `reason`
 * (se compone «Motivo — Descripción»); Figma admite WebP, el backend solo PDF/JPG/PNG de hasta 10 MiB y 5 archivos (se rechaza
 * WebP); Figma marca la evidencia como obligatoria (el backend la exige solo si `JUSTIFICATION_EVIDENCE_REQUIRED=true`: se
 * conserva el requisito de Figma). EVIDENCIA DEMO: solo se conservan nombre, tipo y tamaño en memoria; el contenido del archivo
 * nunca se lee, se guarda ni se sube (el backend real recibirá `multipart/form-data` con los campos de texto ANTES de los archivos).
 */
@Component({
  selector: 'edu-request-justification-dialog',
  imports: [DialogComponent, FieldComponent, IconComponent, ReactiveFormsModule, SelectComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <edu-dialog [open]="open()" (openChange)="onOpenChange($event)" title="Solicitar justificación" subtitle="Ingresa los datos requeridos." [icon]="icons.plus" [dismissable]="!busy()">
      @if (target(); as t) {
        <form id="request-form" [formGroup]="form" (ngSubmit)="submit()" novalidate class="flex flex-col gap-4">
          <p class="m-0 text-[17px] font-bold leading-[normal] text-ink">Falta del {{ date(t.date) }} · {{ t.subject }}</p>
          <edu-field for="rq-reason" label="Seleccione el motivo" [required]="true">
            <edu-select selectId="rq-reason" ariaLabel="Motivo" [options]="reasonOptions" [value]="form.controls.category.value" (valueChange)="form.controls.category.setValue($event)" />
          </edu-field>
          <edu-field for="rq-description" label="Descripción" [required]="true" [error]="err('description')">
            <textarea id="rq-description" rows="4" class="w-full resize-none rounded-button border bg-surface px-3 py-2 text-[14px] text-ink placeholder:text-muted" [class]="err('description') ? 'border-danger-fg' : 'border-border'" placeholder="Describe lo ocurrido" [maxlength]="maxDescription" [formControl]="form.controls.description" [attr.aria-invalid]="err('description') ? 'true' : null" [attr.aria-describedby]="err('description') ? 'rq-description-error' : null"></textarea>
          </edu-field>
          <edu-field for="rq-evidence" label="Adjuntar evidencia" [required]="evidenceRequired" [error]="evidenceError()">
            <div class="flex flex-col items-center gap-2 rounded-card border-2 border-dashed px-4 py-6 text-center" [class]="dragging() ? 'border-primary bg-success-bg' : evidenceError() ? 'border-danger-fg' : 'border-border'" (dragover)="$event.preventDefault(); dragging.set(true)" (dragleave)="dragging.set(false)" (drop)="onDrop($event)">
              <edu-icon [name]="icons.upload" [size]="34" class="text-primary-light" />
              <p class="m-0 text-[14px] leading-5 text-ink">Arrastra los archivos o <button type="button" class="font-semibold text-primary-strong underline" (click)="picker.click()">Busca</button></p>
              <p class="m-0 text-[12px] leading-4 text-muted">PDF, JPG o PNG · Máx 10 MB · hasta 5 archivos</p>
              <p class="m-0 text-[11px] leading-4 text-warning-fg">Demostración: solo se registran el nombre, el tipo y el tamaño; no se guarda ni se sube el archivo.</p>
              <input #picker id="rq-evidence" type="file" class="sr-only" multiple accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" aria-label="Seleccionar archivos de evidencia" [attr.aria-describedby]="evidenceError() ? 'rq-evidence-error' : null" (change)="onPick($any($event.target))" />
            </div>
          </edu-field>
          @if (fileErrors().length) { <ul class="m-0 flex list-none flex-col gap-1 p-0" role="alert">@for (e of fileErrors(); track $index) { <li class="text-[12px] leading-4 text-danger-fg">{{ e }}</li> }</ul> }
          @if (files().length) {
            <ul class="m-0 flex list-none flex-col gap-2 p-0" aria-label="Archivos seleccionados">
              @for (f of files(); track $index) {
                <li class="flex items-center gap-3 rounded-panel border border-border bg-canvas px-3 py-2">
                  <span class="flex size-9 shrink-0 items-center justify-center rounded-control bg-danger-bg text-[10px] font-bold text-danger-fg">{{ ext(f) }}</span>
                  <span class="flex min-w-0 flex-1 flex-col"><span class="truncate text-[12px] font-bold leading-[normal] text-ink">{{ f.original_filename }}</span><span class="text-[11px] leading-[normal] text-muted">{{ size(f.size_bytes) }} · evidencia demo</span></span>
                  <button type="button" class="flex size-8 items-center justify-center rounded-full border border-border bg-surface text-ink hover:bg-canvas" [attr.aria-label]="'Quitar ' + f.original_filename" (click)="remove($index)"><edu-icon [name]="icons.x" [size]="14" /></button>
                </li>
              }
            </ul>
          }
        </form>
      }
      <div slot="footer" class="flex flex-col-reverse gap-2 lg:flex-row lg:gap-3">
        <button type="button" class="inline-flex h-11 w-full items-center justify-center rounded-button border border-border bg-surface px-4 text-[16px] font-semibold text-ink hover:bg-canvas disabled:opacity-50" [disabled]="busy()" (click)="close()">Cancelar</button>
        <button type="submit" form="request-form" class="inline-flex h-11 w-full items-center justify-center rounded-button bg-primary-strong px-4 text-[16px] font-semibold text-white hover:opacity-90 disabled:opacity-50" [disabled]="busy()" [attr.aria-busy]="busy()">{{ busy() ? 'Enviando…' : 'Enviar solicitud' }}</button>
      </div>
    </edu-dialog>
  `,
})
export class RequestJustificationDialogComponent {
  /** Falta sobre la que se solicita (`null` = cerrado). */
  readonly target = input<RequestTarget | null>(null);
  readonly open = model<boolean>(false);
  readonly created = output<Justification>();
  /** La falta cambió de estado en el servidor (p. ej. ya tiene solicitud): la pantalla debe recargar. */
  readonly stale = output<void>();

  private readonly repo = inject(JUSTIFICATION_REPOSITORY);
  private readonly toast = inject(ToastService);

  protected readonly icons = { plus: LucideFilePlus, file: LucideFileText, upload: LucideUploadCloud, x: LucideX };
  protected readonly reasonOptions: SelectOption[] = REASON_OPTIONS.map((r) => ({ value: r, label: r }));
  protected readonly maxDescription = MAX_REASON_LENGTH - 40;
  protected readonly files = signal<readonly EvidenceDraft[]>([]);
  protected readonly fileErrors = signal<readonly string[]>([]);
  protected readonly dragging = signal(false);
  protected readonly busy = signal(false);
  private readonly submitted = signal(false);
  private readonly tick = signal(0);
  protected readonly form = new FormGroup({
    category: new FormControl<string>(REASON_OPTIONS[0], { nonNullable: true }),
    description: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(/\S/)] }),
  });
  /** Figma marca la evidencia como obligatoria (modo demo). Con el backend real NO se obliga: solo la exige `JUSTIFICATION_EVIDENCE_REQUIRED`; si el servidor la exige, responde 422 y se muestra. */
  protected readonly evidenceRequired = inject(APP_ENV).dataSource !== 'http';
  protected readonly evidenceError = computed(() => (this.evidenceRequired && this.submitted() && this.files().length === 0 ? 'Adjunta al menos un archivo de evidencia (PDF, JPG o PNG).' : null));

  constructor() {
    this.form.valueChanges.subscribe(() => this.tick.update((n) => n + 1));
    effect(() => {
      if (this.open()) {
        untracked(() => {
          this.form.reset({ category: REASON_OPTIONS[0], description: '' });
          this.files.set([]);
          this.fileErrors.set([]);
          this.submitted.set(false);
        });
      }
    });
  }

  protected date = formatLongDate;
  protected size = kb;
  protected ext(f: EvidenceDraft): string {
    return f.mime_type === 'application/pdf' ? 'PDF' : f.mime_type === 'image/png' ? 'PNG' : 'JPG';
  }
  protected err(field: 'description'): string | null {
    this.tick();
    return this.submitted() && this.form.controls[field].invalid ? 'Describe lo ocurrido.' : null;
  }
  protected onOpenChange(v: boolean): void {
    if (!v && this.busy()) return;
    this.open.set(v);
  }
  protected close(): void {
    this.open.set(false);
  }

  protected onPick(input: HTMLInputElement): void {
    this.add(Array.from(input.files ?? []));
    input.value = ''; // permite volver a elegir el mismo archivo
  }
  protected onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(false);
    this.add(Array.from(event.dataTransfer?.files ?? []));
  }

  /** Valida como el backend (tipo, vacío, 10 MiB, 5 archivos). El `File` se conserva solo en memoria hasta enviarlo (el repositorio HTTP lo sube; el mock solo usa los metadatos). */
  private add(picked: readonly File[]): void {
    const errors: string[] = [];
    const next = [...this.files()];
    for (const f of picked) {
      const mime = (EVIDENCE_MIME_TYPES as readonly string[]).includes(f.type) ? (f.type as EvidenceDraft['mime_type']) : EXT_MIME[f.name.split('.').pop()?.toLowerCase() ?? ''];
      if (!mime || (f.type && !(EVIDENCE_MIME_TYPES as readonly string[]).includes(f.type))) errors.push(`${f.name}: ${JUSTIFICATION_ERROR_TEXT['unsupported_evidence_type']}`);
      else if (f.size <= 0) errors.push(`${f.name}: ${JUSTIFICATION_ERROR_TEXT['empty_evidence']}`);
      else if (f.size > MAX_EVIDENCE_BYTES) errors.push(`${f.name}: ${JUSTIFICATION_ERROR_TEXT['evidence_too_large']}`);
      else if (next.length >= MAX_EVIDENCE_FILES) errors.push(`${f.name}: ${JUSTIFICATION_ERROR_TEXT['too_many_files']}`);
      else next.push({ original_filename: f.name, mime_type: mime, size_bytes: f.size, file: f });
    }
    this.files.set(next);
    this.fileErrors.set(errors);
  }
  protected remove(i: number): void {
    this.files.set(this.files().filter((_, k) => k !== i));
  }

  protected submit(): void {
    const t = this.target();
    this.submitted.set(true);
    this.tick.update((n) => n + 1);
    if (!t || this.busy() || this.form.invalid || (this.evidenceRequired && this.files().length === 0)) return;
    this.busy.set(true);
    this.repo.create({ attendance_record_id: t.recordId, reason: composeReason(this.form.controls.category.value, this.form.controls.description.value), evidence: this.files() }).subscribe({
      next: (j) => {
        this.busy.set(false);
        this.open.set(false);
        this.toast.success('Solicitud enviada', 'Tu tutor la revisará. La falta sigue registrada hasta que se apruebe.');
        this.created.emit(j);
      },
      error: (e: unknown) => {
        this.busy.set(false);
        const code = e instanceof ApiError ? e.code : '';
        this.toast.error('No se pudo enviar', JUSTIFICATION_ERROR_TEXT[code] ?? 'Inténtalo de nuevo.');
        if (['justification_exists', 'absence_not_eligible', 'forbidden', 'term_closed', 'subject_enrollment_inactive', 'attendance_record_not_found'].includes(code)) {
          this.open.set(false);
          this.stale.emit();
        }
      },
    });
  }
}
