import { initialsOf } from '../../core/auth/profile';
import { Person } from '../../shared/models/academic.model';

/** "5A" + nivel 5 → "5.° A"; "10A" → "10.° A". */
export function groupLabel(level: number, code: string): string {
  return `${level}.° ${code.replace(/^\d+/, '')}`;
}
export const fullName = (p: Person): string => `${p.first_name} ${p.last_name}`;
export const initialsOfPerson = (p: Person): string => initialsOf(fullName(p));
export const pctText = (v: number | null): string => (v === null ? '—' : `${Math.round(v)}%`);
export const avgText = (v: number | null): string => (v === null ? '—' : v.toFixed(1));
