import { ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, inject, input, output, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { SECURITY_API } from '../../core/security/security.api';
import { BadgeComponent } from '../../shared/components/badge/badge.component';
import { ButtonComponent } from '../../shared/components/button/button.component';
import { DialogComponent } from '../../shared/components/dialog/dialog.component';
import { InputFieldComponent } from '../../shared/components/form/input-field.component';
import { IconComponent } from '../../shared/components/icon/icon.component';
import { SectionCardComponent } from '../../shared/components/section-card/section-card.component';
import { ToastService } from '../../shared/components/toast/toast.service';
import { LucideCircleAlert, LucideKeyRound, LucideLoaderCircle, LucidePhone } from '../../shared/icons/lucide-icons';
import { SecuritySummary } from '../../shared/models/security.model';
import { securityErrorMessage } from '../identity/auth-messages';

type Flow = 'phone' | 'phone-code' | 'phone-remove' | 'question' | 'question-remove' | null;

/**
 * Datos para recuperar la contraseña sin un administrador: teléfono verificado por SMS (habilita SMS y llamada) y pregunta
 * secreta. La pregunta es solo un COMPLEMENTO: se pide además del código enviado, nunca en su lugar. Todos los cambios piden la
 * contraseña actual. El número se muestra enmascarado (el servidor solo devuelve una pista).
 */
@Component({
  selector: 'edu-recovery-options-section',
  imports: [ReactiveFormsModule, SectionCardComponent, BadgeComponent, ButtonComponent, DialogComponent, InputFieldComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <edu-section-card title="Recuperación de contraseña" subtitle="Opciones para recuperar tu acceso sin pedir ayuda a un administrador.">
      <div class="flex flex-col gap-4">
        <div class="flex flex-col gap-2 rounded-panel border border-border px-4 py-3" data-testid="recovery-email">
          <span class="text-[14px] font-semibold text-ink">Correo institucional</span>
          <span class="text-[13px] text-muted">Es el método principal; no requiere configuración.</span>
        </div>

        <div class="flex flex-col gap-2 rounded-panel border border-border px-4 py-3" data-testid="recovery-phone">
          <span class="flex flex-wrap items-center gap-2 text-[14px] font-semibold text-ink">
            Teléfono para SMS y llamada
            @if (summary().phone.configured) { <edu-badge tone="success">Verificado</edu-badge> }
            @else if (summary().phone.pending) { <edu-badge tone="warning">Pendiente de verificar</edu-badge> }
            @else { <edu-badge tone="neutral">No configurado</edu-badge> }
          </span>
          @if (summary().phone.configured) {
            <span class="text-[13px] text-muted">{{ summary().phone.hint }}</span>
          } @else {
            <span class="text-[13px] text-muted">Se verifica enviándote un código por SMS.</span>
          }
          <div class="flex flex-col gap-2 sm:flex-row">
            <button eduButton variant="secondary" type="button" class="sm:!w-auto" (click)="open('phone')">{{ summary().phone.configured ? 'Cambiar teléfono' : 'Configurar teléfono' }}</button>
            @if (summary().phone.pending) {
              <button eduButton variant="secondary" type="button" class="sm:!w-auto" (click)="open('phone-code')">Escribir código recibido</button>
            }
            @if (summary().phone.configured) {
              <button eduButton variant="secondary" type="button" class="sm:!w-auto" (click)="open('phone-remove')">Quitar</button>
            }
          </div>
        </div>

        <div class="flex flex-col gap-2 rounded-panel border border-border px-4 py-3" data-testid="recovery-question">
          <span class="flex flex-wrap items-center gap-2 text-[14px] font-semibold text-ink">
            Pregunta secreta (complemento)
            @if (summary().secret_question.configured) { <edu-badge tone="success">Configurada</edu-badge> } @else { <edu-badge tone="neutral">No configurada</edu-badge> }
          </span>
          <span class="text-[13px] text-muted">No sustituye al código: se pide además de él al recuperar la contraseña.</span>
          <div class="flex flex-col gap-2 sm:flex-row">
            <button eduButton variant="secondary" type="button" class="sm:!w-auto" (click)="open('question')">{{ summary().secret_question.configured ? 'Cambiar' : 'Configurar' }}</button>
            @if (summary().secret_question.configured) {
              <button eduButton variant="secondary" type="button" class="sm:!w-auto" (click)="open('question-remove')">Quitar</button>
            }
          </div>
        </div>
      </div>
    </edu-section-card>

    <edu-dialog [open]="flow() !== null" (openChange)="!$event && close()" [title]="title()" [icon]="phoneIcon" [dismissable]="!busy()">
      @if (error(); as message) {
        <p class="m-0 mb-3 flex items-start gap-2 rounded-panel bg-danger-bg px-4 py-3 text-[13px] leading-5 text-danger-fg" role="alert">
          <edu-icon [name]="alertIcon" [size]="18" class="mt-px" /> {{ message }}
        </p>
      }
      <form id="recovery-options-form" class="flex flex-col gap-4" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        @if (flow() === 'phone') {
          <edu-input-field inputId="ro_phone" label="Teléfono (formato internacional)" [control]="form.controls.phone" [icon]="phoneIcon" autocomplete="tel" inputmode="tel" placeholder="+5215512345678" [error]="err('phone', 'Escribe el teléfono con lada internacional, por ejemplo +5215512345678.')" />
        }
        @if (flow() === 'phone-code') {
          <edu-input-field inputId="ro_code" label="Código recibido por SMS" [control]="form.controls.code" [icon]="keyIcon" autocomplete="one-time-code" inputmode="numeric" [error]="err('code', 'Escribe el código.')" />
        }
        @if (flow() === 'question') {
          <div class="flex flex-col gap-[6px]">
            <label for="ro_question" class="text-[13px] font-semibold leading-5 text-ink">Pregunta</label>
            <select id="ro_question" class="h-11 rounded-button border border-border bg-surface px-3 text-[14px] text-ink" [value]="form.controls.question.value" (change)="onQuestion($event)">
              <option value="" disabled>Elige una pregunta</option>
              @for (q of summary().available_questions; track q.code) { <option [value]="q.code">{{ q.text }}</option> }
            </select>
            @if (err('question', 'Elige una pregunta.'); as m) { <p class="m-0 text-[12px] leading-4 text-danger-fg" role="alert">{{ m }}</p> }
          </div>
          <edu-input-field inputId="ro_answer" label="Respuesta" [control]="form.controls.answer" [icon]="keyIcon" autocomplete="off" hint="Mínimo 6 caracteres. No distingue mayúsculas ni espacios extra." [error]="err('answer', 'La respuesta debe tener al menos 6 caracteres.')" />
        }
        @if (flow() !== 'phone-code') {
          <edu-input-field inputId="ro_password" label="Contraseña actual" type="password" [control]="form.controls.password" [icon]="keyIcon" autocomplete="current-password" [error]="err('password', 'Escribe tu contraseña.')" />
        }
      </form>
      <div slot="footer" class="flex flex-col-reverse gap-2 lg:flex-row lg:justify-end lg:gap-3">
        <button eduButton variant="secondary" type="button" class="lg:!w-auto" [disabled]="busy()" (click)="close()">Cancelar</button>
        <button eduButton type="submit" class="lg:!w-auto" form="recovery-options-form" [disabled]="busy()" [attr.aria-busy]="busy()">
          @if (busy()) { <edu-icon [name]="spinnerIcon" [size]="18" class="animate-spin" /> }
          {{ submitLabel() }}
        </button>
      </div>
    </edu-dialog>
  `,
})
export class RecoveryOptionsSectionComponent {
  readonly summary = input.required<SecuritySummary>();
  readonly changed = output<void>();

  private readonly api = inject(SECURITY_API);
  private readonly toast = inject(ToastService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly flow = signal<Flow>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly phoneIcon = LucidePhone;
  protected readonly keyIcon = LucideKeyRound;
  protected readonly alertIcon = LucideCircleAlert;
  protected readonly spinnerIcon = LucideLoaderCircle;

  protected readonly form = new FormGroup({
    password: new FormControl('', { nonNullable: true }),
    phone: new FormControl('', { nonNullable: true }),
    code: new FormControl('', { nonNullable: true }),
    question: new FormControl('', { nonNullable: true }),
    answer: new FormControl('', { nonNullable: true }),
  });

  protected title(): string {
    switch (this.flow()) {
      case 'phone': return 'Teléfono de recuperación';
      case 'phone-code': return 'Verificar teléfono';
      case 'phone-remove': return 'Quitar teléfono';
      case 'question': return 'Pregunta secreta';
      case 'question-remove': return 'Quitar pregunta secreta';
      default: return '';
    }
  }

  protected submitLabel(): string {
    switch (this.flow()) {
      case 'phone': return 'Enviar código';
      case 'phone-code': return 'Verificar';
      case 'phone-remove':
      case 'question-remove': return 'Quitar';
      default: return 'Guardar';
    }
  }

  /** Mensaje de un campo obligatorio ya tocado e inválido. */
  protected err(field: 'password' | 'phone' | 'code' | 'question' | 'answer', message: string): string | null {
    const c = this.form.controls[field];
    return c.touched && c.invalid ? message : null;
  }

  protected onQuestion(event: Event): void {
    this.form.controls.question.setValue((event.target as HTMLSelectElement).value);
  }

  protected open(flow: Exclude<Flow, null>): void {
    this.form.reset({ password: '', phone: '', code: '', question: '', answer: '' });
    const c = this.form.controls;
    const required = (control: FormControl<string>, on: boolean) => control.setValidators(on ? [Validators.required] : []);
    required(c.password, flow !== 'phone-code');
    c.phone.setValidators(flow === 'phone' ? [Validators.required, Validators.pattern(/^\+[1-9]\d{7,14}$/)] : []);
    required(c.code, flow === 'phone-code');
    required(c.question, flow === 'question');
    c.answer.setValidators(flow === 'question' ? [Validators.required, Validators.minLength(6)] : []);
    Object.values(c).forEach((control) => control.updateValueAndValidity());
    this.error.set(null);
    this.flow.set(flow);
    afterNextRender(() => document.querySelector<HTMLElement>('#ro_phone, #ro_code, #ro_question, #ro_password')?.focus(), { injector: this.injector });
  }

  protected close(): void {
    if (this.busy()) return;
    this.flow.set(null);
    this.form.reset({ password: '', phone: '', code: '', question: '', answer: '' });
  }

  protected submit(): void {
    this.form.markAllAsTouched();
    const flow = this.flow();
    if (this.form.invalid || this.busy() || !flow) return;
    const v = this.form.getRawValue();
    this.busy.set(true);
    this.error.set(null);
    const finish = (message: string, next?: Flow) => () => {
      this.busy.set(false);
      this.toast.success(message);
      this.changed.emit();
      if (next) this.open(next);
      else this.flow.set(null);
    };
    const fail = (e: unknown) => {
      this.busy.set(false);
      this.error.set(securityErrorMessage(e));
    };
    switch (flow) {
      case 'phone':
        this.api.startPhoneVerification(v.password, v.phone.trim()).subscribe({ next: finish('Te enviamos un código por SMS', 'phone-code'), error: fail });
        break;
      case 'phone-code':
        this.api.confirmPhone(v.code.replace(/\s+/g, '')).subscribe({ next: finish('Teléfono verificado'), error: fail });
        break;
      case 'phone-remove':
        this.api.removePhone(v.password).subscribe({ next: finish('Teléfono quitado'), error: fail });
        break;
      case 'question':
        this.api.setSecretQuestion(v.password, v.question, v.answer).subscribe({ next: finish('Pregunta secreta guardada'), error: fail });
        break;
      case 'question-remove':
        this.api.removeSecretQuestion(v.password).subscribe({ next: finish('Pregunta secreta quitada'), error: fail });
        break;
    }
  }
}
