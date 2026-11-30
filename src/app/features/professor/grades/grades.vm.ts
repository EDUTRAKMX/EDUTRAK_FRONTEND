import { GradeCategory } from '../../../shared/models/analytics.model';
import { AssignmentGradeTable, categoryOfScore, parseScore } from '../../../shared/models/grades.model';

export type CellError = 'invalid_score' | 'invalid_score_precision' | 'score_out_of_range' | 'cannot_clear';
export type Estado = 'Acreditada' | 'No acreditada' | 'Atención' | 'Pendiente';

export interface CellVm {
  readonly unitId: string;
  readonly unitNumber: number;
  readonly gradeId: string | null;
  /** Valor actual guardado (o null). */
  readonly saved: number | null;
  /** Texto del campo (borrador o valor guardado). */
  readonly raw: string;
  readonly edited: boolean;
  readonly error: CellError | null;
  /** Valor numérico efectivo (borrador válido o guardado). */
  readonly value: number | null;
  readonly category: GradeCategory | null;
}

export interface RowVm {
  readonly id: string;
  readonly name: string;
  readonly number: string;
  readonly cells: readonly CellVm[];
  /** Promedio SIMULADO de las unidades capturadas (el backend no define promedio final). */
  readonly average: number | null;
  /** Estado SIMULADO (el backend solo define la categoría por unidad). */
  readonly estado: Estado;
}

export const ERROR_TEXT: Readonly<Record<CellError, string>> = {
  invalid_score: 'Ingresa un número',
  invalid_score_precision: 'Máximo 2 decimales',
  score_out_of_range: 'De 0 a 100',
  cannot_clear: 'No se puede borrar',
};

/** Formato del valor: sin ceros sobrantes (89.99, 90, 100). */
export function formatScore(score: number): string {
  return String(score);
}

/**
 * Estado simulado (supuestos documentados en MOCK_DATA_ARCHITECTURE.md): con todas las unidades capturadas, "Acreditada"
 * si ninguna es NA y "No acreditada" si alguna lo es; con unidades pendientes, "Atención" si ya hay una NA y "Pendiente" si no.
 */
export function estadoOf(values: readonly (number | null)[]): Estado {
  const captured = values.filter((v): v is number => v !== null);
  const hasNa = captured.some((v) => categoryOfScore(v) === 'NA');
  if (captured.length === values.length && values.length > 0) return hasNa ? 'No acreditada' : 'Acreditada';
  return hasNa ? 'Atención' : 'Pendiente';
}

export function buildRows(table: AssignmentGradeTable, edits: ReadonlyMap<string, string>): RowVm[] {
  return table.students.map((s) => {
    const cells: CellVm[] = s.units.map((u) => {
      const key = `${s.subject_enrollment_id}|${u.subject_unit_id}`;
      const saved = u.grade?.score ?? null;
      const edited = edits.has(key);
      const raw = edited ? (edits.get(key) as string) : saved === null ? '' : formatScore(saved);
      let error: CellError | null = null;
      let value = saved;
      if (edited) {
        if (raw.trim() === '') {
          error = saved === null ? null : 'cannot_clear';
          value = saved;
        } else {
          const parsed = parseScore(raw);
          if ('error' in parsed) error = parsed.error;
          else value = parsed.score;
        }
      }
      return {
        unitId: u.subject_unit_id, unitNumber: u.unit_number, gradeId: u.grade?.id ?? null, saved, raw, edited, error, value,
        category: value === null ? null : categoryOfScore(value),
      };
    });
    const values = cells.map((c) => c.value);
    const captured = values.filter((v): v is number => v !== null);
    return {
      id: s.subject_enrollment_id,
      name: `${s.student.first_name} ${s.student.last_name}`,
      number: s.student.institutional_number,
      cells,
      average: captured.length ? Math.round((captured.reduce((a, b) => a + b, 0) / captured.length) * 10) / 10 : null,
      estado: estadoOf(values),
    };
  });
}

/** Unidad "en captura": la primera con alguna calificación pendiente. */
export function unitInCapture(table: AssignmentGradeTable): number | null {
  for (const unit of table.units) {
    if (table.students.some((s) => s.units.find((u) => u.subject_unit_id === unit.id)?.grade === null)) return unit.unit_number;
  }
  return null;
}
