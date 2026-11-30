import { Alert, AlertRule, AlertStatus } from '../models/analytics.model';

/**
 * Presentación de las alertas de riesgo académico. El backend entrega `rule`, `message` (ya cita las cifras y el umbral) y
 * `evidence`; NO define severidad. La «severidad» de Figma se muestra como INDICADOR SIMULADO derivado de la evidencia
 * con umbrales de la interfaz (ver docs/MOCK_DATA_ARCHITECTURE.md), nunca como dato del contrato.
 */
export type Severity = 'Alta' | 'Media' | 'Baja';

export const RULE_TITLE: Readonly<Record<AlertRule, string>> = {
  GRADE_NA_UNIT: 'Calificación NA',
  UNJUSTIFIED_ABSENCES: 'Faltas sin justificar',
  ATTENDANCE_DROP: 'Descenso de asistencia',
  PENDING_JUSTIFICATIONS: 'Justificantes pendientes',
};

export const STATUS_LABEL: Readonly<Record<AlertStatus, string>> = { OPEN: 'Abierta', ACKNOWLEDGED: 'En atención', RESOLVED: 'Resuelta' };

const num = (v: unknown): number => (typeof v === 'number' ? v : Number.parseFloat(String(v)));

/** Severidad SIMULADA (no existe en el backend). */
export function severityOf(a: Alert): Severity {
  const e = a.evidence;
  switch (a.rule) {
    case 'GRADE_NA_UNIT': return num(e['score']) < 60 ? 'Alta' : 'Media';
    case 'UNJUSTIFIED_ABSENCES': return num(e['unjustified_absences']) >= num(e['threshold']) + 2 ? 'Alta' : 'Media';
    case 'ATTENDANCE_DROP': return num(e['drop_points']) >= 30 ? 'Alta' : 'Media';
    default: return 'Baja';
  }
}

/** Evidencia resumida de la tabla («94% → 88%», «3 faltas»). */
export function evidenceSummary(a: Alert): string {
  const e = a.evidence;
  switch (a.rule) {
    case 'GRADE_NA_UNIT': return `${num(e['score']).toFixed(2)} · U${String(e['unit_number'])}`;
    case 'UNJUSTIFIED_ABSENCES': return `${String(e['unjustified_absences'])} faltas`;
    case 'ATTENDANCE_DROP': return `${Math.round(num(e['previous_pct']))}% → ${Math.round(num(e['recent_pct']))}%`;
    default: { const n = num(e['pending_tutor']) + num(e['pending_teacher']); return `${n} ${n === 1 ? 'solicitud' : 'solicitudes'}`; }
  }
}

/** Texto corto de «Casos que requieren revisión». */
export function caseLabel(a: Alert): string {
  const e = a.evidence;
  switch (a.rule) {
    case 'GRADE_NA_UNIT': return 'Descenso académico';
    case 'UNJUSTIFIED_ABSENCES': return `${String(e['unjustified_absences'])} faltas`;
    case 'ATTENDANCE_DROP': return `Asistencia ${Math.round(num(e['recent_pct']))}%`;
    default: return 'Justificantes pendientes';
  }
}

export const SEVERITY_TONE: Readonly<Record<Severity, 'danger' | 'warning' | 'neutral'>> = { Alta: 'danger', Media: 'warning', Baja: 'neutral' };
