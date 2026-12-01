import { Subscription } from 'rxjs';
import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { LucideCheck, LucideChevronLeft, LucideChevronRight, LucideClock, LucideFileText, LucideListChecks, LucideMaximize, LucideIconInput, LucideNfc, LucideQrCode, LucideRefreshCw, LucideX } from '../../../shared/icons/lucide-icons';
import { concatMap, forkJoin, from, toArray } from 'rxjs';
import { ApiError } from '../../../core/data/api-error';
import { ATTENDANCE_DEMO_TOOLS, ATTENDANCE_REPOSITORY } from '../../../core/data/attendance.repository';
import { GROUP_REPOSITORY } from '../../../core/data/group.repository';
import { JUSTIFICATION_REPOSITORY } from '../../../core/data/justification.repository';
import { SCHEDULE_REPOSITORY } from '../../../core/data/schedule.repository';
import { AvatarComponent } from '../../../shared/components/avatar/avatar.component';
import { BadgeComponent } from '../../../shared/components/badge/badge.component';
import { ConfirmDialogComponent } from '../../../shared/components/dialog/confirm-dialog.component';
import { SearchInputComponent } from '../../../shared/components/form/search-input.component';
import { IconComponent } from '../../../shared/components/icon/icon.component';
import { QrCodeComponent } from '../../../shared/components/qr-code/qr-code.component';
import { EmptyStateComponent } from '../../../shared/components/state/empty-state.component';
import { LoadingStateComponent } from '../../../shared/components/state/loading-state.component';
import { ToastService } from '../../../shared/components/toast/toast.service';
import { TeachingAssignment } from '../../../shared/models/academic.model';
import { ManualAttendanceStatus, QrToken, SessionDetail, SessionStudentRow, qrPayload } from '../../../shared/models/attendance.model';
import { BreakpointService } from '../../../shared/services/breakpoint.service';
import { initialsOf } from '../../../core/auth/profile';
import { toIsoDate } from '../../../shared/utils/date-utils';
import { dayOfWeekOf, time12 } from '../../../shared/utils/schedule-utils';
import { RowStatus, SEGMENT_CLASS, STATUS_LABEL, STATUS_TONE, StatusCounts, TILE_CLASS } from './attendance-ui';

type Tab = 'nfc' | 'qr' | 'manual';
interface Row {
  readonly id: string;
  readonly student: SessionStudentRow['student'];
  readonly record: SessionStudentRow['record'];
  readonly status: RowStatus;
}
interface Vm { readonly detail: SessionDetail; readonly assignment: TeachingAssignment; readonly time: string }

const ORDER: readonly RowStatus[] = ['PRESENT', 'LATE', 'ABSENT', 'JUSTIFIED', 'PENDING'];
const MANUAL_ERROR: Record<string, string> = {
  session_closed: 'La sesión ya está cerrada.',
  status_not_allowed: 'Ese estado solo lo decide el flujo de justificantes.',
  record_justified: 'Esta falta está justificada: pertenece al flujo de justificantes.',
  attendance_already_registered: 'El alumno ya tiene un registro en esta sesión.',
  invalid_subject_enrollment: 'El alumno no pertenece a esta materia.',
  forbidden: 'Solo el docente responsable puede hacer esto.',
  invalid_qr_token: 'El código QR no es válido (puede haberse regenerado).',
  qr_expired: 'El código QR venció. Se generó uno nuevo.',
};

/**
 * Asistencia activa / registro. Desktop: Figma 127:1723 (NFC | QR | Manual, lista con ✓ ⏱ ✕). Mobile: Figma 27:7495 (NFC),
 * 27:9838 (QR) y 27:10017 (MANUAL). Una sola pantalla con tres modos de registro, no tres rutas.
 *
 * Reglas del backend: solo PRESENT/LATE/ABSENT manual (JUSTIFIED nunca); `Finalizar` crea ABSENT a quien no tiene registro; las
 * correcciones se permiten también con la sesión cerrada (salvo justificadas). QR: el token rota cada ≈30 s y cada rotación
 * invalida el anterior.
 * DEMO: el check-in del alumno y el toque NFC se SIMULAN con `ATTENDANCE_DEMO_TOOLS` (solo mock, claramente rotulado). El
 * backend NO soporta NFC; la simulación no valida red institucional ni autenticidad real del token (pendiente de integración).
 * Móvil/Manual: los cambios se acumulan y se guardan con "Guardar asistencia" (como en Figma); en escritorio cada clic se guarda.
 */
@Component({
  selector: 'edu-attendance-active-page',
  imports: [AvatarComponent, BadgeComponent, ConfirmDialogComponent, EmptyStateComponent, IconComponent, LoadingStateComponent, NgTemplateOutlet, QrCodeComponent, RouterLink, SearchInputComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'fullscreen.set(false)' },
  template: `
    @if (loading() && !vm()) {
      <edu-loading-state label="Cargando la sesión…" />
    } @else if (error(); as message) {
      <edu-empty-state [title]="error() === 'not-found' ? 'Sesión no encontrada' : 'No se pudo cargar la sesión'" description="Vuelve a Asistencia o inténtalo de nuevo.">
        <a routerLink="/profesor/asistencia" class="rounded-button border border-border px-4 py-2 text-[13px] font-semibold text-ink hover:bg-canvas">Volver a Asistencia</a>
      </edu-empty-state>
    } @else if (vm(); as d) {
      <div class="flex flex-col gap-4 lg:gap-5">
        <!-- Cabecera -->
        <header class="flex items-start gap-3">
          <a routerLink="/profesor/asistencia" class="mt-1 flex size-8 shrink-0 items-center justify-center rounded-full text-ink hover:bg-canvas lg:hidden" aria-label="Volver a Asistencia"><edu-icon [name]="icons.back" [size]="22" /></a>
          <div class="flex min-w-0 flex-1 flex-col gap-1">
            <div class="flex flex-wrap items-center gap-2">
              <h1 class="m-0 text-[24px] font-bold leading-[normal] text-ink lg:text-[28px]">{{ open() ? 'Asistencia activa' : 'Asistencia' }}</h1>
              <edu-badge [tone]="open() ? 'success' : 'neutral'">@if (open()) { <span class="mr-1 inline-block size-[5px] rounded-full bg-success-fg" aria-hidden="true"></span> }{{ open() ? 'Abierta' : 'Cerrada' }}</edu-badge>
            </div>
            <p class="m-0 text-[12px] leading-[normal] text-muted">{{ d.assignment.subject_name }} · {{ d.assignment.group_code }} · {{ d.time }} · <strong class="font-semibold text-ink">{{ counts().total - counts().pending }} de {{ counts().total }} registrados</strong></p>
          </div>
          @if (open()) { <button type="button" class="hidden h-10 shrink-0 items-center rounded-button bg-primary-strong px-4 text-[13px] font-semibold text-white hover:opacity-90 disabled:opacity-50 lg:inline-flex" [disabled]="busy()" (click)="askClose()">Finalizar asistencia</button> }
        </header>

        <!-- Móvil: tarjeta de sesión con avance -->
        <section class="flex flex-col gap-2 rounded-card border border-border bg-surface px-4 py-3 shadow-card lg:hidden" aria-label="Resumen de la sesión">
          <div class="flex items-center justify-between gap-2"><h2 class="m-0 text-[14px] font-bold uppercase leading-[normal] text-ink">{{ d.assignment.subject_name }} · {{ d.assignment.group_code }}</h2></div>
          <p class="m-0 flex items-center justify-between text-[12px] leading-[normal] text-muted"><span class="inline-flex items-center gap-1"><edu-icon [name]="icons.clock" [size]="13" />{{ d.time }}</span><span>{{ counts().total - counts().pending }} de {{ counts().total }} registrados</span></p>
          <ng-container *ngTemplateOutlet="bar" />
        </section>

        <!-- Escritorio: avance y justificantes -->
        <a routerLink="/profesor/justificantes" class="hidden items-center gap-3 rounded-card border border-info-fg/20 bg-info-bg px-4 py-3 hover:opacity-90 lg:flex">
          <span class="flex size-9 shrink-0 items-center justify-center rounded-full bg-info-fg text-white"><edu-icon [name]="icons.file" [size]="18" /></span>
          <span class="flex min-w-0 flex-1 flex-col"><span class="text-[13px] font-bold uppercase leading-[normal] text-info-fg">Solicitudes de justificante</span><span class="text-[12px] leading-[normal] text-info-fg">Revisa y aprueba o rechaza</span></span>
          <span class="flex size-6 items-center justify-center rounded-full bg-info-fg text-[12px] font-bold text-white">{{ pendingJustifications() }}</span>
          <edu-icon [name]="icons.chevron" [size]="18" class="text-info-fg" />
        </a>
        <div class="hidden lg:block"><ng-container *ngTemplateOutlet="tiles; context: { five: true }" /></div>

        @if (open()) {
          <div class="lg:hidden"><ng-container *ngTemplateOutlet="tabsBar" /></div>
          <div class="grid items-start gap-4 lg:grid-cols-[440px_minmax(0,1fr)] lg:gap-[10px]">
            <div class="flex flex-col gap-3" [class.hidden]="tab() === 'manual'" [class.lg:flex]="true">
              <div class="hidden lg:block"><ng-container *ngTemplateOutlet="tabsBar" /></div>
              @switch (tab()) {
                @case ('nfc') { <ng-container *ngTemplateOutlet="nfcPanel" /> }
                @case ('qr') { <ng-container *ngTemplateOutlet="qrPanel" /> }
                @case ('manual') { <div class="hidden rounded-card border border-border bg-surface px-[21px] py-[17px] shadow-card lg:block"><h3 class="m-0 text-[16px] font-bold text-ink">Registro manual</h3><p class="m-0 mt-1 text-[13px] leading-5 text-muted">Marca a cada alumno con los botones de la lista: presente, retardo o falta. Las faltas justificadas se gestionan en Justificantes.</p></div> }
              }
              <ng-container *ngTemplateOutlet="lastRecord" />
              <div class="lg:hidden"><ng-container *ngTemplateOutlet="tiles; context: { five: false }" /></div>
              <button type="button" class="h-10 w-full rounded-button border border-primary bg-surface text-[13px] font-semibold text-primary-strong hover:bg-success-bg lg:hidden" [disabled]="busy()" (click)="askClose()">Finalizar asistencia</button>
            </div>
            <div class="flex min-w-0 flex-col gap-3" [class.hidden]="tab() !== 'manual'" [class.lg:flex]="true">
              <div class="lg:hidden"><ng-container *ngTemplateOutlet="tiles; context: { five: false }" /></div>
              <ng-container *ngTemplateOutlet="list" />
              <button type="button" class="h-10 w-full rounded-button border border-primary bg-surface text-[13px] font-semibold text-primary-strong hover:bg-success-bg disabled:opacity-50 lg:hidden" [disabled]="busy()" (click)="askClose()">Finalizar asistencia</button>
            </div>
          </div>
        } @else {
          <ng-container *ngTemplateOutlet="list" />
        }
      </div>

      <edu-confirm-dialog [(open)]="closeOpen" title="Finalizar asistencia" [message]="closeMessage()" confirmLabel="Finalizar asistencia" [busy]="busy()" (confirmed)="close()" />

      @if (fullscreen() && qr()) {
        <div class="fixed inset-0 z-[70] flex flex-col items-center justify-center gap-4 bg-surface p-6" role="dialog" aria-modal="true" aria-label="Código QR a pantalla completa">
          <button type="button" class="absolute right-4 top-4 flex size-10 items-center justify-center rounded-full border border-border text-ink hover:bg-canvas" aria-label="Cerrar pantalla completa" (click)="fullscreen.set(false)"><edu-icon [name]="icons.x" [size]="22" /></button>
          <edu-qr-code [value]="payload()" label="Código QR de la asistencia" class="size-[min(80vmin,560px)]" />
          <p class="m-0 text-[18px] font-bold text-ink">Escanea para registrar asistencia</p>
          <p class="m-0 text-[14px] text-muted">Expira en {{ remainingLabel() }}</p>
        </div>
      }
    }

    <!-- ===== plantillas compartidas ===== -->
    <ng-template #tabsBar>
      <div class="inline-flex w-full gap-1 rounded-button bg-neutral-bg p-[3px]" role="tablist" aria-label="Modo de registro">
        @for (t of tabs; track t.id) {
          <button type="button" role="tab" class="flex h-9 flex-1 items-center justify-center gap-1 rounded-control text-[13px] font-semibold leading-[normal]" [class]="tab() === t.id ? 'bg-surface text-primary-strong shadow-dot' : 'text-muted hover:text-ink'" [attr.aria-selected]="tab() === t.id" (click)="setTab(t.id)"><edu-icon [name]="t.icon" [size]="16" />{{ t.label }}</button>
        }
      </div>
    </ng-template>

    <ng-template #bar>
      <div class="flex h-[8px] w-full overflow-clip rounded-full bg-neutral-bg" role="img" [attr.aria-label]="counts().total - counts().pending + ' de ' + counts().total + ' registrados'">
        @for (s of segments; track s) { <span class="h-full" [class]="seg[s]" [style.width.%]="share(s)"></span> }
      </div>
    </ng-template>

    <ng-template #tiles let-five="five">
      <ul class="m-0 grid list-none gap-2 p-0" [class]="five ? 'grid-cols-5' : 'grid-cols-4'">
        @for (s of tileOrder(five); track s) {
          <li class="flex flex-col items-center justify-center rounded-panel px-2 py-3" [class]="tile[s]">
            <span class="text-[22px] font-bold leading-[normal]">{{ countOf(s) }}</span>
            <span class="text-[11px] font-medium leading-[normal]">{{ plural[s] }}</span>
          </li>
        }
      </ul>
    </ng-template>

    <ng-template #lastRecord>
      @if (last(); as l) {
        <div class="flex items-center gap-3 rounded-card border border-border bg-surface px-4 py-3 shadow-card">
          <edu-avatar [initials]="initials(l.name)" [size]="36" [textSize]="13" />
          <div class="flex min-w-0 flex-1 flex-col"><span class="text-[11px] leading-[normal] text-muted">Último registro</span><span class="truncate text-[14px] font-bold uppercase leading-[normal] text-ink">{{ l.name }}</span></div>
          <div class="flex flex-col items-end gap-1"><edu-badge [tone]="tone[l.status]">{{ label[l.status] }}</edu-badge><span class="text-[11px] leading-[normal] text-muted">{{ l.time }}</span></div>
        </div>
      } @else {
        <p class="m-0 rounded-card border border-dashed border-border px-4 py-4 text-[13px] text-muted">Aún no hay registros en esta sesión.</p>
      }
    </ng-template>

    <ng-template #demoBox let-kind="kind">
      @if (demoAvailable) {
        <div class="flex flex-col gap-2 rounded-panel border border-dashed border-warning-fg/50 bg-warning-bg px-4 py-3" role="note">
          <p class="m-0 flex items-center gap-2 text-[12px] font-bold uppercase leading-[normal] text-warning-fg">Solo demostración</p>
          <p class="m-0 text-[12px] leading-4 text-warning-fg">{{ kind === 'nfc' ? 'El backend no soporta NFC: esta lectura es una simulación y no registra de forma segura.' : 'Simula el escaneo de un alumno. No valida la red institucional ni la autenticidad real del token (pendiente de integración con el backend).' }}</p>
          <div class="flex gap-2">
            <select class="h-9 min-w-0 flex-1 rounded-control border border-border bg-surface px-2 text-[12px] text-ink" aria-label="Alumno que simula el registro" [value]="demoTarget()" (change)="demoTarget.set($any($event.target).value)">
              <option value="">Siguiente pendiente</option>
              @for (r of pendingRows(); track r.id) { <option [value]="r.id">{{ r.student.first_name }} {{ r.student.last_name }}</option> }
            </select>
            <button type="button" class="h-9 shrink-0 rounded-control bg-warning-fg px-3 text-[12px] font-semibold text-white disabled:opacity-50" [disabled]="busy() || pendingRows().length === 0" (click)="simulate(kind)">{{ kind === 'nfc' ? 'Simular toque' : 'Simular escaneo' }}</button>
          </div>
          @if (kind === 'qr' && payload()) {
            <label class="flex flex-col gap-1 text-[11px] font-semibold text-warning-fg">Contenido del QR vigente (para la demo del Alumno)
              <input type="text" readonly data-demo-qr-payload class="h-9 w-full rounded-control border border-border bg-surface px-2 font-mono text-[11px] font-normal text-ink" [value]="payload()" (focus)="$any($event.target).select()" />
            </label>
          }
        </div>
      }
    </ng-template>

    <ng-template #nfcPanel>
      <div class="flex flex-col items-center gap-3 rounded-card border border-border bg-surface px-6 py-8 shadow-card">
        <span class="flex size-[120px] items-center justify-center rounded-full border-2 border-primary bg-success-bg"><span class="flex size-[84px] items-center justify-center rounded-full bg-primary-strong text-white"><edu-icon [name]="icons.nfc" [size]="40" /></span></span>
        <p class="m-0 text-[16px] font-bold leading-[normal] text-ink">Esperando lectura NFC</p>
        <p class="m-0 text-[12px] leading-[normal] text-muted">Acerca el dispositivo del alumno</p>
      </div>
      <ng-container *ngTemplateOutlet="demoBox; context: { kind: 'nfc' }" />
    </ng-template>

    <ng-template #qrPanel>
      <div class="flex flex-col items-center gap-3 rounded-card border border-border bg-surface px-6 py-6 shadow-card">
        @if (qrNotice(); as notice) { <p class="m-0 text-center text-[12px] leading-5 text-warning-fg" role="status" data-testid="qr-notice">{{ notice }}</p> }
        @if (qr(); as token) {
          <edu-qr-code [value]="payload()" label="Código QR de la asistencia" class="size-[170px] rounded-control border border-border" />
        } @else {
          <span class="flex size-[170px] items-center justify-center rounded-control border border-border text-[12px] text-muted">Generando código…</span>
        }
        <p class="m-0 text-[16px] font-bold leading-[normal] text-ink">Escanea para registrar asistencia</p>
        <p class="m-0 text-[12px] leading-[normal] text-muted">Muestra el código a tus alumnos</p>
        <span class="inline-flex items-center gap-1 rounded-full bg-warning-bg px-3 py-1 text-[12px] font-semibold leading-[normal] text-warning-fg" role="timer" aria-live="off"><edu-icon [name]="icons.clock" [size]="13" />Expira en {{ remainingLabel() }}</span>
        <div class="flex gap-2">
          <button type="button" class="inline-flex h-9 items-center gap-1 rounded-control border border-primary bg-surface px-3 text-[12px] font-semibold text-primary-strong hover:bg-success-bg disabled:opacity-50" [disabled]="!qr()" (click)="fullscreen.set(true)"><edu-icon [name]="icons.maximize" [size]="14" />Pantalla completa</button>
          <button type="button" class="inline-flex h-9 items-center gap-1 rounded-control bg-primary-strong px-3 text-[12px] font-semibold text-white hover:opacity-90 disabled:opacity-50" [disabled]="rotating()" (click)="rotate()"><edu-icon [name]="icons.refresh" [size]="14" />Regenerar QR</button>
        </div>
      </div>
      <ng-container *ngTemplateOutlet="demoBox; context: { kind: 'qr' }" />
    </ng-template>

    <ng-template #list>
      <section class="flex min-w-0 flex-col gap-3 rounded-card border border-border bg-surface px-4 py-4 shadow-card-lg" aria-label="Lista de alumnos">
        <div class="flex items-center gap-3">
          <edu-search-input class="min-w-0 flex-1" label="Buscar alumno" placeholder="Buscar alumno…" [value]="query()" (valueChange)="query.set($event)" />
          @if (open()) { <button type="button" class="hidden shrink-0 text-[12px] font-bold text-success-fg hover:underline lg:inline" [disabled]="busy()" (click)="markAll()">Marcar a todos con asistencia</button> }
        </div>
        <div class="flex gap-1 overflow-x-auto" role="group" aria-label="Filtrar por estado">
          @for (f of filters(); track f.value) {
            <button type="button" class="shrink-0 whitespace-nowrap rounded-full border px-3 py-[5px] text-[11px] font-semibold leading-[normal]" [class]="filter() === f.value ? 'border-primary bg-primary-strong text-white' : 'border-border bg-surface text-ink hover:bg-canvas'" [attr.aria-pressed]="filter() === f.value" (click)="filter.set(f.value)">{{ f.label }} · {{ f.count }}</button>
          }
        </div>
        @if (open()) { <button type="button" class="h-10 w-full rounded-button bg-primary-strong text-[14px] font-semibold text-white hover:opacity-90 disabled:opacity-50 lg:hidden" [disabled]="busy()" (click)="markAll()">Todos presentes</button> }
        <p class="m-0 flex items-center justify-center gap-3 text-[11px] leading-[normal] text-muted lg:hidden"><span class="inline-flex items-center gap-1 text-success-fg"><edu-icon [name]="icons.check" [size]="12" />Presente</span><span class="inline-flex items-center gap-1 text-warning-fg"><edu-icon [name]="icons.clock" [size]="12" />Retardo</span><span class="inline-flex items-center gap-1 text-danger-fg"><edu-icon [name]="icons.x" [size]="12" />Falta</span></p>
        @if (shownRows().length === 0) {
          <p class="m-0 py-6 text-center text-[13px] text-muted">Ningún alumno coincide con la búsqueda o el filtro.</p>
        } @else {
          <div role="table" aria-label="Alumnos de la sesión" class="flex max-h-[520px] flex-col overflow-y-auto">
            <div role="row" class="hidden grid-cols-[minmax(0,1fr)_150px_132px] items-center border-b border-border pb-2 text-[11px] font-semibold uppercase tracking-[0.5px] text-muted lg:grid"><span role="columnheader">Alumno</span><span role="columnheader">Registro</span><span role="columnheader" class="text-center">Marcar</span></div>
            @for (r of shownRows(); track r.id) {
              <div role="row" class="flex items-center gap-3 border-b border-border py-2 last:border-b-0 lg:grid lg:grid-cols-[minmax(0,1fr)_150px_132px]">
                <span role="cell" class="flex min-w-0 flex-1 items-center gap-3">
                  <edu-avatar [initials]="initials(fullName(r))" [size]="32" [textSize]="13" />
                  <span class="flex min-w-0 flex-col"><span class="truncate text-[14px] font-bold leading-[normal] text-ink">{{ fullName(r) }}</span><span class="text-[11px] leading-[normal] text-muted">{{ r.student.institutional_number }}</span></span>
                </span>
                <span role="cell" class="hidden text-[13px] leading-[normal] text-ink lg:inline">{{ registro(r) }}</span>
                <span role="cell" class="flex shrink-0 items-center justify-end gap-1 lg:justify-center">
                  @if (r.status === 'JUSTIFIED') {
                    <edu-badge tone="info">Justificada</edu-badge>
                  } @else if (!desktop() && open() && r.status !== 'PENDING' && editing() !== r.id) {
                    <button type="button" class="rounded-full" [attr.aria-label]="'Cambiar estado de ' + fullName(r)" (click)="editing.set(r.id)"><edu-badge [tone]="tone[r.status]">{{ label[r.status].toUpperCase() }}</edu-badge></button>
                  } @else {
                    @for (b of buttons; track b.status) {
                      <button type="button" class="flex size-8 items-center justify-center rounded-full border" [class]="r.status === b.status ? b.on : b.off" [attr.aria-label]="b.verb + ' a ' + fullName(r)" [attr.aria-pressed]="r.status === b.status" [disabled]="busy()" (click)="mark(r, b.status)"><edu-icon [name]="b.icon" [size]="16" /></button>
                    }
                  }
                </span>
              </div>
            }
          </div>
        }
        @if (!desktop() && open()) { <button type="button" class="h-11 w-full rounded-button bg-primary-strong text-[14px] font-semibold text-white hover:opacity-90 disabled:opacity-50" [disabled]="busy() || draft().size === 0" (click)="saveDraft()">Guardar asistencia{{ draft().size ? ' (' + draft().size + ')' : '' }}</button> }
      </section>
    </ng-template>
  `,
})
export class AttendanceActivePage {
  /** `:sessionId` de la ruta (component input binding). */
  readonly sessionId = input.required<string>();

  private readonly router = inject(Router);
  private readonly repo = inject(ATTENDANCE_REPOSITORY);
  private readonly groups = inject(GROUP_REPOSITORY);
  private readonly schedules = inject(SCHEDULE_REPOSITORY);
  private readonly justifications = inject(JUSTIFICATION_REPOSITORY);
  private readonly toast = inject(ToastService);
  private readonly demo = inject(ATTENDANCE_DEMO_TOOLS, { optional: true });
  protected readonly desktop = inject(BreakpointService).isDesktop;
  protected readonly demoAvailable = this.demo !== null;

  protected readonly icons = { back: LucideChevronLeft, chevron: LucideChevronRight, clock: LucideClock, file: LucideFileText, check: LucideCheck, x: LucideX, nfc: LucideNfc, maximize: LucideMaximize, refresh: LucideRefreshCw };
  /**
   * NFC no tiene contrato en el backend ni requisitos aprobados: con la API real la pestaña NO existe (solo QR y Manual). En la demo
   * se conserva la pestaña de Figma con su simulación claramente rotulada.
   */
  protected readonly tabs: { id: Tab; label: string; icon: LucideIconInput }[] = [
    ...(this.demo ? [{ id: 'nfc' as const, label: 'NFC', icon: LucideNfc }] : []),
    { id: 'qr', label: 'QR', icon: LucideQrCode }, { id: 'manual', label: 'Manual', icon: LucideListChecks },
  ];
  protected readonly buttons = [
    { status: 'PRESENT' as const, icon: LucideCheck, verb: 'Marcar presente', on: 'border-primary bg-primary-strong text-white', off: 'border-border bg-surface text-success-fg hover:bg-success-bg' },
    { status: 'LATE' as const, icon: LucideClock, verb: 'Marcar retardo', on: 'border-progress-warning bg-progress-warning text-white', off: 'border-border bg-surface text-warning-fg hover:bg-warning-bg' },
    { status: 'ABSENT' as const, icon: LucideX, verb: 'Marcar falta', on: 'border-danger-fg bg-danger-fg text-white', off: 'border-border bg-surface text-danger-fg hover:bg-danger-bg' },
  ];
  protected readonly label = STATUS_LABEL;
  protected readonly plural: Record<RowStatus, string> = { PRESENT: 'Presentes', LATE: 'Retardos', ABSENT: 'Faltas', JUSTIFIED: 'Justificadas', PENDING: 'Pendientes' };
  protected readonly tone = STATUS_TONE;
  protected readonly tile = TILE_CLASS;
  protected readonly seg = SEGMENT_CLASS;
  protected readonly segments = ORDER;

  protected readonly vm = signal<Vm | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<'not-found' | 'failed' | null>(null);
  protected readonly busy = signal(false);
  protected readonly tab = signal<Tab>(this.demo ? 'nfc' : 'qr');
  protected readonly query = signal('');
  protected readonly filter = signal<RowStatus | ''>('');
  protected readonly closeOpen = signal(false);
  protected readonly pendingJustifications = signal(0);
  protected readonly draft = signal<ReadonlyMap<string, ManualAttendanceStatus>>(new Map());
  protected readonly editing = signal<string | null>(null);
  protected readonly demoTarget = signal('');
  protected readonly qr = signal<QrToken | null>(null);
  protected readonly remaining = signal(0);
  protected readonly rotating = signal(false);
  /** Aviso bajo el QR (sesión cerrada por otra vía o sin conexión). */
  protected readonly qrNotice = signal<string | null>(null);
  private rotateFailures = 0;
  private nextRotateAt = 0;
  protected readonly fullscreen = signal(false);

  protected readonly open = computed(() => this.vm()?.detail.session.status === 'OPEN');
  protected readonly payload = computed(() => (this.qr() ? qrPayload(this.qr() as QrToken) : ''));
  protected readonly remainingLabel = computed(() => `${String(Math.floor(this.remaining() / 60)).padStart(2, '0')}:${String(this.remaining() % 60).padStart(2, '0')}`);

  /** Filas con el estado efectivo: en móvil/manual, lo acumulado en el borrador tiene prioridad. */
  protected readonly rows = computed<Row[]>(() => {
    const d = this.vm()?.detail;
    if (!d) return [];
    const draft = this.draft();
    return d.students.map((s) => ({ id: s.subject_enrollment_id, student: s.student, record: s.record, status: draft.get(s.subject_enrollment_id) ?? (s.record ? s.record.status : 'PENDING') }));
  });
  protected readonly counts = computed<StatusCounts>(() => {
    const c = { present: 0, late: 0, absent: 0, justified: 0, pending: 0, total: this.rows().length };
    for (const r of this.rows()) {
      if (r.status === 'PRESENT') c.present++;
      else if (r.status === 'LATE') c.late++;
      else if (r.status === 'ABSENT') c.absent++;
      else if (r.status === 'JUSTIFIED') c.justified++;
      else c.pending++;
    }
    return c;
  });
  protected readonly pendingRows = computed(() => this.rows().filter((r) => r.status === 'PENDING'));
  protected readonly filters = computed(() => [
    { value: '' as const, label: 'Todos', count: this.rows().length },
    ...(['PRESENT', 'LATE', 'ABSENT', 'JUSTIFIED', 'PENDING'] as const).map((s) => ({ value: s, label: this.plural[s], count: this.countOf(s) })),
  ]);
  protected readonly shownRows = computed(() => {
    const q = this.query().trim().toLowerCase();
    return this.rows().filter((r) => (!this.filter() || r.status === this.filter()) && (!q || this.fullName(r).toLowerCase().includes(q) || r.student.institutional_number.includes(q)));
  });
  protected readonly last = computed(() => {
    const withRecord = this.rows().filter((r) => r.record).sort((a, b) => (b.record as { recorded_at: string }).recorded_at.localeCompare((a.record as { recorded_at: string }).recorded_at));
    const r = withRecord[0];
    return r ? { name: this.fullName(r), status: r.status, time: time12(new Date((r.record as { recorded_at: string }).recorded_at).toTimeString().slice(0, 5)) } : null;
  });
  protected readonly closeMessage = computed(() =>
    this.counts().pending > 0
      ? `Los ${this.counts().pending} alumnos sin registro quedarán con falta y la sesión se cerrará. Después solo podrás corregir registros.`
      : 'Todos los alumnos tienen registro. La sesión se cerrará; después solo podrás corregir registros.',
  );

  constructor() {
    effect(() => {
      const id = this.sessionId();
      untracked(() => {
        this.draft.set(new Map());
        this.qr.set(null);
        this.load(false);
      });
    });
    // Modo QR: genera el código y lo rota cada ≈30 s (cada rotación invalida el anterior).
    effect((onCleanup) => {
      if (this.tab() !== 'qr' || !this.open()) return;
      untracked(() => this.rotate());
      const timer = setInterval(() => {
        const t = this.qr();
        const left = t ? Math.max(0, Math.ceil((Date.parse(t.expires_at) - Date.now()) / 1000)) : 0;
        this.remaining.set(left);
        // Sin token todavía (la primera rotación falló) o token vencido: rotar, respetando la espera tras un fallo.
        if ((!t || left === 0) && !this.rotating() && Date.now() >= this.nextRotateAt) this.rotate();
      }, 1000);
      onCleanup(() => { clearInterval(timer); this.rotation?.unsubscribe(); this.rotating.set(false); });
    });
  }

  private load(silent: boolean): void {
    if (!silent) {
      this.loading.set(true);
      this.error.set(null);
    }
    forkJoin({ detail: this.repo.getSession(this.sessionId()), assignments: this.groups.listAllAssignments(), slots: this.schedules.list(), pending: this.justifications.list({ status: 'PENDING_TEACHER' }) }).subscribe({
      next: ({ detail, assignments, slots, pending }) => {
        const assignment = assignments.find((a) => a.id === detail.session.teaching_assignment_id);
        if (!assignment) return this.fail('failed');
        const day = dayOfWeekOf(new Date());
        const slot = slots.find((s) => s.teaching_assignment_id === assignment.id && s.day_of_week === day);
        const isToday = detail.session.session_date === toIsoDate(new Date());
        const time = slot && isToday ? `Hoy ${time12(slot.start_time)}–${time12(slot.end_time)}` : `${detail.session.session_date} ${time12(new Date(detail.session.opened_at).toTimeString().slice(0, 5))}`;
        this.vm.set({ detail, assignment, time });
        this.pendingJustifications.set(pending.filter((j) => j.teaching_assignment_id === assignment.id).length);
        this.loading.set(false);
      },
      error: (e: unknown) => this.fail(e instanceof ApiError && (e.status === 404 || e.status === 403) ? 'not-found' : 'failed'),
    });
  }

  private fail(kind: 'not-found' | 'failed'): void {
    this.loading.set(false);
    this.error.set(kind);
  }

  // ---- presentación
  protected fullName(r: Row): string {
    return `${r.student.first_name} ${r.student.last_name}`;
  }
  protected initials(name: string): string {
    return initialsOf(name);
  }
  protected countOf(s: RowStatus): number {
    const c = this.counts();
    return s === 'PRESENT' ? c.present : s === 'LATE' ? c.late : s === 'ABSENT' ? c.absent : s === 'JUSTIFIED' ? c.justified : c.pending;
  }
  protected share(s: RowStatus): number {
    const t = this.counts().total;
    return t ? (this.countOf(s) / t) * 100 : 0;
  }
  protected tileOrder(five: boolean): readonly RowStatus[] {
    return five ? ORDER : ['PRESENT', 'LATE', 'ABSENT', 'PENDING'];
  }
  protected registro(r: Row): string {
    const rec = r.record;
    if (!rec || this.draft().has(r.id)) return this.draft().has(r.id) ? 'Sin guardar' : '—';
    return `${time12(new Date(rec.recorded_at).toTimeString().slice(0, 5))} · ${rec.method === 'MANUAL' ? 'Manual' : rec.method}`;
  }
  protected setTab(t: Tab): void {
    this.tab.set(t);
  }

  // ---- registro manual
  protected mark(r: Row, status: ManualAttendanceStatus): void {
    if (this.busy()) return;
    if (!this.desktop() && this.open()) {
      const next = new Map(this.draft());
      if (next.get(r.id) === status || (!next.has(r.id) && r.record?.status === status)) next.delete(r.id);
      else next.set(r.id, status);
      this.draft.set(next);
      this.editing.set(null);
      return;
    }
    if (r.status === status) return;
    this.busy.set(true);
    const call = r.record ? this.repo.correctRecord(r.record.id, status) : this.repo.captureManual(this.sessionId(), r.id, status);
    call.subscribe({ next: () => this.afterWrite(), error: (e: unknown) => this.fail1(e) });
  }

  protected markAll(): void {
    const pending = this.pendingRows();
    if (this.busy() || pending.length === 0) return;
    if (!this.desktop()) {
      this.draft.set(new Map([...this.draft(), ...pending.map((r) => [r.id, 'PRESENT'] as const)]));
      return;
    }
    this.busy.set(true);
    from(pending).pipe(concatMap((r) => this.repo.captureManual(this.sessionId(), r.id, 'PRESENT')), toArray()).subscribe({
      next: (res) => { this.afterWrite(); this.toast.success('Asistencia registrada', `${res.length} alumnos marcados como presentes.`); },
      error: (e: unknown) => this.fail1(e),
    });
  }

  protected saveDraft(): void {
    const entries = [...this.draft()];
    if (this.busy() || entries.length === 0) return;
    this.busy.set(true);
    const byId = new Map(this.rows().map((r) => [r.id, r]));
    from(entries).pipe(
      concatMap(([id, status]) => {
        const rec = byId.get(id)?.record;
        return rec ? this.repo.correctRecord(rec.id, status) : this.repo.captureManual(this.sessionId(), id, status);
      }),
      toArray(),
    ).subscribe({
      next: (res) => { this.draft.set(new Map()); this.afterWrite(); this.toast.success('Asistencia guardada', `${res.length} registros actualizados.`); },
      error: (e: unknown) => this.fail1(e),
    });
  }

  private afterWrite(): void {
    this.busy.set(false);
    this.load(true);
  }

  private fail1(e: unknown): void {
    this.busy.set(false);
    this.toast.error('No se pudo registrar', e instanceof ApiError ? (MANUAL_ERROR[e.code] ?? 'Inténtalo de nuevo.') : 'Inténtalo de nuevo.');
    this.load(true);
  }

  // ---- QR y demostración
  /**
   * Rota el token del QR (lo emite el backend). Si el backend confirma que la sesión ya está cerrada (409 `session_closed`) o ya no
   * es accesible (403/404), DETIENE la rotación y recarga la sesión (la pantalla pasa a «cerrada»). Un fallo temporal (red,
   * timeout, 5xx) NO se confunde con un cierre: se avisa y se reintenta con espera creciente (2 s … 15 s).
   * Al destruirse el componente (cambio de ruta, logout, sesión vencida) el temporizador se limpia en `onCleanup` del efecto y la
   * petición en curso se cancela con la suscripción.
   */
  protected rotate(): void {
    if (this.rotating() || !this.open() || Date.now() < this.nextRotateAt) return;
    this.rotating.set(true);
    this.rotation?.unsubscribe();
    this.rotation = this.repo.rotateQr(this.sessionId()).subscribe({
      next: (t) => {
        this.rotateFailures = 0;
        this.nextRotateAt = 0;
        this.qrNotice.set(null);
        this.qr.set(t);
        this.remaining.set(Math.max(0, Math.ceil((Date.parse(t.expires_at) - Date.now()) / 1000)));
        this.rotating.set(false);
      },
      error: (e: unknown) => {
        this.rotating.set(false);
        if (e instanceof ApiError && (e.code === 'session_closed' || e.status === 403 || e.status === 404)) {
          this.qr.set(null);
          this.qrNotice.set('La sesión de asistencia ya fue cerrada.');
          this.load(true); // refresca el estado: `open()` pasa a falso y el efecto detiene la rotación
          return;
        }
        this.rotateFailures++;
        this.nextRotateAt = Date.now() + Math.min(15_000, 1000 * 2 ** this.rotateFailures);
        this.qrNotice.set('No se pudo actualizar el código QR (sin conexión con el servidor). Reintentando…');
      },
    });
  }
  private rotation: Subscription | null = null;

  protected simulate(kind: 'qr' | 'nfc'): void {
    const target = this.demoTarget() || this.pendingRows()[0]?.id;
    if (!this.demo || !target || this.busy()) return;
    const row = this.rows().find((r) => r.id === target);
    if (!row) return;
    this.busy.set(true);
    const call = kind === 'nfc' ? this.demo.simulateNfcTap(this.sessionId(), target) : this.demo.simulateQrCheckIn(this.sessionId(), target, this.qr()?.token ?? '');
    call.subscribe({
      next: (rec) => { this.demoTarget.set(''); this.afterWrite(); this.toast.info(`${this.fullName(row)} registrado`, `${kind === 'nfc' ? 'NFC (demo)' : 'QR (demo)'} · ${STATUS_LABEL[rec.status]}`); },
      error: (e: unknown) => { this.fail1(e); if (e instanceof ApiError && (e.code === 'qr_expired' || e.code === 'invalid_qr_token')) this.rotate(); },
    });
  }

  // ---- cierre
  protected askClose(): void {
    if (this.draft().size > 0) {
      this.toast.error('Hay cambios sin guardar', 'Guarda la asistencia antes de finalizar.');
      return;
    }
    this.closeOpen.set(true);
  }

  protected close(): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.repo.closeSession(this.sessionId()).subscribe({
      next: (res) => {
        this.busy.set(false);
        this.closeOpen.set(false);
        this.toast.success('Asistencia finalizada', res.absences_created ? `${res.absences_created} alumnos sin registro quedaron con falta.` : 'Todos los alumnos tenían registro.');
        void this.router.navigate(['/profesor/asistencia']);
      },
      error: (e: unknown) => { this.busy.set(false); this.closeOpen.set(false); this.fail1(e); },
    });
  }
}
