import { LucideCheck, LucideClock, LucideFileCheck, LucideIconInput, LucideX } from '../../shared/icons/lucide-icons';
import { Tone } from '../../shared/components/badge/badge.component';
import { AttendanceMethod, AttendanceStatus } from '../../shared/models/attendance.model';
import { GradeCategory } from '../../shared/models/analytics.model';
import { Justification, JustificationStatus } from '../../shared/models/justification.model';

export interface StatusView {
  readonly label: string;
  readonly tone: Tone;
  readonly icon: LucideIconInput;
}

/** Estados REALES de asistencia del backend. Texto + icono + color (el color nunca es la única señal). */
export const ATTENDANCE_VIEW: Readonly<Record<AttendanceStatus, StatusView>> = {
  PRESENT: { label: 'Presente', tone: 'success', icon: LucideCheck },
  LATE: { label: 'Retardo', tone: 'warning', icon: LucideClock },
  ABSENT: { label: 'Falta', tone: 'danger', icon: LucideX },
  JUSTIFIED: { label: 'Justificada', tone: 'info', icon: LucideFileCheck },
};

export const METHOD_LABEL: Readonly<Record<AttendanceMethod, string>> = { QR: 'Código QR', MANUAL: 'Registro del profesor', NFC: 'NFC (demo)' };

/** Estados REALES de la solicitud (5). */
export const REQUEST_VIEW: Readonly<Record<JustificationStatus, { label: string; tone: Tone }>> = {
  PENDING_TUTOR: { label: 'Pendiente de tutor', tone: 'warning' },
  PENDING_TEACHER: { label: 'Pendiente de profesor', tone: 'warning' },
  TUTOR_REJECTED: { label: 'Rechazada por tutor', tone: 'danger' },
  TEACHER_REJECTED: { label: 'Rechazada por profesor', tone: 'danger' },
  JUSTIFIED: { label: 'Justificada', tone: 'success' },
};

export const CATEGORY_TONE: Readonly<Record<GradeCategory, string>> = {
  NA: 'bg-danger-bg text-danger-fg', SA: 'bg-warning-bg text-warning-fg', DE: 'bg-info-bg text-info-fg', AU: 'bg-success-bg text-success-fg',
};

/** Estado SIMULADO de una materia (sin contrato): todo capturado → Acreditada / No acreditada; parcial → En curso; nada → Pendiente. */
export type SubjectEstado = 'Acreditada' | 'No acreditada' | 'En curso' | 'Pendiente';
export const ESTADO_TONE: Readonly<Record<SubjectEstado, Tone>> = { Acreditada: 'success', 'No acreditada': 'danger', 'En curso': 'warning', Pendiente: 'neutral' };
export function estadoOf(scores: readonly (number | null)[]): SubjectEstado {
  const captured = scores.filter((s): s is number => s !== null);
  if (captured.length === 0) return 'Pendiente';
  if (captured.length < scores.length) return 'En curso';
  return captured.some((s) => s < 80) ? 'No acreditada' : 'Acreditada';
}

/** Código de solicitud para mostrar (Figma «#JUS-1042»): el backend solo tiene UUID, así que se deriva de él. */
export const requestCode = (j: Justification): string => `JUS-${j.id.replace(/-/g, '').slice(-4).toUpperCase()}`;

/** El backend guarda UN texto `reason`: Figma pide motivo (lista) + descripción, así que se componen como «Motivo — Descripción». */
export const REASON_OPTIONS = ['Situación médica', 'Trámite institucional', 'Motivo personal', 'Otro'] as const;
export function composeReason(category: string, description: string): string {
  return `${category} — ${description.trim()}`;
}
export function parseReason(reason: string): { category: string; description: string } {
  const i = reason.indexOf(' — ');
  const head = i > 0 ? reason.slice(0, i) : '';
  return (REASON_OPTIONS as readonly string[]).includes(head) ? { category: head, description: reason.slice(i + 3) } : { category: 'Otro', description: reason };
}
