import { ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, inject, input, output, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { SECURITY_API } from '../../core/security/security.api';
import { BadgeComponent } from '../../shared/components/badge/badge.component';
import { ButtonComponent } from '../../shared/components/button/button.component';
import { DialogComponent } from '../../shared/components/dialog/dialog.component';
import { InputFieldComponent } from '../../shared/components/form/input-field.component';
import { IconComponent } from '../../shared/components/icon/icon.component';
import { QrCodeComponent } from '../../shared/components/qr-code/qr-code.component';
import { SectionCardComponent } from '../../shared/components/section-card/section-card.component';
import { ToastService } from '../../shared/components/toast/toast.service';
import { LucideCircleAlert, LucideCopy, LucideDownload, LucideKeyRound, LucideLoaderCircle, LucideShieldCheck } from '../../shared/icons/lucide-icons';
import { MfaEnrollment, SecuritySummary } from '../../shared/models/security.model';
import { securityErrorMessage } from '../identity/auth-messages';

type Flow = 'enroll' | 'disable' | 'regenerate' | null;
type EnrollStep = 'password' | 'scan' | 'codes';

/**
 * Verificación en dos pasos (TOTP): activar con QR, ver/regenerar códigos de respaldo y desactivar.
 * El secreto y los códigos de respaldo solo existen en memoria mientras el diálogo está abierto: no se guardan en
 * almacenamiento del navegador ni se escriben en la URL.
 */
@Component({
  selector: 'edu-mfa-section',
  imports: [ReactiveFormsModule, SectionCardComponent, BadgeComponent, ButtonComponent, DialogComponent, InputFieldComponent, IconComponent, QrCodeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <edu-section-card title="Verificación en dos pasos" subtitle="Un código de tu aplicación de autenticación además de tu contraseña.">
      @if (!summary().mfa.available) {
        <p class="m-0 text-[13px] leading-5 text-muted" data-testid="mfa-unavailable">
          La verificación en dos pasos no está disponible en este despliegue.
        </p>
      } @else if (summary().mfa.enabled) {
        <div class="flex flex-wrap items-center gap-3">
          <edu-badge tone="success">Activada</edu-badge>
          <span class="text-[13px] text-muted" data-testid="backup-remaining">
            Códigos de respaldo disponibles: {{ summary().mfa.backup_codes_remaining }}
          </span>
        </div>
        @if (summary().mfa.backup_codes_remaining <= 2) {
          <p class="m-0 text-[13px] leading-5 text-warning-fg" role="status">Te quedan pocos códigos de respaldo. Genera nuevos antes de quedarte sin ellos.</p>
        }
        <div class="flex flex-col gap-2 sm:flex-row">
          <button eduButton variant="secondary" type="button" class="sm:!w-auto" (click)="open('regenerate')">Generar códigos de respaldo nuevos</button>
          @if (!summary().mfa.required_by_policy) {
            <button eduButton variant="secondary" type="button" class="sm:!w-auto" (click)="open('disable')">Desactivar</button>
          } @else {
            <span class="text-[12px] leading-4 text-muted self-center">Tu rol exige esta verificación: no se puede desactivar.</span>
          }
        </div>
      } @else {
        <div class="flex flex-wrap items-center gap-3">
          <edu-badge tone="warning">No activada</edu-badge>
          @if (summary().mfa.required_by_policy) {
            <span class="text-[13px] font-semibold text-danger-fg">Tu rol exige activarla para continuar.</span>
          }
        </div>
        <p class="m-0 text-[13px] leading-5 text-muted">
          Necesitas una aplicación de autenticación (Google Authenticator, Microsoft Authenticator, Authy…). Al activarla se cerrarán tus otras sesiones.
        </p>
        <button eduButton type="button" class="sm:!w-auto" data-testid="mfa-enable" (click)="open('enroll')">Activar verificación en dos pasos</button>
      }
    </edu-section-card>

    <!-- Activar -->
    <edu-dialog [open]="flow() === 'enroll'" (openChange)="!$event && close()" title="Activar verificación en dos pasos" [icon]="shieldIcon" [dismissable]="!busy() && step() !== 'codes'">
      @if (error(); as message) {
        <p class="m-0 mb-3 flex items-start gap-2 rounded-panel bg-danger-bg px-4 py-3 text-[13px] leading-5 text-danger-fg" role="alert">
          <edu-icon [name]="alertIcon" [size]="18" class="mt-px" /> {{ message }}
        </p>
      }
      @switch (step()) {
        @case ('password') {
          <form id="mfa-enroll-form" class="flex flex-col gap-4" [formGroup]="form" (ngSubmit)="begin()" novalidate>
            <p class="m-0 text-[13px] leading-5 text-muted">Confirma tu contraseña para generar tu clave de autenticación.</p>
            <edu-input-field inputId="mfa_password" label="Contraseña" type="password" [control]="form.controls.password" [icon]="keyIcon" autocomplete="current-password" [error]="passwordError()" />
          </form>
        }
        @case ('scan') {
          @if (enrollment(); as e) {
            <div class="flex flex-col gap-4">
              <ol class="m-0 flex list-decimal flex-col gap-1 pl-5 text-[13px] leading-5 text-ink">
                <li>Abre tu aplicación de autenticación y elige «Agregar cuenta».</li>
                <li>Escanea este código QR o escribe la clave manualmente.</li>
                <li>Escribe el código de 6 dígitos que muestra la aplicación.</li>
              </ol>
              <edu-qr-code [value]="e.otpauth_uri" label="Código QR para tu aplicación de autenticación" class="mx-auto size-[200px] rounded-panel border border-border p-2" />
              <div class="flex flex-col gap-1">
                <span class="text-[12px] text-muted">Clave manual</span>
                <code class="select-all break-all rounded-control bg-canvas px-3 py-2 text-[14px] tracking-wider text-ink" data-testid="mfa-secret">{{ grouped(e) }}</code>
              </div>
              <form id="mfa-confirm-form" class="flex flex-col gap-4" [formGroup]="form" (ngSubmit)="confirm()" novalidate>
                <edu-input-field inputId="mfa_confirm_code" label="Código de 6 dígitos" [control]="form.controls.code" [icon]="keyIcon" autocomplete="one-time-code" inputmode="numeric" placeholder="123456" [error]="codeError()" />
              </form>
            </div>
          }
        }
        @case ('codes') {
          <div class="flex flex-col gap-4">
            <p class="m-0 flex items-start gap-2 rounded-panel bg-warning-bg px-4 py-3 text-[13px] leading-5 text-warning-fg" role="status">
              Guarda estos 10 códigos de respaldo en un lugar seguro. Cada uno sirve una vez si pierdes tu aplicación. No volverán a mostrarse.
            </p>
            <ul class="m-0 grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2" data-testid="backup-codes">
              @for (c of codes(); track c) {
                <li class="rounded-control bg-canvas px-3 py-2 text-center font-mono text-[14px] text-ink">{{ c }}</li>
              }
            </ul>
            <div class="flex flex-col gap-2 sm:flex-row">
              <button eduButton variant="secondary" type="button" class="sm:!w-auto" (click)="copy()"><edu-icon [name]="copyIcon" [size]="16" /> Copiar</button>
              <button eduButton variant="secondary" type="button" class="sm:!w-auto" (click)="download()"><edu-icon [name]="downloadIcon" [size]="16" /> Descargar</button>
            </div>
            <label class="flex items-start gap-2 text-[13px] leading-5 text-ink">
              <input type="checkbox" class="mt-1 size-4 accent-[#029a7b]" [checked]="saved()" (change)="saved.set(!saved())" data-testid="codes-saved" />
              Ya guardé mis códigos de respaldo.
            </label>
          </div>
        }
      }
      <div slot="footer" class="flex flex-col-reverse gap-2 lg:flex-row lg:justify-end lg:gap-3">
        @if (step() === 'codes') {
          <button eduButton type="button" class="lg:!w-auto" [disabled]="!saved()" data-testid="codes-done" (click)="finish()">Listo</button>
        } @else {
          <button eduButton variant="secondary" type="button" class="lg:!w-auto" [disabled]="busy()" (click)="close()">Cancelar</button>
          <button eduButton type="submit" class="lg:!w-auto" [attr.form]="step() === 'password' ? 'mfa-enroll-form' : 'mfa-confirm-form'" [disabled]="busy()" [attr.aria-busy]="busy()">
            @if (busy()) { <edu-icon [name]="spinnerIcon" [size]="18" class="animate-spin" /> }
            {{ step() === 'password' ? 'Continuar' : 'Activar' }}
          </button>
        }
      </div>
    </edu-dialog>

    <!-- Desactivar / regenerar -->
    <edu-dialog [open]="flow() === 'disable' || flow() === 'regenerate'" (openChange)="!$event && close()" [title]="flow() === 'disable' ? 'Desactivar verificación en dos pasos' : 'Generar códigos de respaldo nuevos'" [icon]="shieldIcon" [dismissable]="!busy()">
      @if (error(); as message) {
        <p class="m-0 mb-3 flex items-start gap-2 rounded-panel bg-danger-bg px-4 py-3 text-[13px] leading-5 text-danger-fg" role="alert">
          <edu-icon [name]="alertIcon" [size]="18" class="mt-px" /> {{ message }}
        </p>
      }
      @if (flow() === 'regenerate' && codes().length) {
        <div class="flex flex-col gap-4">
          <p class="m-0 rounded-panel bg-warning-bg px-4 py-3 text-[13px] leading-5 text-warning-fg" role="status">Los códigos anteriores ya no sirven. Guarda estos; no volverán a mostrarse.</p>
          <ul class="m-0 grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2" data-testid="backup-codes">
            @for (c of codes(); track c) { <li class="rounded-control bg-canvas px-3 py-2 text-center font-mono text-[14px] text-ink">{{ c }}</li> }
          </ul>
          <div class="flex flex-col gap-2 sm:flex-row">
            <button eduButton variant="secondary" type="button" class="sm:!w-auto" (click)="copy()"><edu-icon [name]="copyIcon" [size]="16" /> Copiar</button>
            <button eduButton variant="secondary" type="button" class="sm:!w-auto" (click)="download()"><edu-icon [name]="downloadIcon" [size]="16" /> Descargar</button>
          </div>
        </div>
      } @else {
        <form id="mfa-action-form" class="flex flex-col gap-4" [formGroup]="form" (ngSubmit)="act()" novalidate>
          <p class="m-0 text-[13px] leading-5 text-muted">
            {{ flow() === 'disable' ? 'Tu cuenta quedará protegida solo por la contraseña y se cerrarán tus otras sesiones.' : 'Confirma tu identidad para generar un juego nuevo.' }}
          </p>
          <edu-input-field inputId="mfa_action_password" label="Contraseña" type="password" [control]="form.controls.password" [icon]="keyIcon" autocomplete="current-password" [error]="passwordError()" />
          <edu-input-field inputId="mfa_action_code" label="Código de la aplicación o de respaldo" [control]="form.controls.code" [icon]="keyIcon" autocomplete="one-time-code" [error]="codeError()" />
        </form>
      }
      <div slot="footer" class="flex flex-col-reverse gap-2 lg:flex-row lg:justify-end lg:gap-3">
        @if (flow() === 'regenerate' && codes().length) {
          <button eduButton type="button" class="lg:!w-auto" (click)="finish()">Listo</button>
        } @else {
          <button eduButton variant="secondary" type="button" class="lg:!w-auto" [disabled]="busy()" (click)="close()">Cancelar</button>
          <button eduButton type="submit" class="lg:!w-auto" form="mfa-action-form" [disabled]="busy()" [attr.aria-busy]="busy()">
            @if (busy()) { <edu-icon [name]="spinnerIcon" [size]="18" class="animate-spin" /> }
            {{ flow() === 'disable' ? 'Desactivar' : 'Generar' }}
          </button>
        }
      </div>
    </edu-dialog>
  `,
})
export class MfaSectionComponent {
  readonly summary = input.required<SecuritySummary>();
  /** El padre vuelve a leer el resumen y las sesiones (activar/desactivar cierran las demás sesiones). */
  readonly changed = output<void>();

  private readonly api = inject(SECURITY_API);
  private readonly toast = inject(ToastService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly flow = signal<Flow>(null);
  protected readonly step = signal<EnrollStep>('password');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly enrollment = signal<MfaEnrollment | null>(null);
  protected readonly codes = signal<readonly string[]>([]);
  protected readonly saved = signal(false);

  protected readonly shieldIcon = LucideShieldCheck;
  protected readonly keyIcon = LucideKeyRound;
  protected readonly alertIcon = LucideCircleAlert;
  protected readonly spinnerIcon = LucideLoaderCircle;
  protected readonly copyIcon = LucideCopy;
  protected readonly downloadIcon = LucideDownload;

  protected readonly form = new FormGroup({
    password: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    code: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
  });

  protected passwordError(): string | null {
    const c = this.form.controls.password;
    return c.touched && c.invalid ? 'Escribe tu contraseña.' : null;
  }

  protected codeError(): string | null {
    const c = this.form.controls.code;
    return c.touched && c.invalid ? 'Escribe el código.' : null;
  }

  protected grouped(e: MfaEnrollment): string {
    return e.secret.replace(/(.{4})/g, '$1 ').trim();
  }

  protected open(flow: Exclude<Flow, null>): void {
    this.form.reset({ password: '', code: '' });
    this.error.set(null);
    this.codes.set([]);
    this.enrollment.set(null);
    this.saved.set(false);
    this.step.set('password');
    this.flow.set(flow);
    this.focusSoon(flow === 'enroll' ? '#mfa_password' : '#mfa_action_password');
  }

  protected close(): void {
    if (this.busy()) return;
    this.flow.set(null);
    // El secreto y los códigos no sobreviven al cierre del diálogo.
    this.enrollment.set(null);
    this.codes.set([]);
    this.form.reset({ password: '', code: '' });
  }

  protected finish(): void {
    const hadChange = this.step() === 'codes' || this.flow() === 'regenerate';
    this.flow.set(null);
    this.codes.set([]);
    this.enrollment.set(null);
    if (hadChange) this.changed.emit();
  }

  protected begin(): void {
    const password = this.form.controls.password;
    password.markAsTouched();
    if (password.invalid || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    this.api.beginMfaEnrollment(password.value).subscribe({
      next: (e) => {
        this.enrollment.set(e);
        this.form.reset({ password: '', code: '' });
        this.step.set('scan');
        this.busy.set(false);
        this.focusSoon('#mfa_confirm_code');
      },
      error: (err: unknown) => this.fail(err),
    });
  }

  protected confirm(): void {
    const code = this.form.controls.code;
    code.markAsTouched();
    if (code.invalid || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    this.api.confirmMfa(code.value.replace(/\s+/g, '')).subscribe({
      next: (r) => {
        this.codes.set(r.backup_codes);
        this.enrollment.set(null);
        this.step.set('codes');
        this.busy.set(false);
        this.toast.success('Verificación en dos pasos activada', 'Tus otras sesiones se cerraron.');
      },
      error: (err: unknown) => this.fail(err),
    });
  }

  protected act(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.busy()) return;
    const { password, code } = this.form.getRawValue();
    const flow = this.flow();
    this.busy.set(true);
    this.error.set(null);
    if (flow === 'disable') {
      this.api.disableMfa(password, code.trim()).subscribe({
        next: () => {
          this.busy.set(false);
          this.flow.set(null);
          this.toast.success('Verificación en dos pasos desactivada', 'Tus otras sesiones se cerraron.');
          this.changed.emit();
        },
        error: (err: unknown) => this.fail(err),
      });
    } else {
      this.api.regenerateBackupCodes(password, code.trim()).subscribe({
        next: (r) => {
          this.codes.set(r.backup_codes);
          this.busy.set(false);
        },
        error: (err: unknown) => this.fail(err),
      });
    }
  }

  protected async copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.codes().join('\n'));
      this.toast.success('Códigos copiados');
    } catch {
      this.toast.error('No se pudo copiar', 'Selecciónalos y cópialos manualmente.');
    }
  }

  protected download(): void {
    const text = `EDUTRAK — códigos de respaldo\nCada código sirve una sola vez.\n\n${this.codes().join('\n')}\n`;
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'edutrak-codigos-de-respaldo.txt';
    a.click();
    URL.revokeObjectURL(url);
  }

  private fail(err: unknown): void {
    this.busy.set(false);
    this.error.set(securityErrorMessage(err));
  }

  private focusSoon(selector: string): void {
    afterNextRender(() => this.host.nativeElement.parentElement?.querySelector<HTMLElement>(selector)?.focus() ?? document.querySelector<HTMLElement>(selector)?.focus(), { injector: this.injector });
  }
}
