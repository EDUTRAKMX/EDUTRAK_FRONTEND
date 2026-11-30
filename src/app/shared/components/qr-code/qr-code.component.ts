import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import qrcode from 'qrcode-generator';

const QUIET_ZONE = 2;

/**
 * Código QR REAL (matriz generada con `qrcode-generator`, MIT, sin dependencias), dibujado como SVG vectorial para que
 * se vea nítido a cualquier tamaño. Nivel de corrección M. Es solo la representación visual: el contenido y su
 * validez los decide quien lo llama (ver `qrPayload`).
 */
@Component({
  selector: 'edu-qr-code',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-block' },
  template: `
    <svg [attr.viewBox]="viewBox()" class="block size-full" role="img" [attr.aria-label]="label()" shape-rendering="crispEdges">
      <rect [attr.width]="side()" [attr.height]="side()" fill="#ffffff" />
      <path [attr.d]="path()" fill="#17201f" />
    </svg>
  `,
})
export class QrCodeComponent {
  /** Texto codificado en el QR. */
  readonly value = input.required<string>();
  readonly label = input<string>('Código QR');

  private readonly matrix = computed(() => {
    const qr = qrcode(0, 'M');
    qr.addData(this.value());
    qr.make();
    const n = qr.getModuleCount();
    const dark: boolean[][] = [];
    for (let r = 0; r < n; r++) {
      const row: boolean[] = [];
      for (let c = 0; c < n; c++) row.push(qr.isDark(r, c));
      dark.push(row);
    }
    return dark;
  });

  protected readonly side = computed(() => this.matrix().length + QUIET_ZONE * 2);
  protected readonly viewBox = computed(() => `0 0 ${this.side()} ${this.side()}`);
  /** Un solo `path` con un cuadrado 1×1 por módulo oscuro. */
  protected readonly path = computed(() => {
    const parts: string[] = [];
    this.matrix().forEach((row, r) =>
      row.forEach((dark, c) => {
        if (dark) parts.push(`M${c + QUIET_ZONE} ${r + QUIET_ZONE}h1v1h-1z`);
      }),
    );
    return parts.join('');
  });
}
