import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { fromMinutes } from '../../utils/schedule-utils';

/** Paleta por materia (Figma 83:6588 / 131:4809: azul, verde, morado, rojo, naranja…). Clases estáticas para Tailwind. */
export const SUBJECT_PALETTE: readonly string[] = [
  'border-info-fg/40 bg-info-bg text-info-fg',
  'border-success-fg/40 bg-success-bg text-success-fg',
  'border-purple-fg/40 bg-purple-bg text-purple-fg',
  'border-danger-fg/40 bg-danger-bg text-danger-fg',
  'border-warning-fg/40 bg-warning-bg text-warning-fg',
  'border-border bg-neutral-bg text-ink',
];

export interface CalendarSlot {
  readonly id: string;
  /** 1 = lunes … 5 = viernes. */
  readonly day: number;
  /** Minutos desde las 00:00. */
  readonly start: number;
  readonly end: number;
  readonly title: string;
  readonly subtitle: string;
  readonly color: number;
}

const DAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'];
const PX_PER_MIN = 1.3;
const ROW_MIN = 5;

/**
 * Calendario semanal de SOLO LECTURA (Figma Profesor 131:4809): columnas Lunes–Viernes, escala de tiempo, franja de
 * descanso y bloques de color por materia. Se posiciona con CSS grid de filas de 5 min (sin posicionamiento absoluto).
 * El editor del Director (con colocación de clases) es otro componente; ambos comparten paleta y lógica de cuadrícula.
 */
@Component({
  selector: 'edu-week-calendar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="grid grid-cols-[48px_repeat(5,minmax(0,1fr))] gap-1">
      <span class="flex h-8 items-center justify-center rounded-control bg-canvas text-[11px] font-semibold text-muted">HORA</span>
      @for (d of days; track d) { <span class="flex h-8 items-center justify-center rounded-control bg-canvas text-[12px] font-semibold text-ink">{{ d }}</span> }
    </div>
    <div class="mt-2 grid grid-cols-[48px_repeat(5,minmax(0,1fr))] gap-1">
      <div class="grid text-[11px] text-muted" [style.grid-template-rows]="rows()" aria-hidden="true">
        @for (l of hourLabels(); track l.row) { <span class="-mt-[6px] text-right" [style.grid-row]="l.row + ' / span 6'">{{ l.text }}</span> }
      </div>
      @for (d of days; track d; let i = $index) {
        <div class="grid rounded-control bg-canvas" [style.grid-template-rows]="rows()" [attr.aria-label]="'Clases del ' + d.toLowerCase()" role="list">
          @if (breakRow(); as b) {
            <div class="z-[1] flex items-center justify-center rounded-control bg-neutral-bg px-1 text-center text-[9px] font-semibold leading-[normal] text-muted" [style.grid-row]="b" aria-hidden="true">Descanso · {{ breakText() }}</div>
          }
          @for (s of slotsOf(i + 1); track s.id) {
            <div role="listitem" class="z-[2] flex min-h-0 flex-col gap-[1px] overflow-hidden rounded-control border px-2 py-1" [class]="palette(s.color)" [style.grid-row]="row(s)" [attr.title]="s.title + ' · ' + s.subtitle + ' · ' + range(s)">
              <span class="truncate text-[10px] font-bold leading-[normal]">{{ s.title }}</span>
              <span class="truncate text-[9px] leading-[normal] opacity-80">{{ s.subtitle }}</span>
              <span class="mt-auto text-[9px] font-semibold leading-[normal]">{{ range(s) }}</span>
            </div>
          }
        </div>
      }
    </div>
  `,
})
export class WeekCalendarComponent {
  readonly slots = input.required<readonly CalendarSlot[]>();
  readonly startMin = input<number>(17 * 60);
  readonly endMin = input<number>(21 * 60 + 30);
  readonly breakStart = input<number | null>(18 * 60 + 40);
  readonly breakMinutes = input<number>(20);

  protected readonly days = DAYS;
  protected readonly rows = computed(() => `repeat(${Math.ceil((this.endMin() - this.startMin()) / ROW_MIN)}, ${ROW_MIN * PX_PER_MIN}px)`);
  protected readonly hourLabels = computed(() => {
    const out: { row: number; text: string }[] = [];
    for (let t = Math.ceil(this.startMin() / 60) * 60; t < this.endMin(); t += 60) out.push({ row: Math.round((t - this.startMin()) / ROW_MIN) + 1, text: fromMinutes(t) });
    return out;
  });
  protected readonly breakRow = computed(() => {
    const b = this.breakStart();
    if (b === null || this.breakMinutes() <= 0 || b < this.startMin() || b + this.breakMinutes() > this.endMin()) return null;
    return `${Math.round((b - this.startMin()) / ROW_MIN) + 1} / ${Math.round((b + this.breakMinutes() - this.startMin()) / ROW_MIN) + 1}`;
  });
  protected readonly breakText = computed(() => `${fromMinutes(this.breakStart() ?? 0)} – ${fromMinutes((this.breakStart() ?? 0) + this.breakMinutes())}`);

  protected slotsOf(day: number): CalendarSlot[] {
    return this.slots().filter((s) => s.day === day && s.start >= this.startMin() && s.end <= this.endMin());
  }
  protected row(s: CalendarSlot): string {
    return `${Math.round((s.start - this.startMin()) / ROW_MIN) + 1} / ${Math.round((s.end - this.startMin()) / ROW_MIN) + 1}`;
  }
  protected range(s: CalendarSlot): string {
    return `${fromMinutes(s.start)} – ${fromMinutes(s.end)}`;
  }
  protected palette(i: number): string {
    return SUBJECT_PALETTE[i % SUBJECT_PALETTE.length];
  }
}
