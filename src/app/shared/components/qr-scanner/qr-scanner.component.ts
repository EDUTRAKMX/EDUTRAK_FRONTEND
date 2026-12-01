import { ChangeDetectionStrategy, Component, ElementRef, NgZone, OnDestroy, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';

export type ScannerFailure = 'unsupported' | 'denied' | 'no-camera' | 'in-use' | 'error';

/** Solicitud de cámara: trasera si existe, resolución moderada (suficiente para un QR y barata de procesar). */
const CONSTRAINTS: MediaStreamConstraints = {
  audio: false,
  video: { facingMode: { ideal: 'environment' }, width: { ideal: 960 }, height: { ideal: 720 } },
};
const SCAN_INTERVAL_MS = 120;
const MAX_FRAME_WIDTH = 640;

type DetectorLike = { detect(source: CanvasImageSource): Promise<{ rawValue: string }[]> };

/**
 * Escáner de códigos QR con la cámara del navegador.
 *  - Con `active=true` pide permiso de cámara, muestra el vídeo y decodifica fotogramas. Usa `BarcodeDetector` nativo si existe;
 *    si no, `jsQR` (Apache-2.0, sin dependencias), importado de forma DIFERIDA: ni el decodificador ni la cámara forman parte del
 *    bundle inicial.
 *  - Emite `scanned` UNA vez por activación con el texto crudo del QR y se detiene. Valida solo el formato en quien lo usa;
 *    la autenticidad del token la decide el backend.
 *  - Detiene SIEMPRE todos los `MediaStreamTrack`: al desactivarse, al destruirse el componente (cambio de ruta, sesión perdida)
 *    y cuando la pestaña queda oculta.
 *  - Errores: sin soporte, permiso denegado, sin cámara, cámara en uso, otros → `failed` con el motivo.
 */
@Component({
  selector: 'edu-qr-scanner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="relative aspect-[4/3] w-full overflow-hidden rounded-panel bg-black">
      <video #video class="size-full object-cover" playsinline muted aria-label="Vista de la cámara para escanear el código QR"></video>
      @if (state() === 'starting') {
        <p class="absolute inset-0 m-0 flex items-center justify-center text-[13px] text-white" role="status">Iniciando cámara…</p>
      }
      @if (state() === 'scanning') {
        <div class="pointer-events-none absolute inset-6 rounded-panel border-2 border-white/80" aria-hidden="true"></div>
      }
    </div>
  `,
})
export class QrScannerComponent implements OnDestroy {
  readonly active = input<boolean>(false);
  readonly scanned = output<string>();
  readonly failed = output<ScannerFailure>();

  private readonly video = viewChild.required<ElementRef<HTMLVideoElement>>('video');
  private readonly zone = inject(NgZone);
  protected readonly state = signal<'idle' | 'starting' | 'scanning'>('idle');

  private stream: MediaStream | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private detector: DetectorLike | null = null;
  private jsQr: ((data: Uint8ClampedArray, w: number, h: number) => { data: string } | null) | null = null;
  /** Se incrementa en cada arranque/parada: una cámara que tarda en abrirse tras cancelar se descarta. */
  private generation = 0;
  private readonly onHidden = (): void => {
    if (document.hidden) this.stop();
  };

  constructor() {
    document.addEventListener('visibilitychange', this.onHidden);
    effect(() => {
      const on = this.active();
      untracked(() => (on ? void this.start() : this.stop()));
    });
  }

  ngOnDestroy(): void {
    document.removeEventListener('visibilitychange', this.onHidden);
    this.stop();
  }

  private async start(): Promise<void> {
    this.stop();
    const gen = ++this.generation;
    if (!navigator.mediaDevices?.getUserMedia || !window.isSecureContext) {
      this.fail('unsupported');
      return;
    }
    this.state.set('starting');
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia(CONSTRAINTS);
    } catch (e) {
      if (gen === this.generation) this.fail(classify(e));
      return;
    }
    if (gen !== this.generation) {
      // Se cerró el escáner mientras se concedía el permiso: no dejar la cámara encendida.
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    this.stream = stream;
    const el = this.video().nativeElement;
    el.srcObject = stream;
    try {
      await el.play();
    } catch {
      this.fail('error');
      return;
    }
    if (gen !== this.generation) return;
    await this.prepareDecoder();
    if (gen !== this.generation) return;
    this.state.set('scanning');
    this.loop(gen);
  }

  private async prepareDecoder(): Promise<void> {
    const Native = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => DetectorLike }).BarcodeDetector;
    if (Native) {
      try {
        this.detector = new Native({ formats: ['qr_code'] });
        return;
      } catch {
        this.detector = null;
      }
    }
    const mod = await import('jsqr');
    this.jsQr = mod.default;
  }

  private loop(gen: number): void {
    // El bucle corre fuera de la zona de Angular (no dispara detección de cambios por fotograma).
    this.zone.runOutsideAngular(() => {
      const tick = async (): Promise<void> => {
        if (gen !== this.generation) return;
        const text = await this.decodeFrame();
        if (gen !== this.generation) return;
        if (text) {
          this.stop();
          this.zone.run(() => this.scanned.emit(text));
          return;
        }
        this.timer = setTimeout(() => void tick(), SCAN_INTERVAL_MS);
      };
      void tick();
    });
  }

  private async decodeFrame(): Promise<string | null> {
    const el = this.video().nativeElement;
    if (el.readyState < 2 || !el.videoWidth) return null;
    try {
      if (this.detector) {
        const found = await this.detector.detect(el);
        return found[0]?.rawValue ?? null;
      }
      if (!this.jsQr) return null;
      const scale = Math.min(1, MAX_FRAME_WIDTH / el.videoWidth);
      const w = Math.round(el.videoWidth * scale);
      const h = Math.round(el.videoHeight * scale);
      this.canvas ??= document.createElement('canvas');
      this.canvas.width = w;
      this.canvas.height = h;
      const ctx = this.canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return null;
      ctx.drawImage(el, 0, 0, w, h);
      return this.jsQr(ctx.getImageData(0, 0, w, h).data, w, h)?.data ?? null;
    } catch {
      return null; // un fotograma ilegible no es un error: se intenta con el siguiente
    }
  }

  /** Detiene la cámara y el bucle. Idempotente. */
  private stop(): void {
    this.generation++;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    try {
      this.video().nativeElement.srcObject = null;
    } catch {
      /* la vista aún no existe (primer efecto) o ya se destruyó */
    }
    this.state.set('idle');
  }

  private fail(reason: ScannerFailure): void {
    this.stop();
    this.failed.emit(reason);
  }
}

function classify(e: unknown): ScannerFailure {
  const name = e instanceof DOMException ? e.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'denied';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'no-camera';
  if (name === 'NotReadableError' || name === 'AbortError') return 'in-use';
  return 'error';
}
