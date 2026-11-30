import { ChangeDetectionStrategy, Component, effect, inject, model, output, signal, untracked } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { LucideQrCode } from '../../../shared/icons/lucide-icons';
import { ApiError } from '../../../core/data/api-error';
import { STUDENT_ATTENDANCE_REPOSITORY } from '../../../core/data/student-attendance.repository';
import { DialogComponent } from '../../../shared/components/dialog/dialog.component';
import { FieldComponent } from '../../../shared/components/form/field.component';
import { ToastService } from '../../../shared/components/toast/toast.service';
import { CHECK_IN_ERROR_TEXT } from '../../../shared/models/attendance.model';
import { ATTENDANCE_VIEW } from '../student-format';

/**
 * Registrar asistencia con el código QR del profesor. Figma NO tiene esta pantalla: es una interfaz mínima de DEMOSTRACIÓN con los
 * componentes comunes. En la app real el alumno escanea el QR con la cámara (`{"s": sesión, "t": token}`); aquí se pega su
 * contenido, SIN dependencia de escaneo por cámara. El alumno nunca elige su estado: el servidor decide PRESENT o LATE por su
 * reloj. El backend valida además la red institucional y la autenticidad del token; ESO NO se simula (pendiente de integración).
 */
@Component({
  selector: 'edu-check-in-dialog',
  imports: [DialogComponent, FieldComponent, ReactiveFormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <edu-dialog [open]="open()" (openChange)="onOpenChange($event)" title="Registrar asistencia" subtitle="Escanea el código QR que muestra tu profesor." [icon]="icon" [dismissable]="!busy()">
      <form id="check-in-form" (submit)="$event.preventDefault(); submit()" novalidate class="flex flex-col gap-3">
        <p class="m-0 rounded-panel border border-dashed border-warning-fg/50 bg-warning-bg px-3 py-2 text-[12px] leading-5 text-warning-fg" role="note"><strong>Solo demostración.</strong> Aquí se pega el contenido del QR en lugar de escanearlo. No se valida la red institucional ni la autenticidad real del token: eso lo hará el backend.</p>
        <edu-field for="ci-payload" label="Contenido del código QR" [required]="true" [error]="error()">
          <textarea id="ci-payload" rows="3" class="w-full resize-none rounded-button border bg-surface px-3 py-2 font-mono text-[12px] text-ink placeholder:text-muted" [class]="error() ? 'border-danger-fg' : 'border-border'" placeholder='{"s":"…","t":"…"}' [formControl]="payload" [attr.aria-invalid]="error() ? 'true' : null" [attr.aria-describedby]="error() ? 'ci-payload-error' : null" data-autofocus></textarea>
        </edu-field>
      </form>
      <div slot="footer" class="flex flex-col-reverse gap-2 lg:flex-row lg:gap-3">
        <button type="button" class="inline-flex h-11 w-full items-center justify-center rounded-button border border-border bg-surface px-4 text-[16px] font-semibold text-ink hover:bg-canvas disabled:opacity-50" [disabled]="busy()" (click)="open.set(false)">Cancelar</button>
        <button type="submit" form="check-in-form" class="inline-flex h-11 w-full items-center justify-center rounded-button bg-primary px-4 text-[16px] font-semibold text-white hover:opacity-90 disabled:opacity-50" [disabled]="busy()" [attr.aria-busy]="busy()">{{ busy() ? 'Registrando…' : 'Registrar asistencia' }}</button>
      </div>
    </edu-dialog>
  `,
})
export class CheckInDialogComponent {
  readonly open = model<boolean>(false);
  readonly registered = output<void>();

  private readonly repo = inject(STUDENT_ATTENDANCE_REPOSITORY);
  private readonly toast = inject(ToastService);
  protected readonly icon = LucideQrCode;
  protected readonly payload = new FormControl('', { nonNullable: true });
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  constructor() {
    effect(() => {
      if (this.open()) untracked(() => { this.payload.reset(''); this.error.set(null); });
    });
  }

  protected onOpenChange(v: boolean): void {
    if (!v && this.busy()) return;
    this.open.set(v);
  }

  /** `{"s": sessionId, "t": token}` (formato que recomienda `FRONTEND_INTEGRATION.md`). */
  private parse(): { s: string; t: string } | null {
    try {
      const v = JSON.parse(this.payload.value) as { s?: unknown; t?: unknown };
      return typeof v.s === 'string' && typeof v.t === 'string' && v.s && v.t ? { s: v.s, t: v.t } : null;
    } catch {
      return null;
    }
  }

  protected submit(): void {
    if (this.busy()) return;
    if (!this.payload.value.trim()) { this.error.set(CHECK_IN_ERROR_TEXT['qr_token_required']); return; }
    const qr = this.parse();
    if (!qr) { this.error.set(CHECK_IN_ERROR_TEXT['invalid_qr_payload']); return; }
    this.error.set(null);
    this.busy.set(true);
    this.repo.checkIn(qr.s, qr.t).subscribe({
      next: (r) => {
        this.busy.set(false);
        this.open.set(false);
        this.toast.success('Asistencia registrada', `Quedaste como ${ATTENDANCE_VIEW[r.status].label.toLowerCase()}.`);
        this.registered.emit();
      },
      error: (e: unknown) => {
        this.busy.set(false);
        this.error.set(e instanceof ApiError ? (CHECK_IN_ERROR_TEXT[e.code] ?? 'No se pudo registrar tu asistencia.') : 'No se pudo registrar tu asistencia.');
      },
    });
  }
}
