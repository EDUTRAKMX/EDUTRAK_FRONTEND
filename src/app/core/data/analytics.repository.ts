import { InjectionToken } from '@angular/core';
import { Observable, forkJoin, map, of, switchMap } from 'rxjs';
import { Paginated } from '../../shared/models/api.model';
import {
  Alert,
  AlertRecalcResult,
  AlertRule,
  AlertStatus,
  GroupAnalytics,
  GroupOverview,
  UncontractedIndicators,
  UncontractedGroupSeries,
  UncontractedStudentIndicator,
} from '../../shared/models/analytics.model';

export interface AlertFilter {
  readonly academic_term_id?: string;
  readonly student_id?: string;
  readonly group_id?: string;
  readonly rule?: AlertRule;
  /** Vacío = sin resolver (OPEN + ACKNOWLEDGED); `ALL` = todos. */
  readonly status?: AlertStatus | 'ALL';
  readonly limit?: number;
  readonly offset?: number;
}

/**
 * Analytics (`/api/analytics/overview|groups/{id}|alerts`). Solo DIRECTOR y TUTOR del grupo.
 * Los porcentajes suman numeradores y denominadores (nunca promedian porcentajes).
 */
export interface AnalyticsRepository {
  overview(filter?: { readonly academic_term_id?: string }): Observable<readonly GroupOverview[]>;
  group(groupId: string): Observable<GroupAnalytics>;
  alerts(filter?: AlertFilter): Observable<Paginated<Alert>>;
  /** `GET /api/analytics/alerts/{id}`. */
  alert(id: string): Observable<Alert>;
  /**
   * `POST /api/analytics/alerts/recalculate`: reevalúa las reglas de UN grupo (opcionalmente un alumno), solo DIRECTOR o el
   * tutor actual del grupo; un periodo cerrado responde 409 `term_closed`. Es la ÚNICA forma de refrescar alertas persistidas.
   */
  recalculateAlerts(groupId: string, studentId?: string): Observable<AlertRecalcResult>;
  /**
   * Indicadores que el backend NO calcula (promedio, variaciones). Solo el mock los resuelve; una
   * implementación HTTP devolverá valores `null` hasta que exista un contrato.
   */
  uncontractedIndicators(termId: string, groupId?: string): Observable<UncontractedIndicators>;
  /** Igual que `uncontractedIndicators`, pero una línea por alumno activo del grupo (solo mock). */
  uncontractedStudentIndicators(groupId: string): Observable<readonly UncontractedStudentIndicator[]>;
  /** Series semanales y promedios por materia de un grupo (solo mock; sin contrato). */
  uncontractedGroupSeries(groupId: string): Observable<UncontractedGroupSeries>;
}

export const ANALYTICS_REPOSITORY = new InjectionToken<AnalyticsRepository>('ANALYTICS_REPOSITORY');

/**
 * El backend pagina las alertas (máximo 200 por página). Lee TODAS las páginas de un filtro para que los conteos de los tableros
 * no queden truncados cuando hay más de 200 alertas (con el mock y la semilla real de reglas sí las hay).
 */
export function listAllAlerts(repo: AnalyticsRepository, filter: Omit<AlertFilter, 'limit' | 'offset'> = {}): Observable<readonly Alert[]> {
  const page = (offset: number) => repo.alerts({ ...filter, limit: 200, offset });
  return page(0).pipe(
    switchMap((first) => {
      const rest = Math.ceil(first.total / 200) - 1;
      return rest <= 0 ? of(first.data) : forkJoin(Array.from({ length: rest }, (_, i) => page((i + 1) * 200))).pipe(map((pages) => [...first.data, ...pages.flatMap((p) => p.data)]));
    }),
  );
}
