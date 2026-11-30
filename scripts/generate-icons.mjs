/**
 * Genera `src/app/shared/icons/lucide-icons.ts` con los DATOS de los iconos Lucide que usa la aplicación.
 *
 * Por qué: en `@lucide/angular` cada icono es una clase de componente que repite la plantilla completa (~4 kB); importar
 * 75 iconos metía ~290 kB en el bundle inicial. Las clases no se usan (solo se renderizan mediante `LucideDynamicIcon`, que acepta
 * los datos `{ name, node }`), así que se extraen solo los datos (~0.3 kB por icono). Es un paso de desarrollo, no de build:
 * el resultado se versiona. Ejecutar `npm run icons:generate` al usar un icono nuevo (nombre `Lucide…` importado desde
 * `shared/icons/lucide-icons`). LICENCIA: Lucide es ISC (c) Lucide Icons and Contributors y parte de sus iconos derivan de Feather (MIT, (c) Cole Bemis). El generador copia el texto
 * íntegro de node_modules/@lucide/angular/LICENSE al encabezado del archivo generado; no eliminarlo.
 */
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const srcDir = path.join(root, 'src');
const OUT = path.join(srcDir, 'app/shared/icons/lucide-icons.ts');
const LIB = path.join(root, 'node_modules/@lucide/angular/fesm2022/lucide-angular.mjs');
const NOT_ICONS = new Set(['LucideDynamicIcon', 'LucideIconInput', 'LucideIconData']);

function* files(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* files(p);
    else if (p.endsWith('.ts') && p !== OUT) yield p;
  }
}
const used = new Set();
for (const f of files(srcDir)) for (const m of fs.readFileSync(f, 'utf8').matchAll(/\b(Lucide[A-Z][A-Za-z0-9]*)\b/g)) if (!NOT_ICONS.has(m[1])) used.add(m[1]);

const lib = fs.readFileSync(LIB, 'utf8');
function extract(name, depth0 = 0) {
  const alias = new RegExp(`^const ${name} = (Lucide[A-Za-z0-9]+);`, 'm').exec(lib);
  if (alias && depth0 < 5) return extract(alias[1], depth0 + 1); // alias de otro icono
  const head = `var ${name} = class ${name} extends LucideIconBase {`;
  const i = lib.indexOf(head);
  if (i < 0) return null;
  const s = lib.indexOf('static icon = ', i) + 'static icon = '.length;
  let depth = 0;
  let e = s;
  for (; e < lib.length; e++) { const c = lib[e]; if (c === '{') depth++; else if (c === '}') { depth--; if (depth === 0) break; } }
  return new Function(`return (${lib.slice(s, e + 1)})`)();
}
const missing = [];
let body = '';
for (const name of [...used].sort()) {
  const data = extract(name);
  if (!data) { missing.push(name); continue; }
  body += `export const ${name}: LucideIconData = ${JSON.stringify(data)};\n`;
}
if (missing.length) { console.error('Iconos no encontrados en @lucide/angular:', missing.join(', ')); process.exit(1); }
const license = fs.readFileSync(path.join(root, 'node_modules/@lucide/angular/LICENSE'), 'utf8').trim().replace(/\*\//g, '* /');
const header = `// ARCHIVO GENERADO por scripts/generate-icons.mjs (npm run icons:generate). No editar a mano.
// Contiene DATOS de iconos de Lucide (https://lucide.dev), extraídos de @lucide/angular. Se conserva íntegro el aviso de licencia
// del paquete (ISC; los iconos derivados de Feather, además, MIT), exigido por ambas licencias. Motivo de la extracción: ver el script.
/*
${license}
*/
import type { LucideIconData } from '@lucide/angular';

export type { LucideIconData, LucideIconInput } from '@lucide/angular';

`;
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, header + body);
console.log(`Generados ${used.size} iconos en ${path.relative(root, OUT)}`);
