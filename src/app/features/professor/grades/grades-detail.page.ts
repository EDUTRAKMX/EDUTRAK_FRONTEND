import { APP_ENV } from '../../../core/config/app-config';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideChevronDown, LucideChevronLeft, LucideDownload, LucideInfo } from '../../../shared/icons/lucide-icons';
import { concatMap, forkJoin, from, toArray } from 'rxjs';
import { initialsOf } from '../../../core/auth/profile';
import { ApiError } from '../../../core/data/api-error';
import { GRADES_REPOSITORY } from '../../../core/data/grades.repository';
import { AvatarComponent } from '../../../shared/components/avatar/avatar.component';
import { BadgeComponent, Tone } from '../../../shared/components/badge/badge.component';
import { SearchInputComponent } from '../../../shared/components/form/search-input.component';
import { IconComponent } from '../../../shared/components/icon/icon.component';
import { PaginationComponent } from '../../../shared/components/pagination/pagination.component';
import { EmptyStateComponent } from '../../../shared/components/state/empty-state.component';
import { LoadingStateComponent } from '../../../shared/components/state/loading-state.component';
import { ToastService } from '../../../shared/components/toast/toast.service';
import { GradeCategory } from '../../../shared/models/analytics.model';
import { AssignmentGradeTable } from '../../../shared/models/grades.model';
import { downloadCsv } from '../../../shared/utils/csv';
import { ProfessorAssignmentsService } from '../professor-assignments.service';
import { AssignmentCardVm } from '../groups/professor-groups.vm';
import { CellVm, ERROR_TEXT, Estado, RowVm, buildRows, unitInCapture } from './grades.vm';

const ESTADO_TONE: Record<Estado, Tone> = { Acreditada: 'success', 'No acreditada': 'danger', Atención: 'warning', Pendiente: 'neutral' };
const CATEGORY_TONE: Record<GradeCategory, string> = { NA: 'text-danger-fg', SA: 'text-warning-fg', DE: 'text-info-fg', AU: 'text-success-fg' };
const SAVE_ERROR: Record<string, string> = {
  grade_exists: 'Ya existía una calificación para esa unidad; se corrige con edición.',
  term_closed: 'El periodo está cerrado: ya no admite cambios.',
  forbidden: 'Solo el docente responsable puede capturar calificaciones.',
  score_out_of_range: 'Una calificación está fuera del rango de 0 a 100.',
  invalid_score_precision: 'Una calificación tiene más de dos decimales.',
  invalid_score: 'Una calificación no es válida.',
};

/**
 * Calificaciones de una materia. Desktop: Figma 131:4330. Mobile: Figma 176:904. Captura por unidad con las reglas del
 * backend: 0–100 con hasta 2 decimales, sin redondeo; categorías NA (<80), SA, DE, AU (=100) que calcula el servidor;
 * alta única por unidad (POST) y corrección (PATCH). Una unidad sin calificar es "—", nunca 0.
 *
 * DISCREPANCIAS: Figma usa escala 0–10, el backend 0–100. "Promedio" y "Estado" (Acreditada, No acreditada, Atención, Pendiente)
 * NO tienen contrato: son indicadores SIMULADOS calculados en la interfaz y rotulados como tales.
 * Solo el docente responsable de la asignación captura (el mock responde 403 a cualquier otro).
 */
@Component({
  selector: 'edu-grades-detail-page',
  imports: [AvatarComponent, BadgeComponent, EmptyStateComponent, IconComponent, LoadingStateComponent, PaginationComponent, RouterLink, SearchInputComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (loading() && !table()) {
      <edu-loading-state label="Cargando calificaciones…" />
    } @else if (error(); as e) {
      <edu-empty-state [title]="e === 'forbidden' ? 'Sin acceso a esta materia' : 'No se pudieron cargar las calificaciones'" [description]="e === 'forbidden' ? 'Solo puedes ver las materias que tienes asignadas.' : 'Vuelve a Calificaciones o inténtalo de nuevo.'">
        <a routerLink="/profesor/calificaciones" class="rounded-button border border-border px-4 py-2 text-[13px] font-semibold text-ink hover:bg-canvas">Volver a Calificaciones</a>
      </edu-empty-state>
    } @else if (table(); as t) {
      <div class="flex flex-col gap-4 lg:gap-5">
        <header class="flex items-start gap-3">
          <a routerLink="/profesor/calificaciones" class="mt-1 flex size-8 shrink-0 items-center justify-center rounded-full text-ink hover:bg-canvas lg:hidden" aria-label="Volver a Calificaciones"><edu-icon [name]="icons.back" [size]="22" /></a>
          <div class="flex min-w-0 flex-1 flex-col gap-1">
            <h1 class="m-0 text-[22px] font-bold leading-[normal] text-ink lg:text-[28px]">{{ t.subject.name }} · {{ t.group_code }}</h1>
            <div class="flex flex-wrap gap-1">
              <span class="rounded-full bg-success-bg px-2 py-[3px] text-[10px] font-bold uppercase leading-[normal] text-success-fg">{{ unit() ? 'Unidad ' + unit() : 'Todas capturadas' }}</span>
              <span class="rounded-full bg-info-bg px-2 py-[3px] text-[10px] font-bold uppercase leading-[normal] text-info-fg">{{ t.students.length }} alumnos</span>
            </div>
          </div>
          @if (editable()) { <button type="button" class="hidden h-10 shrink-0 items-center rounded-button bg-primary-strong px-4 text-[13px] font-semibold text-white hover:opacity-90 disabled:opacity-50 lg:inline-flex" [disabled]="!canSave()" (click)="save()">Guardar cambios{{ dirtyCount() ? ' (' + dirtyCount() + ')' : '' }}</button> }
        </header>

        <aside class="flex gap-3 rounded-card border border-border bg-surface px-4 py-3 shadow-card" role="note">
          <span class="flex size-8 shrink-0 items-center justify-center rounded-control bg-info-bg text-info-fg"><edu-icon [name]="icons.info" [size]="18" /></span>
          <div class="flex flex-col gap-[2px]"><p class="m-0 text-[14px] font-bold leading-[normal] text-ink">Reglas académicas</p><p class="m-0 text-[12px] leading-5 text-muted">Las calificaciones van de 0 a 100 con hasta dos decimales y se clasifican como NA (menor que 80), SA (80 a 89.99), DE (90 a 99.99) y AU (100). Una unidad sin captura se muestra como «—». Las correcciones quedan registradas en auditoría.</p></div>
        </aside>

        <section class="flex min-w-0 flex-col gap-3 rounded-card border border-border bg-surface px-4 py-4 shadow-card-lg" aria-label="Calificaciones por alumno">
          <div class="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
            <edu-search-input class="min-w-0 flex-1 lg:max-w-[360px]" label="Buscar alumno" placeholder="Buscar por matrícula o nombre…" [value]="query()" (valueChange)="setQuery($event)" />
            <div class="flex gap-2">
              <button type="button" class="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-button border border-border bg-surface px-4 text-[13px] font-semibold text-ink hover:bg-canvas lg:flex-none" (click)="download()"><edu-icon [name]="icons.download" [size]="16" /> Descargar lista</button>
              @if (editable()) { <button type="button" class="h-10 flex-1 rounded-button bg-primary-strong px-4 text-[13px] font-semibold text-white hover:opacity-90 disabled:opacity-50 lg:hidden" [disabled]="!canSave()" (click)="save()">Guardar cambios{{ dirtyCount() ? ' (' + dirtyCount() + ')' : '' }}</button> }
            </div>
          </div>

          @if (filtered().length === 0) {
            <edu-empty-state title="Sin alumnos" description="Ningún alumno coincide con la búsqueda." />
          } @else {
            <div role="table" aria-label="Calificaciones" class="flex flex-col">
              <div role="row" class="hidden grid-cols-[minmax(0,1fr)_repeat(3,76px)_88px_120px_36px] items-center gap-2 border-y border-border bg-canvas px-3 py-3 text-[11px] font-semibold uppercase tracking-[0.5px] text-muted lg:grid">
                <span role="columnheader">Alumn&#64;</span>
                @for (u of t.units; track u.id) { <span role="columnheader" class="text-center">U{{ u.unit_number }}</span> }
                <span role="columnheader" class="text-center" title="Indicador simulado">Promedio</span>
                <span role="columnheader" title="Indicador simulado">Estado</span>
                <span role="columnheader"><span class="sr-only">Detalle</span></span>
              </div>
              @for (r of paged(); track r.id) {
                <div role="row" class="flex flex-col gap-2 border-b border-border px-1 py-3 last:border-b-0 lg:grid lg:grid-cols-[minmax(0,1fr)_repeat(3,76px)_88px_120px_36px] lg:items-start lg:gap-2 lg:px-3">
                  <span role="cell" class="flex min-w-0 items-center gap-3">
                    <edu-avatar [initials]="initials(r.name)" [size]="32" [textSize]="13" />
                    <span class="flex min-w-0 flex-1 flex-col"><span class="truncate text-[14px] font-bold leading-[normal] text-ink">{{ r.name }}</span><span class="text-[11px] leading-[normal] text-muted">{{ r.number }}</span></span>
                    <edu-badge class="lg:hidden" [tone]="tone[r.estado]">{{ r.estado }}</edu-badge>
                  </span>
                  <div class="grid grid-cols-4 gap-2 lg:contents">
                    @for (c of r.cells; track c.unitId) {
                      <div role="cell" class="flex flex-col items-center gap-[2px]">
                        <span class="text-[10px] font-semibold uppercase leading-[normal] text-muted lg:hidden">U{{ c.unitNumber }}</span>
                        <input
                          type="text" inputmode="decimal" autocomplete="off" placeholder="—"
                          class="h-9 w-full max-w-[72px] rounded-control border bg-surface px-1 text-center text-[14px] font-semibold text-ink placeholder:text-muted disabled:bg-canvas"
                          [class]="c.error ? 'border-danger-fg' : c.edited ? 'border-primary' : 'border-border'"
                          [value]="c.raw" [disabled]="!editable()"
                          [attr.aria-label]="'Calificación de ' + r.name + ' en la unidad ' + c.unitNumber"
                          [attr.aria-invalid]="c.error ? 'true' : null"
                          [attr.aria-describedby]="c.error ? errId(r, c) : null"
                          (input)="edit(r, c, $any($event.target).value)"
                        />
                        @if (c.error; as err) { <span [id]="errId(r, c)" class="text-center text-[10px] leading-[normal] text-danger-fg" role="alert">{{ errorText[err] }}</span> }
                        @else if (c.category; as cat) { <span class="text-[10px] font-bold leading-[normal]" [class]="catTone[cat]" [attr.aria-label]="'Categoría ' + cat">{{ cat }}</span> }
                      </div>
                    }
                    <div role="cell" class="flex flex-col items-center gap-[2px] lg:justify-center lg:pt-2">
                      <span class="text-[10px] font-semibold uppercase leading-[normal] text-muted lg:hidden">Prom.</span>
                      <span class="text-[14px] font-bold leading-[normal] text-ink" [attr.title]="'Indicador simulado'">{{ derived && r.average !== null ? r.average : '—' }}</span>
                    </div>
                  </div>
                  <span role="cell" class="hidden pt-2 lg:inline">@if (derived) { <edu-badge [tone]="tone[r.estado]">{{ r.estado }}</edu-badge> } @else { <span class="text-muted" title="Sin definición institucional">—</span> }</span>
                  <span role="cell" class="hidden justify-end pt-1 lg:flex"><button type="button" class="flex size-8 items-center justify-center rounded-full text-ink hover:bg-canvas" [attr.aria-expanded]="expanded() === r.id" [attr.aria-label]="'Detalle de ' + r.name" (click)="toggle(r.id)"><edu-icon [name]="icons.chevron" [size]="18" [class]="expanded() === r.id ? 'rotate-180' : ''" /></button></span>
                  @if (expanded() === r.id) {
                    <p class="m-0 rounded-panel bg-canvas px-3 py-2 text-[12px] leading-5 text-muted lg:col-span-full">
                      @for (c of r.cells; track c.unitId) { <span class="mr-4 inline-block">Unidad {{ c.unitNumber }}: <strong class="text-ink">{{ c.value === null ? 'sin captura' : c.value }}</strong>{{ c.category ? ' (' + c.category + ')' : '' }}</span> }
                    </p>
                  }
                </div>
              }
            </div>
            <edu-pagination class="border-t border-border" noun="alumnos" [total]="filtered().length" [shown]="paged().length" [(page)]="page" [(pageSize)]="pageSize" />
            <p class="m-0 text-[11px] leading-4 text-muted">@if (derived) { Promedio y estado son indicadores simulados: el backend solo define la categoría por unidad (NA, SA, DE, AU). } @else { El promedio y el estado no están definidos institucionalmente: solo se muestra la categoría por unidad (NA, SA, DE, AU) que calcula el backend. }</p>
          }
        </section>
      </div>
    }
  `,
})
export class GradesDetailPage {
  /** `:assignmentId` de la ruta (component input binding). */
  readonly assignmentId = input.required<string>();

  private readonly repo = inject(GRADES_REPOSITORY);
  private readonly assignments = inject(ProfessorAssignmentsService);
  private readonly toast = inject(ToastService);

  protected readonly icons = { back: LucideChevronLeft, info: LucideInfo, download: LucideDownload, chevron: LucideChevronDown };
  protected readonly tone = ESTADO_TONE;
  protected readonly catTone = CATEGORY_TONE;
  protected readonly errorText = ERROR_TEXT;

  protected readonly table = signal<AssignmentGradeTable | null>(null);
  private readonly card = signal<AssignmentCardVm | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<'forbidden' | 'failed' | null>(null);
  protected readonly edits = signal<ReadonlyMap<string, string>>(new Map());
  protected readonly saving = signal(false);
  protected readonly query = signal('');
  protected readonly page = signal(1);
  protected readonly pageSize = signal(10);
  protected readonly expanded = signal<string | null>(null);

  /** Promedio/estado derivados en el navegador: solo en la demostración. */
  protected readonly derived = inject(APP_ENV).dataSource !== 'http';
  protected readonly editable = computed(() => this.card()?.termActive ?? true);
  protected readonly unit = computed(() => (this.table() ? unitInCapture(this.table() as AssignmentGradeTable) : null));
  protected readonly rows = computed<RowVm[]>(() => (this.table() ? buildRows(this.table() as AssignmentGradeTable, this.edits()) : []));
  protected readonly filtered = computed(() => {
    const q = this.query().trim().toLowerCase();
    return this.rows().filter((r) => !q || r.name.toLowerCase().includes(q) || r.number.includes(q));
  });
  protected readonly paged = computed(() => {
    const size = this.pageSize();
    const page = Math.min(this.page(), Math.max(1, Math.ceil(this.filtered().length / size)));
    return this.filtered().slice((page - 1) * size, page * size);
  });
  /** Cambios que realmente difieren de lo guardado y son válidos. */
  protected readonly dirty = computed(() =>
    this.rows().flatMap((r) => r.cells.filter((c) => c.edited && !c.error && c.value !== null && c.value !== c.saved).map((c) => ({ row: r, cell: c }))),
  );
  protected readonly dirtyCount = computed(() => this.dirty().length);
  protected readonly hasErrors = computed(() => this.rows().some((r) => r.cells.some((c) => c.error)));
  protected readonly canSave = computed(() => !this.saving() && this.dirtyCount() > 0 && !this.hasErrors());

  constructor() {
    effect(() => {
      const id = this.assignmentId();
      untracked(() => {
        this.edits.set(new Map());
        this.load(false);
      });
    });
  }

  private load(silent: boolean): void {
    if (!silent) {
      this.loading.set(true);
      this.error.set(null);
    }
    forkJoin({ table: this.repo.assignmentTable(this.assignmentId()), cards: this.assignments.cards() }).subscribe({
      next: ({ table, cards }) => {
        this.table.set(table);
        this.card.set(cards.cards.find((c) => c.id === this.assignmentId()) ?? null);
        this.loading.set(false);
      },
      error: (e: unknown) => {
        this.loading.set(false);
        this.error.set(e instanceof ApiError && (e.status === 403 || e.status === 404) ? 'forbidden' : 'failed');
      },
    });
  }

  protected initials(name: string): string {
    return initialsOf(name);
  }
  protected errId(r: RowVm, c: CellVm): string {
    return `err-${r.id}-${c.unitId}`;
  }
  protected toggle(id: string): void {
    this.expanded.set(this.expanded() === id ? null : id);
  }
  protected setQuery(v: string): void {
    this.query.set(v);
    this.page.set(1);
  }

  protected edit(r: RowVm, c: CellVm, raw: string): void {
    const key = `${r.id}|${c.unitId}`;
    const next = new Map(this.edits());
    const savedText = c.saved === null ? '' : String(c.saved);
    if (raw === savedText) next.delete(key);
    else next.set(key, raw);
    this.edits.set(next);
  }

  protected save(): void {
    const changes = this.dirty();
    if (!this.canSave()) return;
    this.saving.set(true);
    const failed: string[] = [];
    from(changes).pipe(
      concatMap(({ row, cell }) =>
        (cell.gradeId ? this.repo.correct(cell.gradeId, cell.value as number) : this.repo.capture({ subject_enrollment_id: row.id, subject_unit_id: cell.unitId, score: cell.value as number })),
      ),
      toArray(),
    ).subscribe({
      next: (res) => {
        this.saving.set(false);
        this.edits.set(new Map());
        this.load(true);
        this.toast.success('Calificaciones guardadas', `${res.length} ${res.length === 1 ? 'cambio aplicado' : 'cambios aplicados'}.`);
      },
      error: (e: unknown) => {
        this.saving.set(false);
        this.load(true);
        this.toast.error('No se pudo guardar', e instanceof ApiError ? (SAVE_ERROR[e.code] ?? 'Inténtalo de nuevo.') : 'Inténtalo de nuevo.');
        void failed;
      },
    });
  }

  /** CSV con los valores guardados y el borrador válido, generado en el navegador. */
  protected download(): void {
    const t = this.table();
    if (!t) return;
    const extra = this.derived ? ['Promedio (simulado)', 'Estado (simulado)'] : [];
    const rows = [
      ['Matrícula', 'Nombre', ...t.units.map((u) => `U${u.unit_number}`), ...extra],
      ...this.filtered().map((r) => [r.number, r.name, ...r.cells.map((c) => (c.value === null ? '' : String(c.value))), ...(this.derived ? [r.average === null ? '' : String(r.average), r.estado] : [])]),
    ];
    downloadCsv(`calificaciones-${t.group_code}.csv`, rows);
    this.toast.info('Lista descargada', `Se exportaron ${this.filtered().length} alumnos.`);
  }
}
