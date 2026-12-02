import { ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, inject, input, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { LucideCircleAlert, LucideIdCard, LucideInfo, LucideKeyRound, LucideLoaderCircle, LucideShieldCheck } from '../../../shared/icons/lucide-icons';
import { DEMO_ACCOUNT_HINTS, DemoAccountHint } from '../../../core/auth/auth.api';
import { AuthService } from '../../../core/auth/auth.service';
import { institutionalNumberValidator } from '../../../core/auth/auth.validators';
import { postLoginUrl } from '../../../core/auth/role-routing';
import { AuthLayoutComponent } from '../../../layouts/auth/auth-layout.component';
import { ButtonComponent } from '../../../shared/components/button/button.component';
import { InputFieldComponent } from '../../../shared/components/form/input-field.component';
import { IconComponent } from '../../../shared/components/icon/icon.component';
import { MfaRequired } from '../../../shared/models/security.model';
import { loginErrorMessage, mfaVerifyErrorMessage } from '../auth-messages';

/**
 * Inicio de sesión. SIN diseño en Figma: construido en la Fase 2 con el sistema visual existente.
 * El identificador es el número institucional de 8 dígitos (`LoginRequest.institutional_number`).
 * El rol NO se elige aquí: lo determina la respuesta del servicio de autenticación.
 */
@Component({
  selector: 'edu-login-page',
  imports: [ReactiveFormsModule, RouterLink, AuthLayoutComponent, ButtonComponent, InputFieldComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <edu-auth-layout>
      <section class="flex flex-col gap-6 rounded-card border border-border bg-surface px-6 py-8 shadow-card sm:px-8">
        <header class="flex flex-col gap-1">
          @if (challenge()) {
            <h1 class="m-0 text-[24px] font-bold leading-[normal] text-ink lg:text-[28px]">Verificación en dos pasos</h1>
            <p class="m-0 text-[13px] leading-5 text-muted">
              @if (useBackup()) {
                Escribe uno de tus códigos de respaldo. Cada uno sirve una sola vez.
              } @else {
                Escribe el código de 6 dígitos que muestra tu aplicación de autenticación.
              }
            </p>
          } @else {
            <h1 class="m-0 text-[24px] font-bold leading-[normal] text-ink lg:text-[28px]">Iniciar sesión</h1>
            <p class="m-0 text-[13px] leading-5 text-muted">Accede con tu número institucional y tu contraseña.</p>
          }
        </header>

        @if (reason() === 'expirada') {
          <p class="m-0 flex items-start gap-2 rounded-panel bg-info-bg px-4 py-3 text-[13px] leading-5 text-info-fg" role="status">
            <edu-icon [name]="infoIcon" [size]="18" class="mt-px" />
            Tu sesión expiró. Inicia sesión de nuevo para continuar.
          </p>
        }
        @if (reason() === 'logout-sin-confirmar') {
          <p class="m-0 flex items-start gap-2 rounded-panel bg-info-bg px-4 py-3 text-[13px] leading-5 text-info-fg" role="status">
            <edu-icon [name]="infoIcon" [size]="18" class="mt-px" />
            Cerraste sesión en este equipo, pero no pudimos confirmar el cierre en el servidor (sin conexión). Si usas un equipo compartido, vuelve a cerrar sesión cuando haya conexión.
          </p>
        }
        @if (reason() === 'cerrada-en-otra-pestana') {
          <p class="m-0 flex items-start gap-2 rounded-panel bg-info-bg px-4 py-3 text-[13px] leading-5 text-info-fg" role="status">
            <edu-icon [name]="infoIcon" [size]="18" class="mt-px" />
            Cerraste sesión en otra pestaña.
          </p>
        }
        @if (restoreUnavailable()) {
          <p class="m-0 flex items-start gap-2 rounded-panel bg-info-bg px-4 py-3 text-[13px] leading-5 text-info-fg" role="status">
            <edu-icon [name]="infoIcon" [size]="18" class="mt-px" />
            No se pudo comprobar si tienes una sesión abierta (sin conexión con el servidor). Inicia sesión cuando haya conexión.
          </p>
        }
        @if (serverError(); as message) {
          <p class="m-0 flex items-start gap-2 rounded-panel bg-danger-bg px-4 py-3 text-[13px] leading-5 text-danger-fg" role="alert">
            <edu-icon [name]="alertIcon" [size]="18" class="mt-px" />
            {{ message }}
          </p>
        }

        @if (challenge()) {
          <form class="flex flex-col gap-4" [formGroup]="mfaForm" (ngSubmit)="submitMfa()" novalidate>
            <edu-input-field
              inputId="mfa_code"
              [label]="useBackup() ? 'Código de respaldo' : 'Código de verificación'"
              [control]="mfaForm.controls.code"
              [icon]="shieldIcon"
              autocomplete="one-time-code"
              [inputmode]="useBackup() ? 'text' : 'numeric'"
              [placeholder]="useBackup() ? 'xxxx-xxxx-xxxx-xxxx' : '6 dígitos'"
              [error]="codeError()"
            />
            <button eduButton type="submit" [disabled]="submitting()" [attr.aria-busy]="submitting()">
              @if (submitting()) {
                <edu-icon [name]="spinnerIcon" [size]="20" class="animate-spin" />
                Verificando…
              } @else {
                Verificar
              }
            </button>
            <button type="button" class="self-start bg-transparent p-0 text-[13px] font-semibold text-primary-strong underline" [disabled]="submitting()" (click)="toggleBackup()">
              {{ useBackup() ? 'Usar el código de mi aplicación' : 'Usar un código de respaldo' }}
            </button>
            <button eduButton variant="secondary" type="button" [disabled]="submitting()" (click)="cancelMfa()">Volver</button>
          </form>
        } @else {
        <form class="flex flex-col gap-4" [formGroup]="form" (ngSubmit)="submit()" novalidate #formEl>
          <edu-input-field
            inputId="institutional_number"
            label="Número institucional"
            [control]="form.controls.institutional_number"
            [icon]="idIcon"
            autocomplete="username"
            inputmode="numeric"
            placeholder="8 dígitos"
            [error]="numberError()"
          />
          <edu-input-field
            inputId="password"
            label="Contraseña"
            type="password"
            [control]="form.controls.password"
            [icon]="keyIcon"
            autocomplete="current-password"
            [error]="passwordError()"
          />
          <button eduButton type="submit" [disabled]="submitting()" [attr.aria-busy]="submitting()">
            @if (submitting()) {
              <edu-icon [name]="spinnerIcon" [size]="20" class="animate-spin" />
              Iniciando sesión…
            } @else {
              Iniciar sesión
            }
          </button>
        </form>

        <p class="m-0 text-[12px] leading-4 text-muted">
          <a routerLink="/recuperar-contrasena" class="font-semibold text-primary-strong underline">¿Olvidaste tu contraseña?</a>
          Si no puedes recuperarla, solicita a un administrador que la restablezca.
        </p>
        }
      </section>

      @if (demoAccounts.length) {
        <details class="rounded-panel border border-dashed border-border bg-surface px-4 py-3">
          <summary class="cursor-pointer text-[13px] font-semibold leading-5 text-ink">
            Cuentas de demostración
            <span class="ml-1 rounded-full bg-warning-bg px-2 py-[2px] text-[10px] font-semibold text-warning-fg">Solo demo</span>
          </summary>
          <ul class="m-0 mt-3 flex list-none flex-col gap-2 p-0">
            @for (account of demoAccounts; track account.institutionalNumber) {
              <li class="flex items-center justify-between gap-3 text-[12px] leading-4">
                <span class="flex min-w-0 flex-col">
                  <span class="font-semibold text-ink">{{ account.label }}</span>
                  <span class="text-muted">{{ account.institutionalNumber }}</span>
                  @if (account.note) {
                    <span class="text-warning-fg">{{ account.note }}</span>
                  }
                </span>
                <button
                  type="button"
                  class="shrink-0 rounded-control border border-border px-3 py-[6px] text-[12px] font-semibold text-ink hover:bg-canvas"
                  (click)="fill(account)"
                >
                  Usar
                </button>
              </li>
            }
          </ul>
          <p class="m-0 mt-3 text-[11px] leading-4 text-muted">
            Cuentas ficticias. Los datos de acceso están en docs/MOCK_DATA_ARCHITECTURE.md.
          </p>
        </details>
      }
    </edu-auth-layout>
  `,
})
export class LoginPage {
  /** Query params enlazados por `withComponentInputBinding`. */
  readonly returnUrl = input<string | undefined>();
  readonly motivo = input<string | undefined>();

  private readonly auth = inject(AuthService);
  protected readonly restoreUnavailable = this.auth.restoreUnavailable;
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  protected readonly demoAccounts: readonly DemoAccountHint[] = inject(DEMO_ACCOUNT_HINTS);

  protected readonly form = new FormGroup({
    institutional_number: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, institutionalNumberValidator()],
    }),
    password: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
  });

  /** Desafío MFA vigente: tras la contraseña, el segundo paso lo canjea por la sesión. */
  protected readonly challenge = signal<MfaRequired | null>(null);
  protected readonly useBackup = signal(false);
  protected readonly mfaForm = new FormGroup({
    code: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
  });

  protected readonly submitting = signal(false);
  protected readonly serverError = signal<string | null>(null);

  protected readonly idIcon = LucideIdCard;
  protected readonly keyIcon = LucideKeyRound;
  protected readonly infoIcon = LucideInfo;
  protected readonly alertIcon = LucideCircleAlert;
  protected readonly shieldIcon = LucideShieldCheck;
  protected readonly spinnerIcon = LucideLoaderCircle;

  protected reason(): string | undefined {
    return this.motivo();
  }

  protected numberError(): string | null {
    const control = this.form.controls.institutional_number;
    if (!control.touched) return null;
    if (control.hasError('required')) return 'Ingresa tu número institucional.';
    if (control.hasError('institutionalNumber')) return 'El número institucional tiene 8 dígitos.';
    return null;
  }

  protected passwordError(): string | null {
    const control = this.form.controls.password;
    return control.touched && control.hasError('required') ? 'Ingresa tu contraseña.' : null;
  }

  protected fill(account: DemoAccountHint): void {
    this.form.setValue({ institutional_number: account.institutionalNumber, password: account.password });
    this.serverError.set(null);
  }

  protected submit(): void {
    if (this.submitting()) return; // evita envíos duplicados (Enter repetido, doble clic)
    this.form.markAllAsTouched();
    if (this.form.invalid) {
      // Tras el siguiente render, cuando `aria-invalid` ya está aplicado.
      afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>('input[aria-invalid="true"]')?.focus(), { injector: this.injector });
      return;
    }
    this.submitting.set(true);
    this.serverError.set(null);
    const { institutional_number, password } = this.form.getRawValue();
    this.auth.login({ institutional_number: institutional_number.trim(), password }).subscribe({
      next: (result) => {
        if ('mfa_required' in result) {
          // Aún no hay sesión: la contraseña ya no se conserva y se pide el segundo factor.
          this.form.controls.password.reset('');
          this.mfaForm.reset({ code: '' });
          this.useBackup.set(false);
          this.challenge.set(result);
          this.submitting.set(false);
          afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>('#mfa_code')?.focus(), { injector: this.injector });
          return;
        }
        void this.router.navigateByUrl(postLoginUrl(result, this.returnUrl(), this.router)).then(() => this.submitting.set(false));
      },
      error: (error: unknown) => {
        this.submitting.set(false);
        this.serverError.set(loginErrorMessage(error));
        this.form.controls.password.reset('');
        afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>('#password')?.focus(), { injector: this.injector });
      },
    });
  }
  protected codeError(): string | null {
    const control = this.mfaForm.controls.code;
    return control.touched && control.hasError('required') ? 'Escribe el código.' : null;
  }

  protected toggleBackup(): void {
    this.useBackup.update((v) => !v);
    this.mfaForm.reset({ code: '' });
    this.serverError.set(null);
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>('#mfa_code')?.focus(), { injector: this.injector });
  }

  protected cancelMfa(): void {
    this.challenge.set(null);
    this.serverError.set(null);
    this.mfaForm.reset({ code: '' });
  }

  protected submitMfa(): void {
    if (this.submitting()) return;
    this.mfaForm.markAllAsTouched();
    const challenge = this.challenge();
    if (this.mfaForm.invalid || !challenge) return;
    this.submitting.set(true);
    this.serverError.set(null);
    const code = this.mfaForm.controls.code.value.replace(/\s+/g, '');
    this.auth.verifyMfa({ challenge_token: challenge.challenge_token, code }).subscribe({
      next: (user) => {
        this.challenge.set(null);
        void this.router.navigateByUrl(postLoginUrl(user, this.returnUrl(), this.router)).then(() => this.submitting.set(false));
      },
      error: (error: unknown) => {
        this.submitting.set(false);
        this.serverError.set(mfaVerifyErrorMessage(error));
        const code = (error as { code?: string }).code;
        if (code === 'mfa_challenge_invalid') {
          // El desafío caducó o se agotó: hay que volver a escribir la contraseña.
          this.challenge.set(null);
          return;
        }
        this.mfaForm.reset({ code: '' });
        afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>('#mfa_code')?.focus(), { injector: this.injector });
      },
    });
  }
}
