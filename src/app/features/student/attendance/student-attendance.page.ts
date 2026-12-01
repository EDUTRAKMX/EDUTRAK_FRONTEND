import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { forkJoin } from 'rxjs';
import { LucideClock, LucideQrCode, LucideUserRoundCheck, LucideUserRoundX } from '../../../shared/icons/lucide-icons';
import { BadgeComponent } from '../../../shared/components/badge/badge.component';
import { DialogComponent } from '../../../shared/components/dialog/dialog.component';
import { SearchInputComponent } from '../../../shared/components/form/search-input.component';
import { SelectComponent, SelectOption } from '../../../shared/components/form/select-field.component';
import { IconComponent } from '../../../shared/components/icon/icon.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { PaginationComponent } from '../../../shared/components/pagination/pagination.component';
import { StatCardComponent } from '../../../shared/components/stat-card/stat-card.component';
import { EmptyStateComponent } from '../../../shared/components/state/empty-state.component';
import { LoadingStateComponent } from '../../../shared/components/state/loading-state.component';
import { AttendanceStatus, StudentAttendanceRecord } from '../../../shared/models/attendance.model';
import { Justification } from '../../../shared/models/justification.model';
import { attendancePct } from '../../../shared/utils/attendance';
import { addDaysIso, formatLongDate, formatShortDate, toIsoDate } from '../../../shared/utils/date-utils';
import { loadable } from '../../../shared/utils/loadable';
import { StudentDataService, hasActiveRequest } from '../student-data.service';
import { ATTENDANCE_VIEW, METHOD_LABEL } from '../student-format';
import { RequestDetailDialogComponent } from '../justifications/request-detail-dialog.component';
import { RequestJustificationDialogComponent, RequestTarget } from '../justifications/request-justification-dialog.component';
import { CheckInDialogComponent } from './check-in-dialog.component';

interface Row extends StudentAttendanceRecord {
  readonly subject: string;
  readonly group: string;
}
const ALL = 'ALL';
const STATUSES: readonly AttendanceStatus[] = ['PRESENT', 'LATE', 'ABSENT', 'JUSTIFIED'];

/**
 * Mi asistencia. Desktop: Figma 151:2. Mobile: Figma 183:11535. Historial PROPIO con los 4 estados reales (PRESENT, LATE, ABSENT,
 * JUSTIFIED), indicadores del contrato (asistencia ajustada por justificantes) y acciones: «Ver» el registro y «Solicitar
 * justificante» sobre una falta propia sin solicitud abierta o aprobada. Solo lectura: el alumno no edita sus registros (los
 * hace el profesor o el check-in QR). El backend no lista las sesiones sin registro de un alumno: solo aparecen sus registros
 * (una sesión abierta aparece cuando el alumno ya se registró; las faltas se crean al cerrar la sesión).
 * «Registrar asistencia» es una herramienta DEMO de check-in con el contenido del QR (sin cámara, sin red institucional).
 */
@Component({
  selector: 'edu-student-attendance-page',
  imports: [
    BadgeComponent, CheckInDialogComponent, DialogComponent, EmptyStateComponent, IconComponent, LoadingStateComponent, PageHeaderComponent, PaginationComponent,
    RequestDetailDialogComponent, RequestJustificationDialogComponent, SearchInputComponent, SelectComponent, StatCardComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col gap-4 lg:gap-5">
      <edu-page-header title="Mi asistencia">
        <button slot="action" type="button" class="inline-flex h-10 items-center justify-center gap-2 rounded-button bg-primary-strong px-4 text-[13px] font-semibold text-white hover:opacity-90" (click)="checkInOpen.set(true)"><edu-icon [name]="icons.qr" [size]="16" /> Registrar asistencia</button>
      </edu-page-header>

      @if (data.loading() && !data.value()) {
        <edu-loading-state label="Cargando tu asistencia…" />
      } @else if (data.error(); as message) {
        <edu-empty-state title="No se pudo cargar tu asistencia" [description]="message">
          <button type="button" class="rounded-button border border-border px-4 py-2 text-[13px] font-semibold text-ink hover:bg-canvas" (click)="data.reload()">Reintentar</button>
        </edu-empty-state>
      } @else {
        <section class="grid grid-cols-1 gap-[10px] lg:grid-cols-3" aria-label="Indicadores de asistencia">
          <edu-stat-card label="Asistencia global" [value]="pct() === null ? '—' : round(pct()!) + '%'" [icon]="icons.ok" tone="success"><span class="text-success-fg font-semibold">Este periodo</span> · ajustada por justificantes</edu-stat-card>
          <edu-stat-card label="Faltas" [value]="'' + totals().absent" [icon]="icons.absent" tone="warning"><span class="font-semibold text-warning-fg">{{ eligible() }}</span> {{ eligible() === 1 ? 'justificable' : 'justificables' }}</edu-stat-card>
          <edu-stat-card label="Retardos" [value]="'' + totals().late" [icon]="icons.clock" tone="info">{{ lateRecent() }} en los últimos 30 días</edu-stat-card>
        </section>

        <section class="flex min-w-0 flex-col gap-3 rounded-card border border-border bg-surface px-4 py-4 shadow-card-lg" aria-label="Historial de asistencia">
          <div class="flex flex-col gap-2 lg:flex-row lg:items-center" role="search">
            <edu-search-input class="min-w-0 lg:flex-1 lg:max-w-[300px]" label="Buscar registro" placeholder="Buscar…" [value]="query()" (valueChange)="setQuery($event)" />
            <edu-select class="w-full lg:w-[210px]" ariaLabel="Filtrar por materia" [options]="subjectOptions()" [value]="subject()" (valueChange)="setSubject($event)" />
            <edu-select class="w-full lg:w-[170px]" ariaLabel="Filtrar por estado" [options]="statusOptions" [value]="status()" (valueChange)="setStatus($event)" />
          </div>
          @if (filtered().length === 0) {
            <edu-empty-state title="Sin registros" [description]="rows().length ? 'Ningún registro coincide con los filtros.' : 'Aún no tienes registros de asistencia. Si tu profesor abrió una sesión, regístrala con el QR.'" />
          } @else {
            <div role="table" aria-label="Asistencia" class="flex flex-col gap-3 lg:gap-0">
              <div role="row" class="hidden grid-cols-[150px_100px_minmax(0,1fr)_130px_190px] items-center gap-2 border-y border-border bg-canvas px-3 py-3 text-[11px] font-semibold uppercase tracking-[0.5px] text-muted lg:grid">
                <span role="columnheader">Fecha</span><span role="columnheader">Hora</span><span role="columnheader">Materia</span><span role="columnheader">Estado</span><span role="columnheader" class="text-center">Acciones</span>
              </div>
              @for (r of paged(); track r.id) {
                <div role="row" class="flex flex-col gap-3 rounded-card border border-border bg-surface px-4 py-3 shadow-card lg:grid lg:grid-cols-[150px_100px_minmax(0,1fr)_130px_190px] lg:items-center lg:gap-2 lg:rounded-none lg:border-0 lg:border-b lg:px-3 lg:shadow-none">
                  <span role="cell" class="flex items-center justify-between gap-2"><span class="text-[14px] font-bold leading-[normal] text-ink">{{ short(r.session_date) }}</span><span class="lg:hidden"><edu-badge [tone]="view(r.status).tone"><edu-icon [name]="view(r.status).icon" [size]="11" class="mr-1" />{{ view(r.status).label }}</edu-badge></span></span>
                  <span role="cell" class="text-[13px] text-ink"><span class="block text-[10px] font-semibold uppercase tracking-[0.5px] text-muted lg:hidden">Hora</span>{{ time(r) }}</span>
                  <span role="cell" class="text-[13px] text-ink"><span class="block text-[10px] font-semibold uppercase tracking-[0.5px] text-muted lg:hidden">Materia</span>{{ r.subject }}</span>
                  <span role="cell" class="hidden lg:inline"><edu-badge [tone]="view(r.status).tone"><edu-icon [name]="view(r.status).icon" [size]="11" class="mr-1" />{{ view(r.status).label }}</edu-badge></span>
                  <span role="cell" class="flex flex-wrap items-center gap-3 lg:justify-center">
                    <button type="button" class="text-[12px] font-semibold text-primary-strong hover:underline" [attr.aria-label]="'Ver registro del ' + short(r.session_date) + ' de ' + r.subject" (click)="viewRecord(r)">Ver</button>
                    @if (requestOf(r.id); as q) { <button type="button" class="text-[12px] font-semibold text-primary-strong hover:underline" [attr.aria-label]="'Ver solicitud de la falta del ' + short(r.session_date) + ' en ' + r.subject" (click)="viewRequest(q)">Ver solicitud</button> }
                    @if (r.status === 'ABSENT' && canRequest(r.id)) { <button type="button" class="text-[12px] font-semibold text-primary-strong hover:underline" [attr.aria-label]="'Solicitar justificante de la falta del ' + short(r.session_date) + ' en ' + r.subject" (click)="askRequest(r)">Solicitar justificante</button> }
                  </span>
                </div>
              }
            </div>
            <edu-pagination class="rounded-card border border-border bg-surface shadow-card lg:rounded-none lg:border-0 lg:border-t lg:shadow-none" noun="resultados" [total]="filtered().length" [shown]="paged().length" [(page)]="page" [(pageSize)]="pageSize" />
          }
        </section>
      }
    </div>

    <edu-request-justification-dialog [target]="target()" [(open)]="requestOpen" (created)="reload()" (stale)="reload()" />
    <edu-request-detail-dialog [request]="selectedRequest()" [(open)]="requestDetailOpen" />
    <edu-check-in-dialog [(open)]="checkInOpen" (registered)="reload()" />

    <edu-dialog [open]="recordOpen()" (openChange)="recordOpen.set($event)" title="Detalle del registro">
      @if (record(); as r) {
        <dl class="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[13px]">
          <dt class="text-muted">Fecha</dt><dd class="m-0 font-semibold text-ink">{{ long(r.session_date) }}</dd>
          <dt class="text-muted">Materia</dt><dd class="m-0 font-semibold text-ink">{{ r.subject }} · {{ r.group }}</dd>
          <dt class="text-muted">Estado</dt><dd class="m-0"><edu-badge [tone]="view(r.status).tone"><edu-icon [name]="view(r.status).icon" [size]="11" class="mr-1" />{{ view(r.status).label }}</edu-badge></dd>
          <dt class="text-muted">Registrado por</dt><dd class="m-0 text-ink">{{ methods[r.method] }}</dd>
          <dt class="text-muted">Hora de registro</dt><dd class="m-0 text-ink">{{ time(r) === '--' ? 'No aplica (registro generado al cerrar la sesión)' : time(r) }}</dd>
        </dl>
      }
      <div slot="footer"><button type="button" class="inline-flex h-11 w-full items-center justify-center rounded-button border border-border bg-surface px-4 text-[16px] font-semibold text-ink hover:bg-canvas" (click)="recordOpen.set(false)">Cerrar</button></div>
    </edu-dialog>
  `,
})
export class StudentAttendancePage {
  private readonly service = inject(StudentDataService);

  protected readonly icons = { qr: LucideQrCode, ok: LucideUserRoundCheck, absent: LucideUserRoundX, clock: LucideClock };
  protected readonly methods = METHOD_LABEL;
  protected readonly statusOptions: SelectOption[] = [{ value: ALL, label: 'Todos los estados' }, ...STATUSES.map((s) => ({ value: s, label: ATTENDANCE_VIEW[s].label }))];
  protected readonly data = loadable(() => forkJoin({ history: this.service.history(), requests: this.service.requests() }));
  protected readonly query = signal('');
  protected readonly subject = signal(ALL);
  protected readonly status = signal(ALL);
  protected readonly page = signal(1);
  protected readonly pageSize = signal(10);

  protected readonly checkInOpen = signal(false);
  protected readonly requestOpen = signal(false);
  protected readonly target = signal<RequestTarget | null>(null);
  protected readonly requestDetailOpen = signal(false);
  protected readonly selectedRequest = signal<Justification | null>(null);
  protected readonly recordOpen = signal(false);
  protected readonly record = signal<Row | null>(null);

  private readonly requests = computed<readonly Justification[]>(() => this.data.value()?.requests ?? []);
  protected readonly rows = computed<readonly Row[]>(() =>
    (this.data.value()?.history.data ?? [])
      .flatMap((h) => h.records.map((r) => ({ ...r, subject: h.subject.name, group: h.group_code })))
      .sort((a, b) => b.session_date.localeCompare(a.session_date) || b.recorded_at.localeCompare(a.recorded_at)),
  );
  protected readonly subjectOptions = computed<SelectOption[]>(() => [{ value: ALL, label: 'Todas las materias' }, ...[...new Set(this.rows().map((r) => r.subject))].sort().map((s) => ({ value: s, label: s }))]);
  protected readonly filtered = computed(() => {
    const q = this.query().trim().toLowerCase();
    return this.rows().filter((r) => (this.subject() === ALL || r.subject === this.subject()) && (this.status() === ALL || r.status === this.status()) && (!q || r.subject.toLowerCase().includes(q) || ATTENDANCE_VIEW[r.status].label.toLowerCase().includes(q) || r.session_date.includes(q)));
  });
  protected readonly paged = computed(() => {
    const size = this.pageSize();
    const page = Math.min(this.page(), Math.max(1, Math.ceil(this.filtered().length / size)));
    return this.filtered().slice((page - 1) * size, page * size);
  });
  /** Indicadores del contrato: solo sesiones CERRADAS (los de una sesión abierta aún no son definitivos). */
  protected readonly totals = computed(() => (this.data.value()?.history.data ?? []).reduce((t, h) => ({ present: t.present + h.attendance.present, late: t.late + h.attendance.late, absent: t.absent + h.attendance.absent, justified: t.justified + h.attendance.justified }), { present: 0, late: 0, absent: 0, justified: 0 }));
  protected readonly pct = computed(() => attendancePct(this.totals().present, this.totals().late, this.totals().absent));
  protected readonly eligible = computed(() => this.rows().filter((r) => r.status === 'ABSENT' && !hasActiveRequest(r.id, this.requests())).length);
  protected readonly lateRecent = computed(() => {
    const from = addDaysIso(toIsoDate(new Date()), -30);
    return this.rows().filter((r) => r.status === 'LATE' && r.session_date >= from).length;
  });

  protected view = (s: AttendanceStatus) => ATTENDANCE_VIEW[s];
  protected short = formatShortDate;
  protected long = formatLongDate;
  protected round(v: number): number { return Math.round(v); }
  /** Hora local del registro (solo PRESENT/LATE; una falta generada al cerrar o justificada no tiene hora de llegada). */
  protected time(r: StudentAttendanceRecord): string {
    return r.status === 'PRESENT' || r.status === 'LATE' ? new Date(r.recorded_at).toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' }).toLowerCase() : '--';
  }
  protected requestOf(recordId: string): Justification | null {
    return this.requests().filter((j) => j.attendance_record_id === recordId).sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null;
  }

  /** Una falta admite una nueva solicitud si no tiene una abierta o aprobada (las rechazadas permiten volver a solicitar). */
  protected canRequest(recordId: string): boolean {
    return !hasActiveRequest(recordId, this.requests());
  }
  protected setQuery(v: string): void { this.query.set(v); this.page.set(1); }
  protected setSubject(v: string): void { this.subject.set(v); this.page.set(1); }
  protected setStatus(v: string): void { this.status.set(v); this.page.set(1); }
  protected viewRecord(r: Row): void { this.record.set(r); this.recordOpen.set(true); }
  protected viewRequest(j: Justification): void { this.selectedRequest.set(j); this.requestDetailOpen.set(true); }
  protected askRequest(r: Row): void { this.target.set({ recordId: r.id, date: r.session_date, subject: r.subject }); this.requestOpen.set(true); }
  protected reload(): void { this.data.reload(); }
}
