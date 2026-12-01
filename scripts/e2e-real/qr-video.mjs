// Genera un vídeo y4m con UN código QR para la cámara virtual de Chromium (--use-file-for-fake-video-capture).
// Distingue la prueba con CÁMARA SIMULADA (fixture de vídeo) de una prueba con dispositivo físico (pendiente de validar en teléfono).
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { OUT } from './lib.mjs';
const require = createRequire(import.meta.url);
const qrcode = require('qrcode-generator');

const W = 640;
const H = 480;

export function qrVideo(payload, name = 'qr') {
  const qr = qrcode(0, 'M');
  qr.addData(payload);
  qr.make();
  const n = qr.getModuleCount();
  const quiet = 4;
  const scale = Math.floor(Math.min(W, H) / (n + quiet * 2));
  const size = (n + quiet * 2) * scale;
  const ox = Math.floor((W - size) / 2);
  const oy = Math.floor((H - size) / 2);
  const y = Buffer.alloc(W * H, 255);
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!qr.isDark(r, c)) continue;
      for (let dy = 0; dy < scale; dy++) {
        const row = (oy + (r + quiet) * scale + dy) * W + ox + (c + quiet) * scale;
        y.fill(0, row, row + scale);
      }
    }
  }
  const chroma = Buffer.alloc((W / 2) * (H / 2), 128);
  const header = Buffer.from(`YUV4MPEG2 W${W} H${H} F10:1 Ip A1:1 C420jpeg\n`);
  const frame = Buffer.concat([Buffer.from('FRAME\n'), y, chroma, chroma]);
  const frames = Array.from({ length: 30 }, () => frame);
  const file = `${OUT}/${name}.y4m`;
  fs.writeFileSync(file, Buffer.concat([header, ...frames]));
  return file;
}

/** Argumentos de Chromium para usar el vídeo como cámara y aceptar el permiso automáticamente. */
export const cameraArgs = (file) => [
  '--use-fake-device-for-media-stream',
  '--use-fake-ui-for-media-stream',
  `--use-file-for-fake-video-capture=${file}`,
];
