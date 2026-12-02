import { ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthError } from '../../../core/auth/auth.api';
import { PASSWORD_MAX_BYTES, PASSWORD_MIN_LENGTH, newPasswordValidator } from '../../../core/auth/auth.validators';
import { SECURITY_API } from '../../../core/security/security.api';
import { AuthLayoutComponent } from '../../../layouts/auth/auth-layout.component';
import { ButtonComponent } from '../../../shared/components/button/button.component';
import { InputFieldComponent } from '../../../shared/components/form/input-field.component';
import { IconComponent } from '../../../shared/components/icon/icon.component';
import { ToastService } from '../../../shared/components/toast/toast.service';
import {
  LucideCircleAlert,
  LucideIdCard,
  LucideInfo,
  LucideKeyRound,
  LucideLoaderCircle,
  LucideLockKeyhole,
} from '../../../shared/icons/lucide-icons';
import { RecoveryMethod, SecurityQuestion } from '../../../shared/models/security.model';
import { recoveryErrorMessage } from '../auth-messages';

type Step = 'identify' | 'code' | 'reset';

const METHOD_LABEL: Readonly<Record<RecoveryMethod, string>> = {
  EMAIL: 'Correo institucional',
  SMS: 'Mensaje de texto (SMS) al teléfono registrado',
  CALL: 'Llamada al teléfono registrado',
};

/**
 * Recuperación de contraseña sin ayuda de un administrador: identificar la cuenta → código recibido por el canal elegido →
 * nueva contraseña (con la respuesta secreta si la cuenta la configuró). El backend responde igual exista o no la cuenta, así
 * que esta pantalla jamás afirma que la cuenta existe: solo dice que «si los datos son correctos» se envió un código.
 * Solo se ofrecen los canales que el despliegue puede entregar (`GET /api/auth/recovery/methods`).
 */
@Component({
  selector: 'edu-recovery-page',
  imports: [ReactiveFormsModule, RouterLink, AuthLayoutComponent, ButtonComponent, InputFieldComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <edu-auth-layout>
      <section class="flex flex-col gap-6 rounded-card border border-border bg-surface px-6 py-8 shadow-card sm:px-8">
        <header class="flex flex-col gap-1">
          <h1 class="m-0 text-[24px] font-bold leading-[normal] text-ink lg:text-[28px]">Recuperar contraseña</h1>
          <p class="m-0 text-[13px] leading-5 text-muted" data-testid="recovery-step-help">
            @switch (step()) {
              @case ('identify') { Indica tu cuenta y dónde quieres recibir un código de verificación. }
              @case ('code') { Escribe el código de 8 dígitos que enviamos si los datos son correctos. Vence en 10 minutos. }
              @case ('reset') { Elige tu nueva contraseña. Al guardarla se cerrarán todas tus sesiones abiertas. }
            }
          </p>
        </header>

        @if (info(); as message) {
          <p class="m-0 flex items-start gap-2 rounded-panel bg-info-bg px-4 py-3 text-[13px] leading-5 text-info-fg" role="status">
            <edu-icon [name]="infoIcon" [size]="18" class="mt-px" />
            {{ message }}
          </p>
        }
        @if (serverError(); as message) {
          <p class="m-0 flex items-start gap-2 rounded-panel bg-danger-bg px-4 py-3 text-[13px] leading-5 text-danger-fg" role="alert">
            <edu-icon [name]="alertIcon" [size]="18" class="mt-px" />
            {{ message }}
          </p>
        }

        @switch (step()) {
          @case ('identify') {
            @if (methodsLoaded() && methods().length === 0) {
              <p class="m-0 rounded-panel bg-warning-bg px-4 py-3 text-[13px] leading-5 text-warning-fg" role="status">
                La recuperación automática no está disponible en este momento. Solicita a un administrador que restablezca tu contraseña.
              </p>
            } @else {
              <form class="flex flex-col gap-4" [formGroup]="identifyForm" (ngSubmit)="request()" novalidate>
                <edu-input-field
                  inputId="identifier"
                  label="Número institucional o correo"
                  [control]="identifyForm.controls.identifier"
                  [icon]="idIcon"
                  autocomplete="username"
                  [error]="identifierError()"
                />
                <fieldset class="m-0 flex flex-col gap-2 border-0 p-0">
                  <legend class="mb-1 p-0 text-[13px] font-semibold leading-5 text-ink">¿Cómo quieres recibir el código?</legend>
                  @for (m of methods(); track m) {
                    <label class="flex cursor-pointer items-center gap-3 rounded-button border border-border px-3 py-3 text-[14px] text-ink has-[:checked]:border-primary-strong has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-primary">
                      <input type="radio" name="method" [value]="m" [checked]="method() === m" (change)="method.set(m)" class="size-4 accent-[#029a7b]" />
                      {{ label(m) }}
                    </label>
                  }
                </fieldset>
                <button eduButton type="submit" [disabled]="submitting() || !methodsLoaded()" [attr.aria-busy]="submitting()">
                  @if (submitting()) {
                    <edu-icon [name]="spinnerIcon" [size]="20" class="animate-spin" />
                    Enviando…
                  } @else {
                    Enviar código
                  }
                </button>
              </form>
            }
          }
          @case ('code') {
            <form class="flex flex-col gap-4" [formGroup]="codeForm" (ngSubmit)="verify()" novalidate>
              <edu-input-field
                inputId="recovery_code"
                label="Código de verificación"
                [control]="codeForm.controls.code"
                [icon]="keyIcon"
                autocomplete="one-time-code"
                inputmode="numeric"
                placeholder="8 dígitos"
                [error]="codeError()"
              />
              <button eduButton type="submit" [disabled]="submitting()" [attr.aria-busy]="submitting()">
                @if (submitting()) {
                  <edu-icon [name]="spinnerIcon" [size]="20" class="animate-spin" />
                  Verificando…
                } @else {
                  Verificar código
                }
              </button>
              <button eduButton variant="secondary" type="button" [disabled]="submitting()" (click)="restart()">Pedir otro código</button>
            </form>
          }
          @case ('reset') {
            <form class="flex flex-col gap-4" [formGroup]="resetForm" (ngSubmit)="reset()" novalidate>
              @if (question(); as q) {
                <edu-input-field
                  inputId="secret_answer"
                  [label]="q.text"
                  [control]="resetForm.controls.secret_answer"
                  [icon]="keyIcon"
                  autocomplete="off"
                  hint="Es la pregunta secreta que configuraste en tu cuenta."
                  [error]="answerError()"
                />
              }
              <edu-input-field
                inputId="recovery_new_password"
                label="Nueva contraseña"
                type="password"
                [control]="resetForm.controls.new_password"
                [icon]="lockIcon"
                autocomplete="new-password"
                [hint]="'Mínimo ' + minLength + ' caracteres.'"
                [error]="newError()"
              />
              <edu-input-field
                inputId="recovery_confirm_password"
                label="Confirmar nueva contraseña"
                type="password"
                [control]="resetForm.controls.confirm_password"
                [icon]="lockIcon"
                autocomplete="new-password"
                [error]="confirmError()"
              />
              <button eduButton type="submit" [disabled]="submitting()" [attr.aria-busy]="submitting()">
                @if (submitting()) {
                  <edu-icon [name]="spinnerIcon" [size]="20" class="animate-spin" />
                  Guardando…
                } @else {
                  Guardar contraseña
                }
              </button>
            </form>
          }
        }

        <p class="m-0 text-[13px] leading-5">
          <a routerLink="/login" class="font-semibold text-primary-strong underline">Volver a iniciar sesión</a>
        </p>
      </section>
    </edu-auth-layout>
  `,
})
export class RecoveryPage {
  private readonly api = inject(SECURITY_API);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly step = signal<Step>('identify');
  protected readonly methods = signal<readonly RecoveryMethod[]>([]);
  protected readonly methodsLoaded = signal(false);
  protected readonly method = signal<RecoveryMethod>('EMAIL');
  protected readonly submitting = signal(false);
  protected readonly serverError = signal<string | null>(null);
  protected readonly info = signal<string | null>(null);
  protected readonly question = signal<SecurityQuestion | null>(null);
  protected readonly minLength = PASSWORD_MIN_LENGTH;

  /** Credenciales de un solo uso del flujo: solo en memoria, nunca en la URL ni en almacenamiento. */
  private recoveryId = '';
  private resetToken = '';

  protected readonly idIcon = LucideIdCard;
  protected readonly keyIcon = LucideKeyRound;
  protected readonly lockIcon = LucideLockKeyhole;
  protected readonly infoIcon = LucideInfo;
  protected readonly alertIcon = LucideCircleAlert;
  protected readonly spinnerIcon = LucideLoaderCircle;

  protected readonly identifyForm = new FormGroup({
    identifier: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(120)] }),
  });
  protected readonly codeForm = new FormGroup({
    code: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(/^\s*\d{8}\s*$/)] }),
  });
  protected readonly resetForm = new FormGroup({
    secret_answer: new FormControl('', { nonNullable: true }),
    new_password: new FormControl('', { nonNullable: true, validators: [Validators.required, newPasswordValidator()] }),
    confirm_password: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
  });

  constructor() {
    this.api.recoveryMethods().subscribe({
      next: (list) => {
        this.methods.set(list);
        if (list.length && !list.includes(this.method())) this.method.set(list[0]);
        this.methodsLoaded.set(true);
      },
      error: () => {
        this.methodsLoaded.set(true);
        this.serverError.set('No se pudieron consultar los métodos de recuperación. Inténtalo de nuevo más tarde.');
      },
    });
  }

  protected label(method: RecoveryMethod): string {
    return METHOD_LABEL[method];
  }

  protected identifierError(): string | null {
    const c = this.identifyForm.controls.identifier;
    return c.touched && c.invalid ? 'Escribe tu número institucional o tu correo.' : null;
  }

  protected codeError(): string | null {
    const c = this.codeForm.controls.code;
    return c.touched && c.invalid ? 'El código tiene 8 dígitos.' : null;
  }

  protected answerError(): string | null {
    const c = this.resetForm.controls.secret_answer;
    return c.touched && !c.value.trim() ? 'Escribe la respuesta.' : null;
  }

  protected newError(): string | null {
    const c = this.resetForm.controls.new_password;
    if (!c.touched) return null;
    if (c.hasError('required')) return 'Ingresa la nueva contraseña.';
    if (c.hasError('tooShort')) return `La contraseña debe tener al menos ${PASSWORD_MIN_LENGTH} caracteres.`;
    if (c.hasError('tooLong')) return `La contraseña no puede superar ${PASSWORD_MAX_BYTES} bytes.`;
    return null;
  }

  protected confirmError(): string | null {
    const c = this.resetForm.controls.confirm_password;
    if (!c.touched) return null;
    if (c.hasError('required')) return 'Confirma la nueva contraseña.';
    if (c.value !== this.resetForm.controls.new_password.value) return 'Las contraseñas no coinciden.';
    return null;
  }

  protected request(): void {
    if (this.submitting()) return;
    this.identifyForm.markAllAsTouched();
    if (this.identifyForm.invalid) return;
    this.begin();
    this.api.requestRecovery(this.identifyForm.controls.identifier.value.trim(), this.method()).subscribe({
      next: (ticket) => {
        this.recoveryId = ticket.recovery_id;
        this.codeForm.reset({ code: '' });
        this.info.set('Si los datos son correctos, enviamos un código por el medio elegido. Puede tardar un minuto.');
        this.go('code', '#recovery_code');
      },
      error: (e: unknown) => this.fail(e),
    });
  }

  protected verify(): void {
    if (this.submitting()) return;
    this.codeForm.markAllAsTouched();
    if (this.codeForm.invalid) return;
    this.begin();
    this.api.verifyRecovery(this.recoveryId, this.codeForm.controls.code.value.trim()).subscribe({
      next: (verified) => {
        this.resetToken = verified.reset_token;
        this.question.set(verified.secret_question);
        this.resetForm.reset({ secret_answer: '', new_password: '', confirm_password: '' });
        this.info.set(null);
        this.go('reset', verified.secret_question ? '#secret_answer' : '#recovery_new_password');
      },
      error: (e: unknown) => this.fail(e),
    });
  }

  protected reset(): void {
    if (this.submitting()) return;
    this.resetForm.markAllAsTouched();
    const { secret_answer, new_password, confirm_password } = this.resetForm.getRawValue();
    const needsAnswer = this.question() !== null && !secret_answer.trim();
    if (this.resetForm.invalid || new_password !== confirm_password || needsAnswer) return;
    this.begin();
    this.api.resetPassword(this.resetToken, new_password, secret_answer.trim() || undefined).subscribe({
      next: () => {
        this.resetToken = '';
        this.recoveryId = '';
        this.toast.success('Contraseña actualizada', 'Inicia sesión con tu nueva contraseña. Tus otras sesiones se cerraron.');
        void this.router.navigate(['/login']).then(() => this.submitting.set(false));
      },
      error: (e: unknown) => this.fail(e),
    });
  }

  protected restart(): void {
    this.recoveryId = '';
    this.serverError.set(null);
    this.info.set(null);
    this.go('identify', '#identifier');
  }

  private begin(): void {
    this.submitting.set(true);
    this.serverError.set(null);
  }

  private fail(error: unknown): void {
    this.submitting.set(false);
    // Un 401 con respuesta secreta inválida deja reintentar; un token ya consumido o vencido obliga a empezar de nuevo.
    if (error instanceof AuthError && error.status === 401 && error.code === 'invalid_recovery_code' && this.step() === 'reset') {
      this.restart();
    }
    this.serverError.set(recoveryErrorMessage(error));
  }

  private go(step: Step, focus: string): void {
    this.step.set(step);
    this.submitting.set(false);
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>(focus)?.focus(), { injector: this.injector });
  }
}
