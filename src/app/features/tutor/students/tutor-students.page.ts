import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideChevronRight, LucideDownload } from '../../../shared/icons/lucide-icons';
import { AvatarComponent } from '../../../shared/components/avatar/avatar.component';
import { SearchInputComponent } from '../../../shared/components/form/search-input.component';
import { SelectComponent, SelectOption } from '../../../shared/components/form/select-field.component';
import { IconComponent } from '../../../shared/components/icon/icon.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { PaginationComponent } from '../../../shared/components/pagination/pagination.component';
import { EmptyStateComponent } from '../../../shared/components/state/empty-state.component';
import { LoadingStateComponent } from '../../../shared/components/state/loading-state.component';
import { ToastService } from '../../../shared/components/toast/toast.service';
import { downloadCsv } from '../../../shared/utils/csv';
import { formatShortDate, toIsoDate } from '../../../shared/utils/date-utils';
import { loadable } from '../../../shared/utils/loadable';
import { RosterRow, TutorDataService } from '../tutor-data.service';
import { avgText, fullName, initialsOfPerson, pctText } from '../tutor-format';

type SortKey = 'name' | 'attendance' | 'average' | 'alerts';
const ALL = 'ALL';
const nameOf = (r: RosterRow): string => fullName(r.student);

/**
 * Mis alumnos. Desktop: Figma 183:12840. Mobile: Figma 201:2825 (tarjetas con Asistencia, Promedio y Alertas). Solo los
 * alumnos activos de los grupos que el tutor tutora AHORA (Tutoring). Asistencia y alertas son del contrato (Analytics);
 * el promedio es un indicador SIMULADO. «Seguimiento» muestra la próxima revisión (extensión demostrativa).
 */
@Component({
  selector: 'edu-tutor-students-page',
  imports: [AvatarComponent, EmptyStateComponent, IconComponent, LoadingStateComponent, PageHeaderComponent, PaginationComponent, RouterLink, SearchInputComponent, SelectComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col gap-4 lg:gap-5">
      <edu-page-header title="Mis alumnos" />
      @if (data.loading() && !data.value()) {
        <edu-loading-state label="Cargando tus alumnos…" />
      } @else if (data.error(); as message) {
        <edu-empty-state title="No se pudieron cargar tus alumnos" [description]="message">
          <button type="button" class="rounded-button border border-border px-4 py-2 text-[13px] font-semibold text-ink hover:bg-canvas" (click)="data.reload()">Reintentar</button>
        </edu-empty-state>
      } @else if (rows().length === 0) {
        <edu-empty-state title="Sin grupos asignados" description="Aún no tienes grupos tutorados en el periodo vigente." />
      } @else {
        <section class="flex min-w-0 flex-col gap-3 lg:rounded-card lg:border lg:border-border lg:bg-surface lg:p-4 lg:shadow-card-lg" aria-label="Listado de alumnos">
          <div class="flex flex-col gap-2 lg:flex-row lg:items-center" role="search">
            <edu-search-input class="min-w-0 lg:flex-1 lg:max-w-[360px]" label="Buscar alumno" placeholder="Buscar por matrícula o nombre…" [value]="query()" (valueChange)="setQuery($event)" />
            @if (groupOptions().length > 2) { <edu-select class="w-full lg:w-[170px]" ariaLabel="Filtrar por grupo" [options]="groupOptions()" [value]="group()" (valueChange)="setGroup($event)" /> }
            <label class="inline-flex h-10 cursor-pointer items-center gap-2 rounded-button border border-border bg-surface px-3 text-[13px] text-ink">
              <input type="checkbox" class="size-4 accent-primary" [checked]="onlyAlerts()" (change)="setOnlyAlerts($any($event.target).checked)" /> Solo con alertas
            </label>
            <button type="button" class="inline-flex h-10 items-center justify-center gap-2 self-start rounded-button border border-border bg-surface px-4 text-[13px] font-semibold text-ink hover:bg-canvas lg:ml-auto" (click)="download()"><edu-icon [name]="icons.download" [size]="16" /> Descargar lista</button>
          </div>

          @if (filtered().length === 0) {
            <edu-empty-state title="Sin resultados" description="Ningún alumno coincide con los filtros." />
          } @else {
            <div role="table" aria-label="Alumnos tutorados" class="flex flex-col gap-3 lg:gap-0">
              <div role="row" class="hidden grid-cols-[minmax(0,1fr)_110px_90px_90px_80px_130px_32px] items-center gap-2 border-y border-border bg-canvas px-3 py-3 text-[11px] font-semibold uppercase tracking-[0.5px] text-muted lg:grid">
                <button type="button" role="columnheader" class="text-left uppercase" [attr.aria-sort]="ariaSort('name')" (click)="sortBy('name')">Alumn&#64;{{ arrow('name') }}</button>
                <span role="columnheader">Matrícula</span>
                <button type="button" role="columnheader" class="text-left uppercase" [attr.aria-sort]="ariaSort('attendance')" (click)="sortBy('attendance')">Asistencia{{ arrow('attendance') }}</button>
                <button type="button" role="columnheader" class="text-left uppercase" [attr.aria-sort]="ariaSort('average')" (click)="sortBy('average')">Promedio{{ arrow('average') }}</button>
                <button type="button" role="columnheader" class="text-left uppercase" [attr.aria-sort]="ariaSort('alerts')" (click)="sortBy('alerts')">Alertas{{ arrow('alerts') }}</button>
                <span role="columnheader">Seguimiento</span>
                <span role="columnheader"><span class="sr-only">Ver detalle</span></span>
              </div>
              @for (r of paged(); track r.student.id + r.groupId) {
                <a role="row" [routerLink]="['/tutor/alumnos', r.student.id]" [queryParams]="{ grupo: r.groupId }" [attr.aria-label]="'Ver detalle de ' + name(r)"
                   class="flex flex-col gap-3 rounded-card border border-border bg-surface px-4 py-3 shadow-card hover:bg-canvas lg:grid lg:grid-cols-[minmax(0,1fr)_110px_90px_90px_80px_130px_32px] lg:items-center lg:gap-2 lg:rounded-none lg:border-0 lg:border-b lg:px-3 lg:shadow-none">
                  <span role="cell" class="flex min-w-0 items-center gap-3">
                    <edu-avatar [initials]="initials(r)" [size]="32" [textSize]="13" />
                    <span class="flex min-w-0 flex-1 flex-col"><span class="truncate text-[14px] font-bold leading-[normal] text-ink">{{ name(r) }}</span><span class="text-[11px] leading-[normal] text-muted lg:hidden">{{ r.student.institutional_number }}</span></span>
                    <span class="rounded-full px-[9px] py-[3px] text-[10px] font-semibold uppercase leading-[normal] lg:hidden" [class]="reviewTone(r)">{{ review(r) }}</span>
                    <edu-icon [name]="icons.chevron" [size]="18" class="text-ink lg:hidden" />
                  </span>
                  <span role="cell" class="hidden text-[13px] text-ink lg:inline">{{ r.student.institutional_number }}</span>
                  <span role="cell" class="grid grid-cols-3 gap-2 text-center lg:contents">
                    <span class="flex flex-col items-center gap-[2px] lg:items-start"><span class="text-[10px] font-semibold uppercase tracking-[0.5px] text-muted lg:hidden">Asistencia</span><span class="text-[14px] font-bold text-ink lg:text-[13px] lg:font-normal" title="Asistencia ajustada por justificantes">{{ pct(r.attendancePct) }}</span></span>
                    <span class="flex flex-col items-center gap-[2px] lg:items-start"><span class="text-[10px] font-semibold uppercase tracking-[0.5px] text-muted lg:hidden">Promedio</span><span class="text-[14px] font-bold text-ink lg:text-[13px] lg:font-normal" title="Indicador simulado">{{ avg(r.average) }}</span></span>
                    <span class="flex flex-col items-center gap-[2px] lg:items-start"><span class="text-[10px] font-semibold uppercase tracking-[0.5px] text-muted lg:hidden">Alertas</span><span class="text-[14px] font-bold lg:text-[13px] lg:font-normal" [class]="r.openAlerts ? 'text-danger-fg' : 'text-ink'">{{ r.openAlerts }}</span></span>
                  </span>
                  <span role="cell" class="hidden lg:inline"><span class="rounded-full px-[9px] py-[3px] text-[10px] font-semibold uppercase leading-[normal]" [class]="reviewTone(r)">{{ review(r) }}</span></span>
                  <span role="cell" class="hidden justify-end lg:flex"><edu-icon [name]="icons.chevron" [size]="18" class="text-ink" /></span>
                </a>
              }
            </div>
            <edu-pagination class="rounded-card border border-border bg-surface shadow-card lg:rounded-none lg:border-0 lg:border-t lg:shadow-none" noun="alumnos" [total]="filtered().length" [shown]="paged().length" [(page)]="page" [(pageSize)]="pageSize" />
          }
        </section>
      }
    </div>
  `,
})
export class TutorStudentsPage {
  private readonly service = inject(TutorDataService);
  private readonly toast = inject(ToastService);

  protected readonly icons = { chevron: LucideChevronRight, download: LucideDownload };
  protected readonly data = loadable(() => this.service.roster());
  protected readonly query = signal('');
  protected readonly group = signal(ALL);
  protected readonly onlyAlerts = signal(false);
  protected readonly sort = signal<{ key: SortKey; dir: 1 | -1 }>({ key: 'name', dir: 1 });
  protected readonly page = signal(1);
  protected readonly pageSize = signal(10);

  /** Solo el periodo vigente (los periodos cerrados no se gestionan desde esta pantalla). */
  protected readonly rows = computed<readonly RosterRow[]>(() => (this.data.value()?.rows ?? []).filter((r) => r.termActive));
  protected readonly groupOptions = computed<SelectOption[]>(() => [
    { value: ALL, label: 'Todos los grupos' },
    ...(this.data.value()?.groups ?? []).filter((g) => g.termActive).map((g) => ({ value: g.id, label: `Grupo ${g.code}` })),
  ]);

  protected readonly filtered = computed(() => {
    const q = this.query().trim().toLowerCase();
    const { key, dir } = this.sort();
    const value = (r: RosterRow): number | string => (key === 'name' ? nameOf(r).toLowerCase() : key === 'attendance' ? (r.attendancePct ?? -1) : key === 'average' ? (r.average ?? -1) : r.openAlerts);
    return this.rows()
      .filter((r) => (this.group() === ALL || r.groupId === this.group()) && (!this.onlyAlerts() || r.openAlerts > 0) && (!q || nameOf(r).toLowerCase().includes(q) || r.student.institutional_number.includes(q)))
      .sort((a, b) => (value(a) < value(b) ? -dir : value(a) > value(b) ? dir : 0));
  });
  protected readonly paged = computed(() => {
    const size = this.pageSize();
    const page = Math.min(this.page(), Math.max(1, Math.ceil(this.filtered().length / size)));
    return this.filtered().slice((page - 1) * size, page * size);
  });

  protected name = nameOf;
  protected initials = (r: RosterRow): string => initialsOfPerson(r.student);
  protected pct = pctText;
  protected avg = avgText;

  protected setQuery(v: string): void { this.query.set(v); this.page.set(1); }
  protected setGroup(v: string): void { this.group.set(v); this.page.set(1); }
  protected setOnlyAlerts(v: boolean): void { this.onlyAlerts.set(v); this.page.set(1); }
  protected sortBy(key: SortKey): void {
    const cur = this.sort();
    this.sort.set({ key, dir: cur.key === key ? (cur.dir === 1 ? -1 : 1) : key === 'name' ? 1 : -1 });
  }
  protected arrow(key: SortKey): string { const s = this.sort(); return s.key === key ? (s.dir === 1 ? ' ↑' : ' ↓') : ''; }
  protected ariaSort(key: SortKey): string | null { const s = this.sort(); return s.key === key ? (s.dir === 1 ? 'ascending' : 'descending') : null; }

  /** «Seguimiento»: próxima revisión programada (vencida si ya pasó) o «Sin pendiente». */
  protected review(r: RosterRow): string {
    return r.nextReview ? formatShortDate(r.nextReview) : 'Sin pendiente';
  }
  protected reviewTone(r: RosterRow): string {
    if (!r.nextReview) return 'bg-neutral-bg text-muted';
    return r.nextReview < toIsoDate(new Date()) ? 'bg-warning-bg text-warning-fg' : 'bg-success-bg text-success-fg';
  }

  protected download(): void {
    const rows = [
      ['Matrícula', 'Nombre', 'Grupo', 'Asistencia ajustada (%)', 'Promedio (simulado)', 'Alertas abiertas', 'Seguimientos', 'Último seguimiento'],
      ...this.filtered().map((r) => [r.student.institutional_number, nameOf(r), r.groupCode, r.attendancePct === null ? '' : String(r.attendancePct), r.average === null ? '' : String(r.average), String(r.openAlerts), String(r.followUps), r.lastFollowUp ?? '']),
    ];
    downloadCsv('mis-alumnos.csv', rows);
    this.toast.info('Lista descargada', `Se exportaron ${this.filtered().length} alumnos.`);
  }
}
