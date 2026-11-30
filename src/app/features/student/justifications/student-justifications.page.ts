import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { BadgeComponent } from '../../../shared/components/badge/badge.component';
import { SearchInputComponent } from '../../../shared/components/form/search-input.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { PaginationComponent } from '../../../shared/components/pagination/pagination.component';
import { EmptyStateComponent } from '../../../shared/components/state/empty-state.component';
import { LoadingStateComponent } from '../../../shared/components/state/loading-state.component';
import { Justification } from '../../../shared/models/justification.model';
import { formatShortDate, toIsoDate } from '../../../shared/utils/date-utils';
import { loadable } from '../../../shared/utils/loadable';
import { StudentDataService } from '../student-data.service';
import { REQUEST_VIEW, parseReason, requestCode } from '../student-format';
import { RequestDetailDialogComponent } from './request-detail-dialog.component';

/**
 * Mis justificantes. Desktop: Figma 159:1871. Mobile: Figma 183:11391. Solo las solicitudes PROPIAS, con los 5 estados reales
 * del backend (pendiente de tutor / de profesor, rechazada por tutor / por profesor, justificada). Solo lectura: no hay
 * editar, cancelar ni aprobar. Las solicitudes nuevas se crean desde una falta en Asistencia («Solicitar justificante»).
 */
@Component({
  selector: 'edu-student-justifications-page',
  imports: [BadgeComponent, EmptyStateComponent, LoadingStateComponent, PageHeaderComponent, PaginationComponent, RequestDetailDialogComponent, SearchInputComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col gap-4 lg:gap-5">
      <edu-page-header title="Justificantes" />
      @if (data.loading() && !data.value()) {
        <edu-loading-state label="Cargando tus solicitudes…" />
      } @else if (data.error(); as message) {
        <edu-empty-state title="No se pudieron cargar tus solicitudes" [description]="message">
          <button type="button" class="rounded-button border border-border px-4 py-2 text-[13px] font-semibold text-ink hover:bg-canvas" (click)="data.reload()">Reintentar</button>
        </edu-empty-state>
      } @else {
        <section class="flex min-w-0 flex-col gap-3 rounded-card border border-border bg-surface px-4 py-4 shadow-card-lg" aria-label="Mis solicitudes">
          <edu-search-input class="min-w-0 lg:max-w-[360px]" label="Buscar solicitud" placeholder="Buscar…" [value]="query()" (valueChange)="setQuery($event)" />
          @if (filtered().length === 0) {
            <edu-empty-state title="Sin solicitudes" [description]="query() ? 'Ninguna solicitud coincide con la búsqueda.' : 'Aún no has solicitado justificantes. Puedes hacerlo desde una falta en Asistencia.'" />
          } @else {
            <div role="table" aria-label="Solicitudes de justificantes" class="flex flex-col gap-3 lg:gap-0">
              <div role="row" class="hidden grid-cols-[130px_minmax(0,1fr)_minmax(0,1fr)_190px_150px] items-center gap-2 border-y border-border bg-canvas px-3 py-3 text-[11px] font-semibold uppercase tracking-[0.5px] text-muted lg:grid">
                <span role="columnheader">Fecha</span><span role="columnheader">Materia</span><span role="columnheader">Motivo</span><span role="columnheader">Estado</span><span role="columnheader">Última actualización</span>
              </div>
              @for (j of paged(); track j.id) {
                <button type="button" role="row" class="flex flex-col gap-3 rounded-card border border-border bg-surface px-4 py-3 text-left shadow-card hover:bg-canvas lg:grid lg:grid-cols-[130px_minmax(0,1fr)_minmax(0,1fr)_190px_150px] lg:items-center lg:gap-2 lg:rounded-none lg:border-0 lg:border-b lg:shadow-none" [attr.aria-label]="'Ver justificante ' + code(j) + ' de ' + j.absence.subject.name" (click)="view(j)">
                  <span role="cell" class="flex items-center justify-between gap-2"><span class="text-[14px] font-bold leading-[normal] text-ink">{{ date(j.absence.session_date) }}</span><edu-badge class="lg:hidden" [tone]="views[j.status].tone">{{ views[j.status].label }}</edu-badge></span>
                  <span role="cell" class="text-[13px] text-ink"><span class="block text-[10px] font-semibold uppercase tracking-[0.5px] text-muted lg:hidden">Materia</span>{{ j.absence.subject.name }}</span>
                  <span role="cell" class="text-[13px] text-ink"><span class="block text-[10px] font-semibold uppercase tracking-[0.5px] text-muted lg:hidden">Motivo</span>{{ category(j) }}</span>
                  <span role="cell" class="hidden lg:inline"><edu-badge [tone]="views[j.status].tone">{{ views[j.status].label }}</edu-badge></span>
                  <span role="cell" class="text-[13px] text-ink"><span class="block text-[10px] font-semibold uppercase tracking-[0.5px] text-muted lg:hidden">Última actualización</span>{{ updated(j) }}</span>
                </button>
              }
            </div>
            <edu-pagination class="rounded-card border border-border bg-surface shadow-card lg:rounded-none lg:border-0 lg:border-t lg:shadow-none" noun="resultados" [total]="filtered().length" [shown]="paged().length" [(page)]="page" [(pageSize)]="pageSize" />
          }
        </section>
      }
    </div>
    <edu-request-detail-dialog [request]="selected()" [(open)]="detailOpen" />
  `,
})
export class StudentJustificationsPage {
  private readonly service = inject(StudentDataService);
  protected readonly views = REQUEST_VIEW;
  protected readonly data = loadable(() => this.service.requests());
  protected readonly query = signal('');
  protected readonly page = signal(1);
  protected readonly pageSize = signal(10);
  protected readonly selected = signal<Justification | null>(null);
  protected readonly detailOpen = signal(false);

  protected readonly filtered = computed(() => {
    const q = this.query().trim().toLowerCase();
    return (this.data.value() ?? []).filter((j) => !q || j.absence.subject.name.toLowerCase().includes(q) || parseReason(j.reason).category.toLowerCase().includes(q) || REQUEST_VIEW[j.status].label.toLowerCase().includes(q));
  });
  protected readonly paged = computed(() => {
    const size = this.pageSize();
    const page = Math.min(this.page(), Math.max(1, Math.ceil(this.filtered().length / size)));
    return this.filtered().slice((page - 1) * size, page * size);
  });

  protected date = formatShortDate;
  protected code = requestCode;
  protected category = (j: Justification): string => parseReason(j.reason).category;
  protected updated(j: Justification): string {
    const day = j.updated_at.slice(0, 10);
    if (day !== toIsoDate(new Date())) return formatShortDate(day);
    return `Hoy ${new Date(j.updated_at).toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' }).toLowerCase()}`;
  }
  protected setQuery(v: string): void { this.query.set(v); this.page.set(1); }
  protected view(j: Justification): void { this.selected.set(j); this.detailOpen.set(true); }
}
