import { Tone } from '../../../shared/components/badge/badge.component';
import { AttendanceCountsDto, AttendanceStatus, SessionDetail } from '../../../shared/models/attendance.model';

export type RowStatus = AttendanceStatus | 'PENDING';

export const STATUS_LABEL: Readonly<Record<RowStatus, string>> = {
  PRESENT: 'Presente',
  LATE: 'Retardo',
  ABSENT: 'Falta',
  JUSTIFIED: 'Justificada',
  PENDING: 'Pendiente',
};

export const STATUS_TONE: Readonly<Record<RowStatus, Tone>> = {
  PRESENT: 'success',
  LATE: 'warning',
  ABSENT: 'danger',
  JUSTIFIED: 'info',
  PENDING: 'neutral',
};

/** Clases de los mosaicos de conteo (Figma 127:1723: verde, ámbar, rojo, azul, gris). */
export const TILE_CLASS: Readonly<Record<RowStatus, string>> = {
  PRESENT: 'bg-success-bg text-success-fg',
  LATE: 'bg-warning-bg text-warning-fg',
  ABSENT: 'bg-danger-bg text-danger-fg',
  JUSTIFIED: 'bg-info-bg text-info-fg',
  PENDING: 'bg-neutral-bg text-muted',
};

/** Segmentos de la barra de avance (mismos colores que los mosaicos). */
export const SEGMENT_CLASS: Readonly<Record<RowStatus, string>> = {
  PRESENT: 'bg-primary',
  LATE: 'bg-progress-warning',
  ABSENT: 'bg-danger-fg',
  JUSTIFIED: 'bg-info-fg',
  PENDING: 'bg-neutral-bg',
};

export interface StatusCounts {
  readonly present: number;
  readonly late: number;
  readonly absent: number;
  readonly justified: number;
  readonly pending: number;
  readonly total: number;
}

/** Conteos de una sesión (el servidor devuelve `counts` y `pending`). */
export function countsOfDetail(d: Pick<SessionDetail, 'counts' | 'pending' | 'students'>): StatusCounts {
  const c: AttendanceCountsDto = d.counts;
  return { present: c.present, late: c.late, absent: c.absent, justified: c.justified, pending: d.pending, total: d.students.length };
}

export function rowStatusOf(record: { status: AttendanceStatus } | null): RowStatus {
  return record ? record.status : 'PENDING';
}

/** "x de y registrados". */
export function registered(c: StatusCounts): number {
  return c.total - c.pending;
}
