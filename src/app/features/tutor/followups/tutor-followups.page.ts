import { APP_ENV } from '../../../core/config/app-config';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { LucideCalendarDays, LucideChartColumn, LucideClock, LucideSpotlight } from '../../../shared/icons/lucide-icons';
import { forkJoin } from 'rxjs';
import { ApiError } from '../../../core/data/api-error';
import { TUTORING_REPOSITORY } from '../../../core/data/tutoring.repository';
import { AvatarComponent } from '../../../shared/components/avatar/avatar.component';
import { BadgeComponent } from '../../../shared/components/badge/badge.component';
import { ConfirmDialogComponent } from '../../../shared/components/dialog/confirm-dialog.component';
import { FieldComponent } from '../../../shared/components/form/field.component';
import { SelectComponent, SelectOption } from '../../../shared/components/form/select-field.component';
import { IconComponent } from '../../../shared/components/icon/icon.component';
import { EmptyStateComponent } from '../../../shared/components/state/empty-state.component';
import { LoadingStateComponent } from '../../../shared/components/state/loading-state.component';
import { ToastService } from '../../../shared/components/toast/toast.service';
import { FollowUp, MAX_NOTE_LENGTH, TUTORING_ERROR_TEXT, composeNote, parseNote } from '../../../shared/models/tutoring.model';
import { addDaysIso, formatLongDate, formatShortDate, toIsoDate } from '../../../shared/utils/date-utils';
import { RosterRow, TutorDataService } from '../tutor-data.service';
import { avgText, fullName, initialsOfPerson, pctText } from '../tutor-format';

/**
 * Seguimientos tutoriales. Desktop: Figma 183:14062. Mobile: Figma 201:3161. Formulario «Nuevo seguimiento tutorial» +
 * historial. El modelo del backend es APPEND-ONLY: solo se agregan registros (no hay editar ni borrar) y el autor sale
 * del token. DISCREPANCIAS: Figma pide 4 campos; el backend guarda un solo texto `note` (≤ 4000), así que Observación,
 * Acción realizada y Acuerdo se componen en una nota con encabezados. «Próxima revisión» NO tiene contrato (el backend
 * solo guarda la fecha del seguimiento, nunca futura): se conserva en el mock como extensión demostrativa. En el móvil
 * Figma rotula el botón principal «Ver horario»; aquí es «Guardar seguimiento» en ambos tamaños.
 */
@Component({
  selector: 'edu-tutor-followups-page',
  imports: [AvatarComponent, BadgeComponent, ConfirmDialogComponent, EmptyStateComponent, FieldComponent, IconComponent, LoadingStateComponent, ReactiveFormsModule, RouterLink, SelectComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col gap-4 lg:gap-5">
      <header class="flex flex-col gap-[2px]">
        <h1 class="m-0 text-[24px] font-bold leading-[normal] text-ink lg:text-[28px]">Nuevo seguimiento tutorial</h1>
        <p class="m-0 text-[12px] leading-[normal] text-muted">Deja constancia de lo conversado con el alumno</p>
      </header>

      @if (loading() && !roster().length) {
        <edu-loading-state label="Cargando tus alumnos…" />
      } @else if (error()) {
        <edu-empty-state title="No se pudo cargar la pantalla" description="Inténtalo de nuevo.">
          <button type="button" class="rounded-button border border-border px-4 py-2 text-[13px] font-semibold text-ink hover:bg-canvas" (click)="load()">Reintentar</button>
        </edu-empty-state>
      } @else if (roster().length === 0) {
        <edu-empty-state title="Sin alumnos" description="No tienes alumnos tutorados para registrar seguimientos." />
      } @else {
        <div class="grid items-start gap-[10px] lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <form [formGroup]="form" (ngSubmit)="askSave()" novalidate class="flex min-w-0 flex-col gap-4 rounded-card border border-border bg-surface px-[21px] py-[17px] shadow-card-lg" aria-label="Nuevo seguimiento">
            @if (selected(); as s) {
              <div class="flex items-center gap-3 border-b border-dashed border-border pb-3">
                <edu-avatar [initials]="initials(s)" [size]="40" [textSize]="15" />
                <div class="flex min-w-0 flex-col gap-1"><span class="truncate text-[16px] font-bold leading-[normal] text-ink">{{ name(s) }}</span><span class="w-fit rounded-full bg-neutral-bg px-[9px] py-[2px] text-[10px] font-semibold text-muted">{{ s.student.institutional_number }}</span></div>
              </div>
            }
            <edu-field for="fu-student" label="Alumno" [required]="true" [error]="err('student')">
              <edu-select selectId="fu-student" ariaLabel="Alumno" placeholder="Selecciona un alumno" [options]="studentOptions()" [value]="form.controls.student.value" [invalid]="!!err('student')" (valueChange)="setStudent($event)" />
            </edu-field>
            <edu-field for="fu-observation" label="Observación" [required]="true" [error]="err('observation')">
              <textarea id="fu-observation" rows="3" maxlength="1200" placeholder="Qué notaste" class="w-full resize-none rounded-button border bg-surface px-3 py-2 text-[14px] text-ink placeholder:text-muted" [class]="err('observation') ? 'border-danger-fg' : 'border-border'" [formControl]="form.controls.observation" [attr.aria-invalid]="err('observation') ? 'true' : null" [attr.aria-describedby]="err('observation') ? 'fu-observation-error' : null"></textarea>
            </edu-field>
            <edu-field for="fu-action" label="Acción realizada" [required]="true" [error]="err('action')">
              <textarea id="fu-action" rows="3" maxlength="1200" placeholder="Qué hiciste" class="w-full resize-none rounded-button border bg-surface px-3 py-2 text-[14px] text-ink placeholder:text-muted" [class]="err('action') ? 'border-danger-fg' : 'border-border'" [formControl]="form.controls.action" [attr.aria-invalid]="err('action') ? 'true' : null" [attr.aria-describedby]="err('action') ? 'fu-action-error' : null"></textarea>
            </edu-field>
            <edu-field for="fu-agreement" label="Acuerdo" [required]="true" [error]="err('agreement')">
              <textarea id="fu-agreement" rows="3" maxlength="1200" placeholder="Qué se comprometió" class="w-full resize-none rounded-button border bg-surface px-3 py-2 text-[14px] text-ink placeholder:text-muted" [class]="err('agreement') ? 'border-danger-fg' : 'border-border'" [formControl]="form.controls.agreement" [attr.aria-invalid]="err('agreement') ? 'true' : null" [attr.aria-describedby]="err('agreement') ? 'fu-agreement-error' : null"></textarea>
            </edu-field>
            @if (nextSupported) {
            <edu-field for="fu-next" label="Próxima revisión" [required]="true" [error]="err('next')" hint="Fecha demostrativa: el backend aún no guarda la próxima revisión.">
              <div class="flex flex-wrap items-center gap-2">
                <span class="relative inline-flex"><edu-icon [name]="icons.calendar" [size]="16" class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink" /><input id="fu-next" type="date" class="h-10 rounded-button border bg-surface pl-9 pr-3 text-[13px] text-ink" [class]="err('next') ? 'border-danger-fg' : 'border-border'" [min]="tomorrow" [formControl]="form.controls.next" [attr.aria-invalid]="err('next') ? 'true' : null" [attr.aria-describedby]="err('next') ? 'fu-next-error' : 'fu-next-hint'" /></span>
                @for (c of chips; track c.label) { <button type="button" class="h-10 rounded-full border px-3 text-[13px] hover:bg-canvas" [class]="form.controls.next.value === chipDate(c.days) ? 'border-primary bg-success-bg font-semibold text-primary-strong' : 'border-border text-ink'" (click)="form.controls.next.setValue(chipDate(c.days))">{{ c.label }}</button> }
              </div>
            </edu-field>
            }
            <div class="flex flex-col-reverse gap-2 border-t border-dashed border-border pt-4 lg:flex-row lg:gap-3">
              <a routerLink="/tutor/alumnos" class="inline-flex h-11 w-full items-center justify-center rounded-button border border-border bg-surface px-4 text-[16px] font-semibold text-ink hover:bg-canvas">Cancelar</a>
              <button type="submit" class="inline-flex h-11 w-full items-center justify-center rounded-button bg-primary-strong px-4 text-[16px] font-semibold text-white hover:opacity-90 disabled:opacity-50" [disabled]="saving() || !canWrite()">Guardar seguimiento</button>
            </div>
            @if (!canWrite()) { <p class="m-0 text-[12px] text-warning-fg" role="status">El periodo de este grupo está cerrado: ya no admite seguimientos.</p> }
          </form>

          <aside class="flex min-w-0 flex-col gap-3 rounded-card border border-border bg-surface px-[21px] py-[17px] shadow-card" aria-label="Contexto del alumno">
            <div class="flex items-center justify-between gap-2"><h2 class="m-0 text-[18px] font-bold leading-[normal] tracking-[0.72px] text-ink">Contexto</h2>@if (selected(); as s) { <edu-badge [tone]="s.openAlerts ? 'warning' : 'neutral'">{{ s.openAlerts }} {{ s.openAlerts === 1 ? 'alerta abierta' : 'alertas abiertas' }}</edu-badge> }</div>
            @if (selected(); as s) {
              <ul class="m-0 flex list-none flex-col gap-3 p-0">
                <li class="flex items-center gap-3"><span class="flex size-8 items-center justify-center rounded-control bg-info-bg text-info-fg"><edu-icon [name]="icons.chart" [size]="18" /></span><span class="flex-1 text-[13px] text-muted">Promedio</span><span class="text-[14px] font-bold text-ink" title="Indicador simulado">{{ avg(s.average) }}</span></li>
                <li class="flex items-center gap-3"><span class="flex size-8 items-center justify-center rounded-control bg-warning-bg text-warning-fg"><edu-icon [name]="icons.clock" [size]="18" /></span><span class="flex-1 text-[13px] text-muted">Asistencia</span><span class="text-[14px] font-bold text-ink" title="Asistencia ajustada por justificantes">{{ pct(s.attendancePct) }}</span></li>
                <li class="flex items-center gap-3"><span class="flex size-8 items-center justify-center rounded-control bg-success-bg text-success-fg"><edu-icon [name]="icons.calendar" [size]="18" /></span><span class="flex-1 text-[13px] text-muted">Último seguimiento</span><span class="text-[14px] font-bold text-ink">{{ s.lastFollowUp ? short(s.lastFollowUp) : 'Ninguno' }}</span></li>
              </ul>
            } @else { <p class="m-0 text-[13px] text-muted">Selecciona un alumno para ver su contexto.</p> }
          </aside>
        </div>

        <section class="flex min-w-0 flex-col gap-3 rounded-card border border-border bg-surface px-[21px] py-[17px] shadow-card" aria-labelledby="historial">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h2 id="historial" class="m-0 text-[18px] font-bold leading-[normal] tracking-[0.72px] text-ink">{{ selected() ? 'Historial de ' + name(selected()!) : 'Historial de seguimientos' }}</h2>
            <span class="text-[11px] text-muted">Solo se agregan registros; no se editan ni se eliminan.</span>
          </div>
          @for (f of history(); track f.id) {
            <article class="flex flex-col gap-1 rounded-panel bg-canvas px-3 py-3">
              <div class="flex flex-wrap items-center gap-2"><span class="text-[13px] font-bold text-ink">{{ long(f.followup_date) }}</span>@if (!selected()) { <span class="text-[12px] font-semibold text-ink">{{ f.student.first_name }} {{ f.student.last_name }}</span> }<span class="text-[11px] text-muted">por {{ f.author.name }}</span>@if (f.next_review_date) { <edu-badge tone="info">Próxima revisión {{ short(f.next_review_date) }}</edu-badge> }</div>
              @let n = note(f);
              <p class="m-0 text-[12px] leading-5 text-ink"><strong>Observación:</strong> {{ n.observation }}</p>
              @if (n.action) { <p class="m-0 text-[12px] leading-5 text-ink"><strong>Acción realizada:</strong> {{ n.action }}</p> }
              @if (n.agreement) { <p class="m-0 text-[12px] leading-5 text-ink"><strong>Acuerdo:</strong> {{ n.agreement }}</p> }
            </article>
          } @empty { <edu-empty-state title="Sin seguimientos" description="Aún no hay seguimientos registrados." /> }
        </section>
      }
    </div>

    <edu-confirm-dialog [open]="confirmOpen()" (openChange)="!$event && !saving() && confirmOpen.set(false)" title="Guardar seguimiento" [message]="confirmMessage()" confirmLabel="Guardar seguimiento" [busy]="saving()" [icon]="icons.followUp" (confirmed)="save()" />
  `,
})
export class TutorFollowupsPage {
  /** `?alumno=` y `?grupo=` (component input binding). */
  readonly alumno = input<string | undefined>(undefined);
  readonly grupo = input<string | undefined>(undefined);

  private readonly data = inject(TutorDataService);
  private readonly tutoring = inject(TUTORING_REPOSITORY);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  protected readonly icons = { calendar: LucideCalendarDays, chart: LucideChartColumn, clock: LucideClock, followUp: LucideSpotlight };
  protected readonly chips = [{ label: 'En 1 semana', days: 7 }, { label: 'En 2 semanas', days: 14 }, { label: 'En 1 mes', days: 30 }] as const;
  protected readonly tomorrow = addDaysIso(toIsoDate(new Date()), 1);

  protected readonly loading = signal(true);
  protected readonly error = signal(false);
  protected readonly roster = signal<readonly RosterRow[]>([]);
  protected readonly followUps = signal<readonly FollowUp[]>([]);
  protected readonly saving = signal(false);
  protected readonly confirmOpen = signal(false);
  private readonly submitted = signal(false);
  private readonly tick = signal(0);

  protected readonly form = new FormGroup({
    student: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    observation: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(/\S/)] }),
    action: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(/\S/)] }),
    agreement: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(/\S/)] }),
    next: new FormControl(addDaysIso(toIsoDate(new Date()), 7), { nonNullable: true, validators: [Validators.required] }),
  });

  protected readonly studentOptions = computed<SelectOption[]>(() =>
    this.roster().filter((r) => r.termActive).map((r) => ({ value: key(r), label: `${fullName(r.student)} · ${r.groupCode}` })),
  );
  protected readonly selected = computed(() => {
    this.tick();
    return this.roster().find((r) => key(r) === this.form.controls.student.value) ?? null;
  });
  protected readonly canWrite = computed(() => !this.selected() || this.selected()!.termActive);
  protected readonly history = computed(() => {
    const s = this.selected();
    return s ? this.followUps().filter((f) => f.student.id === s.student.id && f.group.id === s.groupId) : this.followUps();
  });
  protected readonly confirmMessage = computed(() => {
    const s = this.selected();
    return s ? `Se registrará un seguimiento para ${fullName(s.student)}. Los seguimientos no se pueden editar ni eliminar después.` : '';
  });

  constructor() {
    this.form.valueChanges.subscribe(() => this.tick.update((n) => n + 1));
    effect(() => {
      this.alumno();
      this.grupo();
      untracked(() => this.load());
    });
  }

  protected load(): void {
    this.loading.set(true);
    this.error.set(false);
    forkJoin({ roster: this.data.roster(), followUps: this.tutoring.followUps({ limit: 200 }) }).subscribe({
      next: ({ roster, followUps }) => {
        this.roster.set(roster.rows);
        this.followUps.set(followUps.data);
        if (!this.form.controls.student.value) {
          const match = roster.rows.find((r) => r.student.id === this.alumno() && (!this.grupo() || r.groupId === this.grupo()));
          if (match) this.form.controls.student.setValue(key(match));
        }
        this.loading.set(false);
      },
      error: () => { this.loading.set(false); this.error.set(true); },
    });
  }

  protected name = (r: RosterRow): string => fullName(r.student);
  protected initials = (r: RosterRow): string => initialsOfPerson(r.student);
  protected pct = pctText;
  protected avg = avgText;
  protected short = formatShortDate;
  /** «Próxima revisión» solo existe en la demo: el backend real no la guarda (tutoría es append-only sin ese campo). */
  protected readonly nextSupported = inject(APP_ENV).dataSource !== 'http';
  protected long = formatLongDate;
  protected note = (f: FollowUp) => parseNote(f.note);
  protected chipDate(days: number): string {
    return addDaysIso(toIsoDate(new Date()), days);
  }
  protected setStudent(v: string): void {
    this.form.controls.student.setValue(v);
    void this.router.navigate([], { queryParams: { alumno: v ? v.split('|')[0] : null, grupo: v ? v.split('|')[1] : null }, replaceUrl: true });
  }

  protected err(field: 'student' | 'observation' | 'action' | 'agreement' | 'next'): string | null {
    this.tick();
    const c = this.form.controls[field];
    if (!this.submitted() || c.valid) {
      return field === 'next' && c.value && c.value <= toIsoDate(new Date()) && this.submitted() ? 'La próxima revisión debe ser una fecha futura.' : null;
    }
    return field === 'student' ? 'Selecciona un alumno.' : field === 'next' ? 'Elige la fecha de la próxima revisión.' : field === 'observation' ? 'Describe la observación.' : field === 'action' ? 'Indica la acción realizada.' : 'Indica el acuerdo.';
  }

  protected askSave(): void {
    this.submitted.set(true);
    this.tick.update((n) => n + 1);
    const fields = (this.nextSupported ? ['student', 'observation', 'action', 'agreement', 'next'] : ['student', 'observation', 'action', 'agreement']) as readonly ('student' | 'observation' | 'action' | 'agreement' | 'next')[];
    if (fields.some((f) => this.err(f))) return;
    const note = composeNote({ observation: this.form.controls.observation.value, action: this.form.controls.action.value, agreement: this.form.controls.agreement.value });
    if ([...note].length > MAX_NOTE_LENGTH) { this.toast.error('Nota demasiado larga', TUTORING_ERROR_TEXT['note_too_long']); return; }
    this.confirmOpen.set(true);
  }

  protected save(): void {
    const s = this.selected();
    if (!s || this.saving()) return;
    this.saving.set(true);
    this.tutoring.createFollowUp({
      student_id: s.student.id, group_id: s.groupId,
      note: composeNote({ observation: this.form.controls.observation.value, action: this.form.controls.action.value, agreement: this.form.controls.agreement.value }),
      next_review_date: this.form.controls.next.value,
    }).subscribe({
      next: () => {
        this.saving.set(false);
        this.confirmOpen.set(false);
        this.submitted.set(false);
        this.form.patchValue({ observation: '', action: '', agreement: '', next: addDaysIso(toIsoDate(new Date()), 7) });
        this.toast.success('Seguimiento guardado', `Se agregó al historial de ${fullName(s.student)}.`);
        this.load();
      },
      error: (e: unknown) => {
        this.saving.set(false);
        this.confirmOpen.set(false);
        this.toast.error('No se pudo guardar', e instanceof ApiError ? (TUTORING_ERROR_TEXT[e.code] ?? 'Inténtalo de nuevo.') : 'Inténtalo de nuevo.');
        this.load();
      },
    });
  }
}

function key(r: RosterRow): string {
  return `${r.student.id}|${r.groupId}`;
}
