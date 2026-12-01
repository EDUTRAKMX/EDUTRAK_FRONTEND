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
import { APP_ENV } from '../../../core/config/app-config';
import { QrScannerComponent, ScannerFailure } from '../../../shared/components/qr-scanner/qr-scanner.component';

/**
 * Registrar asistencia con el código QR del profesor (`{"s": sesión, "t": token}`). Figma NO tiene esta pantalla: es una interfaz
 * mínima con los componentes comunes.
 *  - MODO REAL: abre la cámara (`edu-qr-scanner`, carga diferida), lee el QR, valida SOLO el formato y envía el check-in al backend.
 *    Si la cámara no está disponible (permiso denegado, sin cámara, navegador sin soporte) ofrece escribir el contenido a mano.
 *    El alumno nunca elige su estado: el servidor decide PRESENT o LATE; la red institucional, la vigencia del token, la sesión
 *    y la inscripción las valida SOLO el backend (aquí no se simula nada).
 *  - MODO DEMO (mock): se pega el contenido del QR (sin cámara) para que la demostración funcione sin dispositivos.
 * La cámara se apaga al cerrar el diálogo, al cambiar de ruta y al perder la sesión (el componente se destruye).
 */
@Component({
  selector: 'edu-check-in-dialog',
  imports: [DialogComponent, FieldComponent, ReactiveFormsModule, QrScannerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <edu-dialog [open]="open()" (openChange)="onOpenChange($event)" title="Registrar asistencia" subtitle="Escanea el código QR que muestra tu profesor." [icon]="icon" [dismissable]="!busy()">
      @if (useCamera() && !manual()) {
        <div class="flex flex-col gap-3">
          @if (open()) {
            <edu-qr-scanner [active]="scanning()" (scanned)="onScanned($event)" (failed)="onCameraFailed($event)" />
          }
          @if (error(); as message) {
            <p class="m-0 rounded-panel bg-danger-bg px-3 py-2 text-[13px] leading-5 text-danger-fg" role="alert" data-testid="check-in-error">{{ message }}</p>
          }
          @if (busy()) {
            <p class="m-0 text-[13px] text-muted" role="status">Registrando…</p>
          }
          <div class="flex flex-wrap gap-2">
            @if (!scanning() && !busy() && !cameraFailed()) {
              <button type="button" class="inline-flex h-10 items-center rounded-button border border-border bg-surface px-3 text-[14px] font-semibold text-ink hover:bg-canvas" data-testid="check-in-rescan" (click)="rescan()">Escanear de nuevo</button>
            }
            <button type="button" class="inline-flex h-10 items-center rounded-button px-3 text-[14px] font-semibold text-primary-strong hover:underline" data-testid="check-in-manual" (click)="manual.set(true)">Escribir el código a mano</button>
          </div>
        </div>
      } @else {
        <form id="check-in-form" (submit)="$event.preventDefault(); submit()" novalidate class="flex flex-col gap-3">
          @if (!useCamera()) {
            <p class="m-0 rounded-panel border border-dashed border-warning-fg/50 bg-warning-bg px-3 py-2 text-[12px] leading-5 text-warning-fg" role="note"><strong>Solo demostración.</strong> Aquí se pega el contenido del QR en lugar de escanearlo. No se valida la red institucional ni la autenticidad real del token.</p>
          } @else if (cameraFailed(); as why) {
            <p class="m-0 rounded-panel bg-info-bg px-3 py-2 text-[13px] leading-5 text-info-fg" role="status" data-testid="camera-fallback">{{ cameraMessage(why) }} Escribe el contenido del código que muestra tu profesor.</p>
          }
          <edu-field for="ci-payload" label="Contenido del código QR" [required]="true" [error]="error()">
            <textarea id="ci-payload" rows="3" class="w-full resize-none rounded-button border bg-surface px-3 py-2 font-mono text-[12px] text-ink placeholder:text-muted" [class]="error() ? 'border-danger-fg' : 'border-border'" placeholder='{"s":"…","t":"…"}' [formControl]="payload" [attr.aria-invalid]="error() ? 'true' : null" [attr.aria-describedby]="error() ? 'ci-payload-error' : null" data-autofocus></textarea>
          </edu-field>
        </form>
      }
      <div slot="footer" class="flex flex-col-reverse gap-2 lg:flex-row lg:gap-3">
        <button type="button" class="inline-flex h-11 w-full items-center justify-center rounded-button border border-border bg-surface px-4 text-[16px] font-semibold text-ink hover:bg-canvas disabled:opacity-50" [disabled]="busy()" (click)="open.set(false)">Cancelar</button>
        @if (!useCamera() || manual()) {
          <button type="submit" form="check-in-form" class="inline-flex h-11 w-full items-center justify-center rounded-button bg-primary-strong px-4 text-[16px] font-semibold text-white hover:opacity-90 disabled:opacity-50" [disabled]="busy()" [attr.aria-busy]="busy()">{{ busy() ? 'Registrando…' : 'Registrar asistencia' }}</button>
        }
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
  /** Con el backend real se usa la cámara; en demo (mock) se pega el contenido. */
  protected readonly useCamera = signal(inject(APP_ENV).dataSource === 'http');
  protected readonly manual = signal(false);
  protected readonly scanning = signal(false);
  protected readonly cameraFailed = signal<ScannerFailure | null>(null);

  constructor() {
    effect(() => {
      if (this.open()) {
        untracked(() => {
          this.payload.reset('');
          this.error.set(null);
          this.manual.set(false);
          this.cameraFailed.set(null);
          this.scanning.set(this.useCamera());
        });
      } else {
        untracked(() => this.scanning.set(false)); // apaga la cámara al cerrar
      }
    });
  }

  protected cameraMessage(why: ScannerFailure): string {
    switch (why) {
      case 'denied': return 'No diste permiso para usar la cámara.';
      case 'no-camera': return 'Este dispositivo no tiene una cámara disponible.';
      case 'in-use': return 'La cámara está siendo usada por otra aplicación.';
      case 'unsupported': return 'Este navegador no permite usar la cámara aquí.';
      default: return 'No se pudo abrir la cámara.';
    }
  }

  protected onCameraFailed(why: ScannerFailure): void {
    this.scanning.set(false);
    this.cameraFailed.set(why);
    this.manual.set(true);
  }

  protected rescan(): void {
    this.error.set(null);
    this.scanning.set(true);
  }

  /** Texto leído por la cámara: se valida el formato y se envía; no se reintenta solo (el usuario decide). */
  protected onScanned(text: string): void {
    this.scanning.set(false);
    this.payload.setValue(text);
    this.submit();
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
