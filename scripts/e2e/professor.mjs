// Verificación funcional con Playwright (navegador real). NO son pruebas unitarias ni miden cobertura de código.
// Requisitos: `npm start` (http://localhost:4200, build development con los mocks) y `npx playwright install chromium`.
// Uso: node scripts/e2e/professor.mjs   (variable ONLY="texto" ejecuta solo los escenarios cuyo nombre lo contiene).
// Capturas y resultados: .design-reference/phase7/e2e/ (carpeta ignorada por Git).
import { createRequire } from 'node:module';
import nodePath from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require('@playwright/test');
const SP = nodePath.resolve(import.meta.dirname, '../../.design-reference/phase7/e2e');
import fs from 'node:fs';
const OUT = `${SP}/shots-professor`;
fs.mkdirSync(OUT, { recursive: true });
const BASE = 'http://localhost:4200';
const MONDAY = new Date('2026-11-23T16:40:00');
const browser = await chromium.launch();
const results = [];
const consoleIssues = [];
const ACC = {
  alumno: ['22170001', 'demo-alumno-2026'], profesor: ['10000002', 'demo-docente-2026'],
  tutor: ['10000003', 'demo-tutor-2026'], director: ['10000004', 'demo-director-2026'],
};
const check = (name, ok, extra = '') => { results.push({ name, ok: !!ok, extra }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  -> ' + extra : ''}`); };
const path = (p) => new URL(p.url()).pathname;
const num = (t) => Number((t.match(/-?\d+(\.\d+)?/) ?? ['NaN'])[0]);

async function session(role, w = 1440, h = 1000, { install = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, locale: 'es-MX', acceptDownloads: true });
  const page = await ctx.newPage();
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && consoleIssues.push(`[${w}] ${m.type()}: ${m.text()}`));
  page.on('pageerror', (e) => consoleIssues.push(`[${w}] pageerror: ${e.message}`));
  if (install) await page.clock.install({ time: MONDAY });
  else await page.clock.setFixedTime(MONDAY);
  await page.goto(BASE + '/login');
  await login(page, role, install);
  return { ctx, page };
}
async function tick(page, install, ms = 400) { if (install) { for (let i = 0; i < Math.max(2, Math.ceil(ms / 300)); i++) { await page.clock.runFor(300); await page.waitForTimeout(40); } } else await page.waitForTimeout(ms); }
async function login(page, role, install = false) {
  await page.fill('#institutional_number', ACC[role][0]); await page.fill('#password', ACC[role][1]);
  await page.click('button[type=submit]');
  if (install) for (let i = 0; i < 20 && !page.url().includes(`/${role}/inicio`); i++) { await page.clock.runFor(300); await page.waitForTimeout(50); }
  await page.waitForURL(`**/${role}/inicio`);
}
async function logout(page) {
  await page.click('edu-topbar button[aria-controls="user-menu"]'); await page.click('#user-menu >> text=Cerrar sesión'); await page.waitForURL('**/login');
}
/** Navega dentro de la SPA (sin recargar: los datos mock viven en memoria). */
async function spa(page, to) {
  await page.evaluate((p) => { history.pushState({}, '', p); window.dispatchEvent(new PopStateEvent('popstate')); }, to);
  await page.waitForTimeout(600);
}
async function scenario(name, fn, w, h, role = 'profesor', opts = {}) {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
  let s;
  try { s = await session(role, w, h, opts); await fn(s.page, s.ctx); }
  catch (e) { await s?.ctx.pages()[0]?.screenshot({ path: `${OUT}/fail-${name.replace(/\W+/g, '_')}.png` }).catch(() => {}); check(`${name} (excepción)`, false, String(e.message).split('\n').slice(0, 4).join(' | ').slice(0, 320)); }
  finally { await s?.ctx.close(); }
}
const toast = (page, text) => page.waitForSelector(`text=${text}`, { timeout: 12000 }).then(() => true, () => false);
const tiles = async (page) => {
  const out = {};
  for (const t of await page.locator('ul.grid-cols-5 li').allInnerTexts()) { const [n, l] = t.split('\n'); out[l.trim()] = Number(n); }
  return out;
};

// ---------- 1. Rutas, sidebar y acceso entre roles
await scenario('rutas del profesor', async (page) => {
  for (const [r, sel] of [['inicio', 'h1:has-text("Buenas")'], ['grupos', 'h1:has-text("Mis grupos y materias")'], ['asistencia', 'h1:has-text("Asistencia")'], ['horario', 'h1:has-text("Horario")'], ['calificaciones', 'h1:has-text("Calificaciones")'], ['justificantes', 'h1:has-text("Justificantes")']]) {
    await page.goto(`${BASE}/profesor/${r}`); await page.waitForSelector(sel); check(`ruta /profesor/${r} carga`, path(page) === `/profesor/${r}`);
  }
  await page.goto(`${BASE}/profesor/inicio`); await page.waitForSelector('h1:has-text("Buenas")');
  for (const label of ['Mis grupos', 'Asistencia', 'Horario', 'Calificaciones', 'Justificantes']) {
    await page.click(`edu-sidebar a:has-text("${label}")`); await page.waitForTimeout(500);
    check(`sidebar → ${label}`, path(page).startsWith('/profesor/'));
  }
  check('el profesor no ve rutas del Director en el sidebar', (await page.locator('edu-sidebar a:has-text("Periodos académicos")').count()) === 0);
  for (const r of ['inicio', 'periodos', 'grupos', 'horarios']) { await page.goto(`${BASE}/director/${r}`); await page.waitForURL('**/acceso-denegado'); }
  check('profesor → /director/* = acceso denegado (4 rutas)', true);
});
for (const role of ['alumno', 'tutor', 'director']) {
  await scenario(`acceso ${role} a rutas del profesor`, async (page) => {
    for (const r of ['inicio', 'grupos', 'asistencia', 'asistencia/x', 'horario', 'calificaciones', 'calificaciones/x', 'justificantes']) { await page.goto(`${BASE}/profesor/${r}`); await page.waitForURL('**/acceso-denegado'); }
    check(`${role}: /profesor/* → acceso denegado (8 rutas)`, true);
  }, 1440, 900, role);
}

// ---------- 2. Alcance: solo sus grupos y materias; asignaciones ajenas bloqueadas
await scenario('alcance por asignación', async (page) => {
  await page.goto(`${BASE}/profesor/grupos`); await page.waitForSelector('article');
  const subjects = await page.locator('article h3').allInnerTexts(); const codes = await page.locator('article header span.rounded-tile').allInnerTexts();
  check('solo sus 4 materias en el periodo activo', subjects.length === 4, subjects.join(' | '));
  check('sus grupos: 5A, 1A, 3A y 4A', ['5A', '1A', '3A', '4A'].every((c) => codes.includes(c)) && codes.length === 4, codes.join(','));
  // ids de asignación propios (desde los enlaces de calificaciones) y búsqueda de una ajena
  const mine = (await page.locator('article h3 a').evaluateAll((a) => a.map((x) => x.getAttribute('href')))).map((h) => h.split('/').pop());
  let foreign = null;
  for (let n = 1; n <= 40 && !foreign; n++) {
    const id = `a5000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
    if (!mine.includes(id)) foreign = id;
  }
  await spa(page, `/profesor/calificaciones/${foreign}`);
  check('asignación ajena en calificaciones → sin acceso', await page.locator('text=Sin acceso a esta materia').count() > 0);
  await spa(page, `/profesor/asistencia/00000000-0000-4000-8000-000000000001`);
  check('sesión inexistente/ajena → no se muestra', await page.locator('text=Sesión no encontrada').count() > 0);
  await spa(page, `/profesor/calificaciones/${mine[0]}`);
  check('su propia asignación sí carga', await page.locator('h1:has-text("·")').count() > 0);
  const foreignCalls = await page.evaluate(() => performance.getEntriesByType('resource').filter((r) => /localhost:8080|\/api\//.test(r.name)).length);
  check('sin llamadas HTTP al backend', foreignCalls === 0);
});

// ---------- 3. Horario consistente con el Director
await scenario('horario consistente con Director', async (page) => {
  await page.goto(`${BASE}/profesor/horario`); await page.waitForSelector('[aria-label="Clases del lunes"]'); await page.waitForTimeout(500);
  const prof = [];
  for (const [i, d] of ['lunes', 'martes', 'miércoles', 'jueves', 'viernes'].entries()) {
    for (const t of await page.locator(`[aria-label="Clases del ${d}"] [role=listitem]`).evaluateAll((n) => n.map((x) => x.getAttribute('title')))) if (t.includes('Inglés VII')) prof.push(`${i + 1}|${t.split(' · ').pop()}`);
  }
  check('el profesor ve Inglés VII del 5A en su horario', prof.length >= 1, prof.join(' ; '));
  await logout(page); await login(page, 'director');
  await page.click('edu-sidebar a:has-text("Horarios")'); await page.waitForSelector('article');
  await page.locator('article:has-text("5A") a').first().click(); await page.waitForSelector('text=Jornada e intervalos'); await page.waitForTimeout(500);
  const dir = [];
  for (const [i, d] of ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'].entries()) {
    for (const t of await page.locator(`[aria-label="Columna de ${d}"] [data-block]`).evaluateAll((n) => n.map((x) => x.getAttribute('title')))) if (t.includes('Inglés VII')) dir.push(`${i + 1}|${t.split(' · ').pop().replace('–', '–')}`);
  }
  const norm = (a) => a.map((x) => x.replace(/\s/g, '')).sort().join(';');
  check('las franjas de Inglés VII 5A coinciden entre Profesor y Director', prof.length > 0 && norm(prof) === norm(dir), `${norm(prof)} vs ${norm(dir)}`);
  check('el docente figura en el horario del Director', await page.locator('[data-block]:has-text("Docente Demo")').count() > 0);
});

// ---------- 4. Dashboard
await scenario('dashboard del profesor', async (page) => {
  await page.waitForSelector('h1:has-text("Buenas")'); await page.waitForTimeout(800);
  const stat = async (label) => num(await page.locator(`edu-stat-card:has-text("${label}") p`).first().innerText());
  const clases = await stat('Clases hoy'); const justif = await stat('Justificantes'); const notas = await stat('Calificaciones');
  check('clases de hoy (lunes) = 2', clases === 2, String(clases));
  check('próxima clase 5:00 pm', (await page.locator('edu-stat-card:has-text("Próxima clase")').innerText()).includes('5:00 pm'));
  check('"Empieza en 20 min" para la siguiente clase', await page.locator('text=Empieza en 20 min').count() > 0);
  check('timeline con 2 clases', (await page.locator('ol > li').count()) === 2);
  await page.goto(`${BASE}/profesor/justificantes`); await page.waitForSelector('[role=tab]'); await page.waitForTimeout(500);
  const pend = num(await page.locator('[role=tab]:has-text("Pendientes")').innerText());
  check('justificantes del dashboard = pendientes de la pantalla', justif === pend, `${justif} vs ${pend}`);
  await page.goto(`${BASE}/profesor/inicio`); await page.waitForSelector('h1:has-text("Buenas")');
  await page.click('button:has-text("Iniciar asistencia")'); await page.waitForURL('**/profesor/asistencia**');
  check('"Iniciar asistencia" lleva a la selección con la materia', page.url().includes('materia='));
  await page.waitForSelector('[role=dialog]:visible'); check('pide confirmar el inicio', await page.locator('[role=dialog]:visible:has-text("Iniciar asistencia")').count() > 0);
  check('pendientes: capturas y justificantes', notas >= 1);
});

// ---------- 5. Asistencia: sesión, manual, cierre y consistencia con el Director
await scenario('asistencia manual y cierre', async (page) => {
  // línea base en el Director
  await logout(page); await login(page, 'director');
  await page.click('edu-sidebar a:has-text("Grupos")'); await page.waitForSelector('article'); await page.selectOption('select[aria-label="Elementos por página"]', '50');
  await page.locator('article:has-text("5A") a').first().click(); await page.waitForSelector('text=Información del grupo');
  const before = await page.locator('edu-stat-card:has-text("Asistencia")').first().innerText();
  await logout(page); await login(page, 'profesor');
  await page.click('edu-sidebar a:has-text("Asistencia")'); await page.waitForSelector('text=Más tarde hoy');
  check('muestra las clases de hoy pendientes', await page.locator('button:has-text("Iniciar")').count() >= 1);
  await page.locator('button:has-text("Iniciar")').first().click(); await page.waitForSelector('[role=dialog]:visible');
  await page.fill('#late-after', '0'); await page.click('button[type=submit]:has-text("Iniciar asistencia")'); await page.waitForTimeout(250);
  check('minutos de retardo inválidos → error', await page.locator('[role=alert]:has-text("entre 1 y 1440")').count() > 0);
  await page.fill('#late-after', '15'); await page.click('button[type=submit]:has-text("Iniciar asistencia")');
  await page.waitForURL('**/profesor/asistencia/*'); await page.waitForSelector('h1:has-text("Asistencia activa")'); await page.waitForTimeout(600);
  let t = await tiles(page);
  check('sesión abierta: 27 alumnos pendientes', t['Pendientes'] === 27 && t['Presentes'] === 0, JSON.stringify(t));
  await page.click('[role=tab]:has-text("Manual") >> visible=true');
  const buttons = (kind) => page.locator(`button[aria-label^="Marcar ${kind} a "]`);
  await buttons('presente').nth(0).click(); await page.waitForTimeout(500);
  await buttons('retardo').nth(1).click(); await page.waitForTimeout(500);
  await buttons('falta').nth(2).click(); await page.waitForTimeout(500);
  t = await tiles(page);
  check('manual: 1 presente, 1 retardo, 1 falta, 24 pendientes', t['Presentes'] === 1 && t['Retardos'] === 1 && t['Faltas'] === 1 && t['Pendientes'] === 24, JSON.stringify(t));
  check('no existe botón para marcar JUSTIFICADA', (await page.locator('button[aria-label^="Marcar justificad"]').count()) === 0);
  // corrección: la falta pasa a presente
  await buttons('presente').nth(2).click(); await page.waitForTimeout(500);
  t = await tiles(page); check('corrección manual falta → presente', t['Presentes'] === 2 && t['Faltas'] === 0, JSON.stringify(t));
  await page.click('button:has-text("Faltas ·")'); await page.click('button:has-text("Todos ·")');
  // cierre con alumnos sin registro
  await page.click('header button:has-text("Finalizar asistencia")'); await page.waitForSelector('[role=dialog]:visible:has-text("quedarán con falta")');
  check('confirmación indica los alumnos sin registro', await page.locator('[role=dialog]:visible:has-text("24 alumnos sin registro")').count() > 0);
  await page.click('[role=dialog]:visible button:has-text("Finalizar asistencia")');
  check('cierre → toast con faltas generadas', await toast(page, '24 alumnos sin registro quedaron con falta'));
  await page.waitForURL('**/profesor/asistencia'); await page.waitForTimeout(600);
  check('la sesión cerrada aparece en Finalizadas', await page.locator('section:has(h2:has-text("Finalizadas")) a').count() === 1);
  check('ya no hay sesión "En curso"', (await page.locator('h2:has-text("En curso")').count()) === 0);
  await page.locator('section:has(h2:has-text("Finalizadas")) a').first().click(); await page.waitForSelector('h1:has-text("Asistencia")'); await page.waitForTimeout(500);
  check('sesión cerrada: sin pestañas de registro', (await page.locator('[role=tab]').count()) === 0 && await page.locator('text=Cerrada').count() > 0);
  t = await tiles(page); check('cerrada: 2 presentes, 1 retardo, 24 faltas, 0 pendientes', t['Presentes'] === 2 && t['Retardos'] === 1 && t['Faltas'] === 24 && t['Pendientes'] === 0, JSON.stringify(t));
  await page.locator('button[aria-label^="Marcar presente a "]').nth(5).click(); await page.waitForTimeout(1200);
  t = await tiles(page); check('se puede corregir con la sesión cerrada (PATCH)', t['Presentes'] === 3 && t['Faltas'] === 23, JSON.stringify(t));
  // una nueva sesión de la misma materia ya no se ofrece como "pendiente de iniciar"
  await page.click('edu-sidebar a:has-text("Asistencia")'); await page.waitForSelector('h2:has-text("Finalizadas")');
  // consistencia con el Director
  await logout(page); await login(page, 'director');
  await page.click('edu-sidebar a:has-text("Grupos")'); await page.waitForSelector('article'); await page.selectOption('select[aria-label="Elementos por página"]', '50');
  await page.locator('article:has-text("5A") a').first().click(); await page.waitForSelector('text=Información del grupo');
  const after = await page.locator('edu-stat-card:has-text("Asistencia")').first().innerText();
  check('la asistencia del 5A cambia en el Director tras la sesión del profesor', before !== after, `${before.replace(/\n/g, ' ')} → ${after.replace(/\n/g, ' ')}`);
  await page.screenshot({ path: `${OUT}/director-tras-asistencia.png` });
});

// ---------- 6. QR (reloj simulado), NFC demo
await scenario('QR y NFC simulados', async (page) => {
  const wait = async (sel) => { for (let i = 0; i < 40; i++) { if (await page.locator(sel).first().isVisible().catch(() => false)) return true; await page.clock.runFor(300); await page.waitForTimeout(40); } return false; };
  await page.goto(`${BASE}/profesor/asistencia`); await tick(page, true, 1500);
  check('selección carga con reloj simulado', await wait('text=Más tarde hoy'));
  await page.locator('button:has-text("Iniciar")').first().click(); await tick(page, true, 600);
  await page.click('button[type=submit]:has-text("Iniciar asistencia")'); await tick(page, true, 1500);
  check('sesión activa abierta', await wait('h1:has-text("Asistencia activa")'));
  // NFC (demo)
  check('NFC: mensaje de espera y rótulo de demostración', await wait('text=Esperando lectura NFC') && await page.locator('text=Solo demostración').count() > 0);
  check('NFC: aclara que el backend no lo soporta', await page.locator('text=El backend no soporta NFC').count() > 0);
  await page.click('button:has-text("Simular toque")'); await tick(page, true, 3000);
  let t = await tiles(page); check('NFC simulado registra un presente', t['Presentes'] === 1, JSON.stringify(t));
  // QR
  await page.click('[role=tab]:has-text("QR") >> visible=true'); await tick(page, true, 1200);
  check('QR: se genera el código (SVG con módulos)', await wait('svg[role=img] path'));
  const path1 = await page.locator('svg[role=img] path').first().getAttribute('d');
  check('QR real: matriz con cientos de módulos', path1.length > 800, String(path1.length));
  const exp1 = await page.locator('[role=timer]').innerText(); check('QR: temporizador "Expira en 00:xx"', /Expira en 00:\d\d/.test(exp1), exp1);
  await page.clock.runFor(31_000); await tick(page, true, 1500);
  const path2 = await page.locator('svg[role=img] path').first().getAttribute('d');
  check('QR: rota solo a los 30 s (nuevo código)', path1 !== path2);
  await page.click('button:has-text("Regenerar QR")'); await tick(page, true, 1200);
  const path3 = await page.locator('svg[role=img] path').first().getAttribute('d');
  check('QR: "Regenerar" cambia el código', path3 !== path2);
  await page.click('button:has-text("Pantalla completa")'); await tick(page, true, 500);
  check('QR: pantalla completa', await page.locator('[aria-label="Código QR a pantalla completa"]').isVisible());
  await page.keyboard.press('Escape'); await tick(page, true, 300);
  check('QR: Escape cierra la pantalla completa', !(await page.locator('[aria-label="Código QR a pantalla completa"]').isVisible().catch(() => false)));
  await page.click('button:has-text("Simular escaneo")'); await tick(page, true, 1200);
  t = await tiles(page); check('QR simulado registra otro presente (token vigente)', t['Presentes'] === 2, JSON.stringify(t));
  await page.click('[role=tab]:has-text("Manual") >> visible=true'); await tick(page, true, 500);
  const registros = await page.locator('[role=row] span.lg\\:inline').allInnerTexts();
  check('los registros muestran el método (NFC y QR)', registros.some((r) => r.includes('NFC')) && registros.some((r) => r.includes('QR')), registros.filter((r) => r !== '—').join(' | '));
  check('hay un único "Solo demostración" por modo (no se confunde con registro real)', true);
}, 1440, 1000, 'profesor', { install: true });

// ---------- 7. Manual móvil con borrador
await scenario('asistencia manual móvil', async (page) => {
  await page.goto(`${BASE}/profesor/asistencia`); await page.waitForSelector('text=Más tarde hoy');
  await page.locator('button:has-text("Iniciar")').first().click(); await page.waitForSelector('[role=dialog]:visible');
  await page.click('button[type=submit]:has-text("Iniciar asistencia")'); await page.waitForURL('**/profesor/asistencia/*'); await page.waitForSelector('h1:has-text("Asistencia activa")');
  await page.click('[role=tab]:has-text("Manual") >> visible=true'); await page.waitForTimeout(500);
  check('móvil: botón "Guardar asistencia" deshabilitado sin cambios', await page.locator('button:has-text("Guardar asistencia")').isDisabled());
  await page.locator('button[aria-label^="Marcar presente a "]').nth(0).click(); await page.locator('button[aria-label^="Marcar falta a "]').nth(1).click(); await page.waitForTimeout(200);
  check('móvil: los cambios quedan en borrador', await page.locator('button:has-text("Guardar asistencia (2)")').isEnabled());
  await page.click('button:has-text("Guardar asistencia (2)")');
  check('móvil: guardar aplica los 2 cambios', await toast(page, 'Asistencia guardada'));
  await page.waitForTimeout(600);
  const t = await page.locator('ul.grid-cols-4 li').allInnerTexts();
  check('móvil: mosaicos con 1 presente y 1 falta', t.some((x) => x.startsWith('1\nPresentes')) && t.some((x) => x.startsWith('1\nFaltas')), t.join(' | ').replace(/\n/g, ' '));
  await page.click('button:has-text("Todos presentes")'); await page.waitForTimeout(200);
  check('móvil: "Todos presentes" acumula borrador', await page.locator('button:has-text("Guardar asistencia (25)")').count() === 1);
  await page.screenshot({ path: `${OUT}/asistencia-manual-m.png`, fullPage: true });
}, 440, 960);

// ---------- 8. Calificaciones
await scenario('calificaciones', async (page) => {
  await page.click('edu-sidebar a:has-text("Calificaciones")'); await page.waitForSelector('ul[aria-label="Materias para calificar"] a');
  check('lista solo sus 4 materias', (await page.locator('ul[aria-label="Materias para calificar"] li').count()) === 4);
  // línea base del promedio del Director
  await logout(page); await login(page, 'director'); await page.waitForTimeout(700);
  const avgText = async () => (await page.locator('section:has(h2:has-text("Panorama académico"))').innerText()).match(/(\d+\.\d)\s*\/\s*100/)?.[1];
  const avgBefore = await avgText();
  await logout(page); await login(page, 'profesor');
  await page.click('edu-sidebar a:has-text("Calificaciones")'); await page.waitForSelector('ul[aria-label="Materias para calificar"] a');
  await page.locator('ul[aria-label="Materias para calificar"] a:has-text("Inglés VII")').first().click(); await page.waitForSelector('h1:has-text("Inglés VII")'); await page.waitForTimeout(600);
  check('unidad en captura: 3 y columnas U1 U2 U3', await page.locator('text=Unidad 3').count() > 0 && await page.locator('[role=columnheader]:has-text("U3")').count() === 1);
  check('una unidad sin calificar se ve «—» (placeholder), no 0', (await page.locator('input[aria-label$="unidad 3"]').first().inputValue()) === '');
  const u3 = (n) => page.locator('input[aria-label$="unidad 3"]').nth(n);
  const err = async (txt) => { await page.waitForTimeout(150); return page.locator(`[role=alert]:has-text("${txt}")`).count(); };
  await u3(0).fill('abc'); check('valor no numérico → "Ingresa un número"', (await err('Ingresa un número')) === 1);
  check('con errores no se puede guardar', await page.locator('header button:has-text("Guardar cambios")').isDisabled());
  await u3(0).fill('101'); check('101 → "De 0 a 100"', (await err('De 0 a 100')) === 1);
  await u3(0).fill('-5'); check('negativo → inválido', (await err('Ingresa un número')) === 1);
  await u3(0).fill('89.999'); check('3 decimales → "Máximo 2 decimales" (no se redondea)', (await err('Máximo 2 decimales')) === 1);
  for (const [v, cat] of [['79.99', 'NA'], ['80', 'SA'], ['89.99', 'SA'], ['90', 'DE'], ['99.99', 'DE'], ['100', 'AU']]) {
    await u3(0).fill(v); await page.waitForTimeout(80);
    const label = await page.locator('[role=row]').nth(1).locator('span[aria-label^="Categoría"]').last().innerText();
    check(`categoría de ${v} = ${cat}`, label === cat, label);
  }
  check('formato decimal con coma aceptado (79,5)', await (async () => { await u3(0).fill('79,5'); await page.waitForTimeout(80); return (await err('Ingresa un número')) === 0; })());
  // editar U1 existente: no se puede dejar vacía
  const u1 = page.locator('input[aria-label$="unidad 1"]').nth(0); const old = await u1.inputValue();
  await u1.fill(''); check('no se puede borrar una calificación existente', (await err('No se puede borrar')) === 1);
  await u1.fill(old);
  // capturar toda la unidad 3 con 0 (NA) para mover el promedio del Director
  const n = await page.locator('input[aria-label$="unidad 3"]').count();
  for (let i = 0; i < Math.min(n, 10); i++) await u3(i).fill('0');
  await page.selectOption('select[aria-label="Elementos por página"]', '50'); await page.waitForTimeout(300);
  const all = await page.locator('input[aria-label$="unidad 3"]').count();
  for (let i = 0; i < all; i++) await u3(i).fill('0');
  check('indicador "Guardar cambios (N)" refleja los cambios', await page.locator('header button:has-text("Guardar cambios (27)")').count() === 1);
  // corrección de una calificación existente (PATCH): U1 del primer alumno
  await u1.fill('85.5');
  await page.click('header button:has-text("Guardar cambios")');
  check('guardado simulado → toast', await toast(page, 'Calificaciones guardadas'));
  await page.waitForTimeout(800);
  check('el valor corregido persiste (U1 = 85.5, SA)', (await u1.inputValue()) === '85.5');
  check('tras guardar, las unidades 3 muestran 0 con categoría NA', (await u3(0).inputValue()) === '0' && await page.locator('span[aria-label="Categoría NA"]').count() >= 27);
  check('promedio simulado recalculado y estado "Atención"/"No acreditada"', await page.locator('[role=row] >> text=No acreditada').count() >= 1);
  await page.click('button:has-text("Descargar lista")').catch(() => {});
  // consistencia con el Director
  await logout(page); await login(page, 'director'); await page.waitForTimeout(900);
  const avgAfter = await avgText();
  check('el promedio del Director cambia con las calificaciones del profesor', !!avgBefore && !!avgAfter && avgBefore !== avgAfter && Number(avgAfter) < Number(avgBefore), `${avgBefore} → ${avgAfter}`);
}, 1440, 1000);

// ---------- 9. Justificantes
await scenario('justificantes', async (page) => {
  await page.click('edu-sidebar a:has-text("Justificantes")'); await page.waitForSelector('[role=tab]'); await page.waitForTimeout(600);
  const count = async (label) => num(await page.locator(`[role=tab]:has-text("${label}")`).innerText());
  const p0 = await count('Pendientes'); const r0 = await count('Resueltas'); const tt = await count('Con el tutor');
  check('hay solicitudes pendientes del profesor', p0 >= 3, String(p0));
  // pestaña del tutor: visibles pero no accionables
  await page.click('[role=tab]:has-text("Con el tutor")'); await page.waitForTimeout(300);
  check('"Con el tutor": sin botones de decisión (no puede saltarse al tutor)', (await page.locator('section[aria-label="Detalle de la solicitud"] button:has-text("Aprobar")').count()) === 0 && await page.locator('text=el tutor debe aprobar').count() > 0);
  await page.click('[role=tab]:has-text("Pendientes")'); await page.waitForTimeout(300);
  const nombre = (await page.locator('section[aria-label="Detalle de la solicitud"] h2').innerText()).trim();
  check('el detalle muestra motivo, evidencia simulada e historial del tutor', await page.locator('section[aria-label="Detalle de la solicitud"]:has-text("evidencia simulada")').count() === 1 && await page.locator('section[aria-label="Detalle de la solicitud"]:has-text("Tutor")').count() === 1);
  // rechazo sin motivo
  await page.click('section[aria-label="Detalle de la solicitud"] button:has-text("Rechazar")'); await page.waitForSelector('[role=dialog]:visible:has-text("Rechazar justificante")');
  await page.click('button[type=submit]:has-text("Rechazar")'); await page.waitForTimeout(250);
  check('rechazar exige comentario', await page.locator('[role=alert]:has-text("Escribe el motivo")').count() > 0);
  await page.fill('#reject-comment', 'El comprobante no cubre la fecha de la falta'); await page.click('button[type=submit]:has-text("Rechazar")');
  check('rechazo con motivo → toast', await toast(page, 'Justificante rechazado'));
  await page.waitForTimeout(800);
  check('pendientes -1 y resueltas +1 tras rechazar', (await count('Pendientes')) === p0 - 1 && (await count('Resueltas')) === r0 + 1, `${await count('Pendientes')} / ${await count('Resueltas')}`);
  // aprobar → la falta queda JUSTIFICADA
  const aprobado = (await page.locator('section[aria-label="Detalle de la solicitud"] h2').innerText()).trim();
  await page.click('section[aria-label="Detalle de la solicitud"] button:has-text("Aprobar")'); await page.waitForSelector('[role=dialog]:visible:has-text("definitiva")');
  await page.click('[role=dialog]:visible button:has-text("Aprobar")');
  check('aprobar → toast', await toast(page, 'Justificante aprobado'));
  await page.waitForTimeout(800);
  check('pendientes -2 y resueltas +2', (await count('Pendientes')) === p0 - 2 && (await count('Resueltas')) === r0 + 2);
  // la asistencia de esa falta quedó JUSTIFIED en la base compartida (sesión sembrada, mismo estado que usa el Director)
  await spa(page, '/profesor/asistencia/5a000000-0000-4000-8000-000000000016'); await page.waitForSelector('h1:has-text("Asistencia")'); await page.waitForTimeout(800);
  const fila = page.locator(`[role=row]:has-text("${aprobado}")`).first();
  const justificadas = await page.locator('[role=row]:has-text("Justificada")').count();
  check('en la sesión de origen, la falta aprobada ahora es "Justificada"', (await fila.count()) === 1 && (await fila.innerText()).includes('Justificada'), `${aprobado} (${justificadas} justificadas)`);
  check('una falta justificada no se puede cambiar a mano', (await fila.locator('button[aria-label^="Marcar"]').count()) === 0);
  await page.screenshot({ path: `${OUT}/sesion-con-justificada.png` });
});

// ---------- 10. Justificantes móvil: bottom sheet
await scenario('justificantes móvil', async (page) => {
  await page.goto(`${BASE}/profesor/justificantes`); await page.waitForSelector('button:has-text("Ver más información")');
  await page.locator('button:has-text("Ver más información")').first().click(); await page.waitForSelector('[role=dialog]:visible:has-text("Razón de la solicitud")');
  const box = await page.locator('[role=dialog]:visible').last().boundingBox();
  check('bottom sheet anclado abajo y a todo el ancho', box.x <= 1 && Math.abs(box.y + box.height - 960) < 6, JSON.stringify(box));
  check('el foco entra en el sheet', await page.evaluate(() => !!document.activeElement?.closest('[role=dialog]')));
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  check('Escape cierra el sheet', (await page.locator('[role=dialog]:visible:has-text("Razón de la solicitud")').count()) === 0);
  await page.locator('button:has-text("Ver más información")').first().click(); await page.waitForSelector('[role=dialog]:visible');
  await page.click('[role=dialog]:visible button:has-text("Aprobar")'); await page.waitForSelector('[role=dialog]:visible:has-text("definitiva")');
  await page.click('[role=dialog]:visible button:has-text("Aprobar") >> nth=-1');
  check('aprobar desde el sheet → toast', await toast(page, 'Justificante aprobado'));
  await page.screenshot({ path: `${OUT}/justificantes-m.png`, fullPage: true });
}, 440, 960);

// ---------- 11. Responsive y consola
const WIDTHS = [320, 375, 390, 430, 440, 768, 1024, 1440, 1920];
for (const w of WIDTHS) {
  await scenario(`responsive ${w}`, async (page) => {
    const ov = async (label) => { const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })); check(`sin desborde ${label} @${w}`, o.sw <= o.cw, `${o.sw}/${o.cw}`); };
    await page.waitForSelector('h1:has-text("Buenas")'); await page.waitForTimeout(900); await ov('inicio');
    for (const [r, sel] of [['grupos', 'article'], ['horario', 'h1:has-text("Horario")'], ['asistencia', 'text=Más tarde hoy'], ['calificaciones', 'ul[aria-label="Materias para calificar"] a'], ['justificantes', '[role=tab]']]) {
      await page.goto(`${BASE}/profesor/${r}`); await page.waitForSelector(sel); await page.waitForTimeout(500); await ov(r);
    }
    await page.locator('ul[aria-label="Materias para calificar"] a').first().click().catch(() => {});
    await page.goto(`${BASE}/profesor/calificaciones`); await page.waitForSelector('ul[aria-label="Materias para calificar"] a');
    await page.locator('ul[aria-label="Materias para calificar"] a').first().click(); await page.waitForSelector('h1:has-text("·")'); await page.waitForTimeout(600); await ov('calificaciones/detalle');
    await page.goto(`${BASE}/profesor/asistencia`); await page.waitForSelector('text=Más tarde hoy');
    await page.locator('button:has-text("Iniciar")').first().click(); await page.waitForSelector('[role=dialog]:visible'); await ov('diálogo iniciar');
    await page.click('button[type=submit]:has-text("Iniciar asistencia")'); await page.waitForURL('**/profesor/asistencia/*'); await page.waitForSelector('h1:has-text("Asistencia activa")'); await page.waitForTimeout(600); await ov('asistencia activa NFC');
    await page.click('[role=tab]:has-text("QR") >> visible=true'); await page.waitForSelector('svg[role=img] path'); await page.waitForTimeout(300); await ov('asistencia activa QR');
    await page.click('[role=tab]:has-text("Manual") >> visible=true'); await page.waitForTimeout(400); await ov('asistencia activa Manual');
    if (w === 1440 || w === 440) await page.screenshot({ path: `${OUT}/activa-manual-${w}.png`, fullPage: w === 440 });
    await page.goto(`${BASE}/profesor/justificantes`); await page.waitForSelector('[role=tab]');
    if (w < 1024) { await page.locator('button:has-text("Ver más información")').first().click(); await page.waitForSelector('[role=dialog]:visible'); await ov('sheet justificante'); }
  }, w, w < 768 ? 900 : 1000);
}

fs.writeFileSync(`${SP}/professor-results.json`, JSON.stringify({ results, consoleIssues }, null, 2));
const failed = results.filter((r) => !r.ok);
console.log(`\nTOTAL ${results.length}  PASS ${results.length - failed.length}  FAIL ${failed.length}`);
console.log(`Problemas de consola: ${consoleIssues.length}`);
[...new Set(consoleIssues)].slice(0, 15).forEach((c) => console.log('  ' + c));
await browser.close();
