import { ChangeDetectionStrategy, Component, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { LucideCircleAlert, LucideUserRoundCheck } from '../../../shared/icons/lucide-icons';
import { ApiError } from '../../../core/data/api-error';
import { ATTENDANCE_REPOSITORY } from '../../../core/data/attendance.repository';
import { ButtonComponent } from '../../../shared/components/button/button.component';
import { DialogComponent } from '../../../shared/components/dialog/dialog.component';
import { FieldComponent } from '../../../shared/components/form/field.component';
import { IconComponent } from '../../../shared/components/icon/icon.component';
import { AttendanceSession } from '../../../shared/models/attendance.model';

/**
 * Iniciar asistencia. SIN frame en Figma (las tarjetas "Iniciar" y "Pasar asistencia" existen; el paso de confirmación no).
 * Backend `POST /api/attendance/sessions {teaching_assignment_id, schedule_id?, late_after_minutes?, lates_per_absence?}`:
 * una sesión ABIERTA por asignación (409 `session_already_open`); `late_after_minutes` 1–1440 (por defecto 15).
 */
@Component({
  selector: 'edu-start-session-dialog',
  imports: [ReactiveFormsModule, ButtonComponent, DialogComponent, FieldComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <edu-dialog [(open)]="open" title="Iniciar asistencia" [subtitle]="subject() + ' · Grupo ' + group()" [icon]="headerIcon" [dismissable]="!submitting()">
      <form id="start-session-form" class="flex flex-col gap-4" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <p class="m-0 text-[14px] leading-5 text-muted">Se abrirá una sesión para hoy. Al finalizarla, los alumnos sin registro quedarán con falta.</p>
        @if (serverError(); as message) {
          <p class="m-0 flex items-start gap-2 rounded-panel bg-danger-bg px-4 py-3 text-[13px] leading-5 text-danger-fg" role="alert"><edu-icon [name]="alertIcon" [size]="18" class="mt-px" />{{ message }}</p>
        }
        <edu-field for="late-after" label="Minutos para marcar retardo" [required]="true" [error]="error()" hint="Desde ese momento, un registro cuenta como retardo (por defecto 15).">
          <input id="late-after" type="number" min="1" max="1440" step="1" inputmode="numeric" class="h-11 w-full rounded-button border bg-surface px-3 text-[14px] text-ink" [class]="error() ? 'border-danger-fg' : 'border-border'" [formControl]="form.controls.late" [attr.aria-invalid]="error() ? 'true' : null" [attr.aria-describedby]="error() ? 'late-after-error' : null" />
        </edu-field>
      </form>
      <div slot="footer" class="flex flex-col-reverse gap-2 lg:flex-row lg:gap-3">
        <button eduButton variant="secondary" type="button" [disabled]="submitting()" (click)="open.set(false)">Cancelar</button>
        <button eduButton type="submit" form="start-session-form" [disabled]="submitting()" [attr.aria-busy]="submitting()">{{ submitting() ? 'Iniciando…' : 'Iniciar asistencia' }}</button>
      </div>
    </edu-dialog>
  `,
})
export class StartSessionDialogComponent {
  readonly open = model<boolean>(false);
  readonly assignmentId = input.required<string>();
  readonly scheduleId = input<string | null>(null);
  readonly subject = input<string>('');
  readonly group = input<string>('');
  readonly started = output<AttendanceSession>();

  private readonly repo = inject(ATTENDANCE_REPOSITORY);
  protected readonly headerIcon = LucideUserRoundCheck;
  protected readonly alertIcon = LucideCircleAlert;
  protected readonly form = new FormGroup({ late: new FormControl('15', { nonNullable: true, validators: [Validators.required, Validators.pattern(/^\d+$/)] }) });
  protected readonly submitting = signal(false);
  protected readonly serverError = signal<string | null>(null);
  private readonly submitted = signal(false);
  private readonly late = signal('15');

  protected readonly error = () => {
    if (!this.submitted()) return null;
    const n = Number(this.late());
    return Number.isInteger(n) && n >= 1 && n <= 1440 ? null : 'Ingresa un número entero entre 1 y 1440.';
  };

  constructor() {
    this.form.controls.late.valueChanges.subscribe((v) => this.late.set(v));
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        this.form.reset({ late: '15' });
        this.late.set('15');
        this.submitted.set(false);
        this.submitting.set(false);
        this.serverError.set(null);
      });
    });
  }

  protected submit(): void {
    if (this.submitting()) return;
    this.submitted.set(true);
    if (this.error()) return;
    this.submitting.set(true);
    this.serverError.set(null);
    const scheduleId = this.scheduleId();
    this.repo.openSession({ teaching_assignment_id: this.assignmentId(), late_after_minutes: Number(this.late()), ...(scheduleId ? { schedule_id: scheduleId } : {}) }).subscribe({
      next: (session) => {
        this.submitting.set(false);
        this.open.set(false);
        this.started.emit(session);
      },
      error: (e: unknown) => {
        this.submitting.set(false);
        const code = e instanceof ApiError ? e.code : '';
        this.serverError.set(
          code === 'session_already_open' ? 'Esta materia ya tiene una asistencia abierta.' : code === 'forbidden' ? 'Solo el docente responsable puede iniciar la asistencia.' : code === 'term_closed' ? 'El periodo de esta materia está cerrado.' : 'No fue posible iniciar la asistencia. Inténtalo de nuevo.',
        );
      },
    });
  }
}
