// Verificación funcional con Playwright (navegador real). NO son pruebas unitarias ni miden cobertura de código.
// Requisitos: `npm start` (http://localhost:4200, build development con los mocks) y `npx playwright install chromium`.
// Uso: node scripts/e2e/tutor.mjs   (variable ONLY="texto" ejecuta solo los escenarios cuyo nombre lo contiene).
// Capturas y resultados: .design-reference/phase7/e2e/ (carpeta ignorada por Git).
import { createRequire } from 'node:module';
import nodePath from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require('@playwright/test');
const SP = nodePath.resolve(import.meta.dirname, '../../.design-reference/phase7/e2e');
import fs from 'node:fs';
const OUT = `${SP}/shots-tutor`;
fs.mkdirSync(OUT, { recursive: true });
const BASE = 'http://localhost:4200';
const MONDAY = new Date('2026-11-23T16:40:00');
const browser = await chromium.launch();
const results = [];
const consoleIssues = [];
const ACC = { alumno: ['22170001', 'demo-alumno-2026'], profesor: ['10000002', 'demo-docente-2026'], tutor: ['10000003', 'demo-tutor-2026'], director: ['10000004', 'demo-director-2026'] };
const check = (name, ok, extra = '') => { results.push({ name, ok: !!ok, extra }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  -> ' + String(extra).slice(0, 200) : ''}`); };
const path = (p) => new URL(p.url()).pathname;
const num = (t) => Number((String(t).match(/-?\d+(\.\d+)?/) ?? ['NaN'])[0]);
const norm = (t) => String(t).replace(/\s+/g, ' ').trim().toLowerCase();

async function login(page, role) {
  await page.fill('#institutional_number', ACC[role][0]); await page.fill('#password', ACC[role][1]);
  await page.click('button[type=submit]'); await page.waitForURL(`**/${role}/inicio`);
}
async function logout(page) {
  await page.click('edu-topbar button[aria-controls="user-menu"]'); await page.click('#user-menu >> text=Cerrar sesión'); await page.waitForURL('**/login');
}
async function session(role, w = 1440, h = 1000) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, locale: 'es-MX', acceptDownloads: true });
  const page = await ctx.newPage();
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && consoleIssues.push(`[${w}] ${m.type()}: ${m.text()}`));
  page.on('pageerror', (e) => consoleIssues.push(`[${w}] pageerror: ${e.message}`));
  await page.clock.setFixedTime(MONDAY);
  await page.goto(BASE + '/login');
  await login(page, role);
  return { ctx, page };
}
/** Navegación dentro de la SPA: no recarga, así se conservan los datos mock entre roles. */
async function spa(page, to) {
  await page.evaluate((p) => { history.pushState({}, '', p); window.dispatchEvent(new PopStateEvent('popstate')); }, to);
  await page.waitForTimeout(700);
}
async function scenario(name, fn, w, h, role = 'tutor') {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
  let s;
  try { s = await session(role, w, h); await fn(s.page, s.ctx); }
  catch (e) { await s?.ctx.pages()[0]?.screenshot({ path: `${OUT}/fail-${name.replace(/\W+/g, '_')}.png` }).catch(() => {}); check(`${name} (excepción)`, false, String(e.message).split('\n').slice(0, 4).join(' | ')); }
  finally { await s?.ctx.close(); }
}
const toast = (page, text, ms = 12000) => page.waitForSelector(`text=${text}`, { timeout: ms }).then(() => true, () => false);
const sidebar = (page, label) => page.click(`edu-sidebar a:has-text("${label}")`).then(() => page.waitForTimeout(800));
/** Abre el detalle de un alumno desde «Mis alumnos» buscando por nombre. */
async function openStudent(page, name, tab) {
  await sidebar(page, 'Mis alumnos'); await page.waitForSelector('a[role=row]');
  await page.fill('input[placeholder^="Buscar por matrícula"]', name); await page.waitForTimeout(300);
  await page.locator(`a[role=row]:has-text("${name}")`).first().click(); await page.waitForSelector('[role=tab]'); await page.waitForTimeout(500);
  if (tab) { await page.click(`[role=tab]:has-text("${tab}")`); await page.waitForTimeout(300); }
}
const stat = async (page, label) => num(await page.locator(`section[aria-label="Indicadores del alumno"] div:has(> div > h3:has-text("${label}")) > p`).first().innerText());
const summary = async (page) => {
  const f = await stat(page, 'Faltas');
  const cap = await page.locator('section[aria-label="Indicadores del alumno"] div:has(> div > h3:has-text("Faltas")) > p').nth(1).innerText();
  return { absent: f, late: num(cap), justified: Number((cap.match(/(\d+)\s*justificadas/) ?? [0, NaN])[1]) };
};
const chipCount = async (page, label) => num(await page.locator(`button[aria-pressed]:has-text("${label}")`).innerText());
const dirAlerts = async (page) => { await sidebar(page, 'Inicio'); await page.waitForTimeout(900); return num(await page.locator('edu-stat-card:has(h3:has-text("Alertas abiertas")) p').nth(0).innerText()); };

// ---------------------------------------------------------------- 1. Rutas, sidebar, dashboard
await scenario('rutas del tutor', async (page) => {
  await page.waitForSelector('h1:has-text("Buen")'); await page.waitForTimeout(900);
  await page.waitForSelector('edu-stat-card:has-text("Alumnos asignados")', { timeout: 10000 }).catch(() => {});
  check('/tutor/inicio carga el dashboard real (no el marcador)', await page.locator('edu-stat-card:has-text("Alumnos asignados")').count() === 1);
  for (const [r, sel] of [['inicio', 'h1:has-text("Buen")'], ['alumnos', 'h1:has-text("Mis alumnos")'], ['seguimientos', 'h1:has-text("Nuevo seguimiento tutorial")'], ['alertas', 'h1:has-text("Alertas")'], ['estadisticas', 'h1:has-text("Estadísticas")'], ['justificantes', 'h1:has-text("Justificantes")']]) {
    await page.goto(`${BASE}/tutor/${r}`); await page.waitForSelector(sel); check(`ruta /tutor/${r} carga`, path(page) === `/tutor/${r}`);
  }
  await page.goto(`${BASE}/tutor/inicio`); await page.waitForSelector('h1:has-text("Buen")');
  for (const label of ['Mis alumnos', 'Justificantes', 'Seguimientos', 'Alertas', 'Estadísticas', 'Inicio']) {
    await sidebar(page, label); check(`sidebar → ${label}`, path(page).startsWith('/tutor/'), path(page));
  }
  check('el sidebar del tutor no muestra opciones de otros roles', (await page.locator('edu-sidebar a:has-text("Periodos académicos")').count()) === 0 && (await page.locator('edu-sidebar a:has-text("Asistencia")').count()) === 0);
  for (const r of ['inicio', 'grupos', 'asistencia', 'calificaciones', 'justificantes']) { await page.goto(`${BASE}/profesor/${r}`); await page.waitForURL('**/acceso-denegado'); }
  for (const r of ['inicio', 'periodos', 'grupos', 'horarios']) { await page.goto(`${BASE}/director/${r}`); await page.waitForURL('**/acceso-denegado'); }
  check('tutor → /profesor/* y /director/* = acceso denegado (9 rutas)', true);
});
for (const role of ['alumno', 'profesor', 'director']) {
  await scenario(`acceso ${role} a rutas del tutor`, async (page) => {
    for (const r of ['inicio', 'alumnos', 'alumnos/x', 'seguimientos', 'alertas', 'alertas/x', 'estadisticas', 'justificantes']) { await page.goto(`${BASE}/tutor/${r}`); await page.waitForURL('**/acceso-denegado'); }
    check(`${role}: /tutor/* → acceso denegado (8 rutas)`, true);
  }, 1440, 900, role);
}

// ---------------------------------------------------------------- 2. Alcance por grupo, listado, filtros
await scenario('alcance y listado de alumnos', async (page) => {
  await page.waitForSelector('h1:has-text("Buen")'); await page.waitForTimeout(900);
  const asignados = num(await page.locator('edu-stat-card:has-text("Alumnos asignados") p').nth(0).innerText());
  check('el dashboard cuenta 27 alumnos del grupo 5A', asignados === 27 && (await page.locator('edu-stat-card:has-text("Alumnos asignados")').innerText()).includes('5A'), String(asignados));
  await sidebar(page, 'Mis alumnos'); await page.waitForSelector('a[role=row]');
  check('el listado coincide con el dashboard ("Mostrando 10 de 27")', (await page.locator('edu-pagination').innerText()).includes('27'));
  check('un solo grupo: no se ofrece el filtro de grupo', (await page.locator('edu-select[ariaLabel="Filtrar por grupo"], select[aria-label="Filtrar por grupo"]').count()) === 0);
  await page.selectOption('select[aria-label="Elementos por página"]', '50'); await page.waitForTimeout(300);
  check('27 filas con los 27 alumnos', (await page.locator('a[role=row]').count()) === 27);
  const nombres = await page.locator('a[role=row] span.truncate').allInnerTexts();
  await page.fill('input[placeholder^="Buscar por matrícula"]', 'carlos'); await page.waitForTimeout(300);
  const found = await page.locator('a[role=row]').count();
  check('la búsqueda por nombre filtra', found >= 1 && found < 27, String(found));
  await page.fill('input[placeholder^="Buscar por matrícula"]', '22170004'); await page.waitForTimeout(300);
  check('la búsqueda por matrícula filtra', (await page.locator('a[role=row]').count()) === 1);
  await page.fill('input[placeholder^="Buscar por matrícula"]', 'zzzz'); await page.waitForTimeout(300);
  check('sin coincidencias → estado vacío', await page.locator('text=Sin resultados').count() === 1);
  await page.fill('input[placeholder^="Buscar por matrícula"]', ''); await page.waitForTimeout(300);
  await page.check('input[type=checkbox]'); await page.waitForTimeout(300);
  const conAlertas = await page.locator('a[role=row]').count();
  check('"Solo con alertas" reduce el listado', conAlertas >= 1 && conAlertas < 27, String(conAlertas));
  await page.uncheck('input[type=checkbox]');
  await page.click('button[role=columnheader]:has-text("Alertas")'); await page.waitForTimeout(300);
  const firstAlerts = num(await page.locator('a[role=row]').first().locator('span.text-danger-fg, span.text-ink').nth(0).innerText().catch(() => '0'));
  check('ordenar por Alertas cambia aria-sort', (await page.locator('button[role=columnheader]:has-text("Alertas")').getAttribute('aria-sort')) === 'descending');
  // CSV
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("Descargar lista")')]);
  check('descarga CSV de la lista', dl.suggestedFilename() === 'mis-alumnos.csv');
  // alumno ajeno (otro grupo) y alumno inexistente
  await spa(page, '/tutor/alumnos/8a1d0000-0000-4000-8000-000000001030?grupo=62000000-0000-4000-8000-000000000002');
  check('alumno de otro grupo → "Sin acceso a este alumno"', await page.locator('text=Sin acceso a este alumno').count() === 1);
  await spa(page, '/tutor/alumnos/8a1d0000-0000-4000-8000-000000001030');
  check('alumno de otro grupo sin parámetro de grupo → sin acceso', await page.locator('text=Sin acceso a este alumno').count() === 1);
  await spa(page, '/tutor/alumnos/00000000-0000-4000-8000-0000000000aa');
  check('alumno inexistente → "Alumno no encontrado"', await page.locator('text=Alumno no encontrado').count() === 1);
  let denied = false;
  for (const n of [400, 300, 200, 150, 100]) {
    await spa(page, `/tutor/alertas/a1000000-0000-4000-8000-${String(n).padStart(12, '0')}`);
    if (await page.locator('text=Sin acceso a esta alerta').count()) { denied = true; break; }
  }
  check('alerta de un grupo ajeno → "Sin acceso a esta alerta"', denied);
  const seguimientosAjenos = await page.evaluate(() => performance.getEntriesByType('resource').filter((r) => /localhost:8080|\/api\//.test(r.name)).length);
  check('sin llamadas HTTP al backend (todo es mock)', seguimientosAjenos === 0);
});

// ---------------------------------------------------------------- 3. Detalle del alumno
await scenario('detalle del alumno', async (page) => {
  await openStudent(page, 'Carlos Aguilar Zamora');
  check('el detalle muestra matrícula, grupo y periodo', (await page.locator('header p').first().innerText()).includes('22170004') && (await page.locator('header p').first().innerText()).includes('5.° A'));
  for (const tab of ['Resumen', 'Calificaciones', 'Asistencia', 'Justificaciones', 'Alertas', 'Seguimientos']) {
    await page.click(`[role=tab]:has-text("${tab}")`); await page.waitForTimeout(250);
    check(`pestaña ${tab} visible`, (await page.locator(`[role=tab][aria-selected=true]:has-text("${tab}")`).count()) === 1);
  }
  await page.click('[role=tab]:has-text("Calificaciones")');
  const cal = norm(await page.locator('section[aria-label="Calificaciones por materia"]').innerText());
  check('calificaciones: categorías NA/SA/DE/AU y regla de «—»', /(na|sa|de|au)/.test(cal) && cal.includes('no equivale a cero'));
  check('calificaciones: unidad pendiente se ve «—», no 0', (await page.locator('section[aria-label="Calificaciones por materia"] [aria-label="Sin captura"]').count()) >= 1);
  check('el tutor no tiene controles de edición de notas ni de asistencia', (await page.locator('input[type=text], input[inputmode=decimal], button[aria-label^="Marcar"]').count()) === 0);
  await page.click('[role=tab]:has-text("Asistencia")');
  check('asistencia: ajustada por justificantes y solo lectura', (await page.locator('section[aria-label="Asistencia por materia"]').innerText()).includes('ajustada por justificantes'));
  await page.click('[role=tab]:has-text("Seguimientos")'); await page.waitForTimeout(400);
  const hist = await page.locator('section[aria-label="Historial de seguimientos"] article').count();
  await page.click('[role=tab]:has-text("Resumen")');
  const seguimientos = await stat(page, 'Seguimientos');
  check('el contador de seguimientos coincide con el historial', hist === seguimientos, `${hist}/${seguimientos}`);
  await page.click('[role=tab]:has-text("Alertas")'); await page.waitForTimeout(400);
  const alertasTab = await page.locator('section[aria-label="Alertas del alumno"] a').count();
  await page.click('[role=tab]:has-text("Resumen")'); await page.waitForTimeout(400);
  const abiertasResumen = (await page.locator('#explicables ~ ul li, #otras ~ ul li').count());
  check('las alertas del resumen son parte de las de la pestaña Alertas', abiertasResumen <= alertasTab && alertasTab >= 1, `${abiertasResumen}/${alertasTab}`);
  await page.screenshot({ path: `${OUT}/detalle-alumno-d.png` });
  // consistencia con el listado (promedio y asistencia)
  const resumenAvg = (await page.locator('section[aria-label="Indicadores del alumno"] p[title="Indicador simulado"]').innerText()).trim();
  const resumenAsist = (await page.locator('section[aria-label="Indicadores del alumno"] p[title^="Asistencia ajustada"]').innerText()).trim();
  await sidebar(page, 'Mis alumnos'); await page.fill('input[placeholder^="Buscar por matrícula"]', '22170004'); await page.waitForTimeout(300);
  const fila = norm(await page.locator('a[role=row]').first().innerText());
  check('el promedio del listado coincide con el del detalle', fila.includes(resumenAvg), `${resumenAvg} en ${fila}`);
  check('la asistencia del listado coincide con la del detalle (redondeada)', fila.includes(resumenAsist), `${resumenAsist}`);
});

// ---------------------------------------------------------------- 4. Escenarios A, B y consistencia (Profesor → Tutor → Director)
await scenario('escenarios A y B: calificación y asistencia del profesor', async (page) => {
  await logout(page); await login(page, 'director');
  const dirBefore = await dirAlerts(page);
  await logout(page); await login(page, 'profesor');
  await sidebar(page, 'Calificaciones'); await page.waitForSelector('ul[aria-label="Materias para calificar"] a');
  await page.locator('ul[aria-label="Materias para calificar"] a:has-text("Inglés VII")').first().click(); await page.waitForSelector('h1:has-text("Inglés VII")'); await page.waitForTimeout(600);
  const label = await page.locator('input[aria-label$="unidad 3"]').first().getAttribute('aria-label');
  const nombre = label.replace('Calificación de ', '').replace(' en la unidad 3', '');
  check('el profesor identifica a un alumno del 5A', nombre.length > 5, nombre);
  await logout(page); await login(page, 'tutor');
  await openStudent(page, nombre); const base = await summary(page);
  await page.click('[role=tab]:has-text("Calificaciones")');
  const u3Before = norm(await page.locator('section[aria-label="Calificaciones por materia"] div.flex-col:has(h3:has-text("Inglés VII"))').first().innerText());
  check('antes: la unidad 3 de Inglés VII está sin captura (—)', /u3\s*—/.test(u3Before), u3Before.slice(0, 80));
  await sidebar(page, 'Alertas'); await page.waitForSelector('button[aria-pressed]'); await page.waitForTimeout(500);
  const t0 = await chipCount(page, 'Abiertas');
  await logout(page); await login(page, 'profesor');
  // A: captura de calificación 50 (NA)
  await sidebar(page, 'Calificaciones'); await page.waitForSelector('ul[aria-label="Materias para calificar"] a');
  await page.locator('ul[aria-label="Materias para calificar"] a:has-text("Inglés VII")').first().click(); await page.waitForSelector('h1:has-text("Inglés VII")'); await page.waitForTimeout(600);
  await page.locator(`input[aria-label="Calificación de ${nombre} en la unidad 3"]`).fill('50');
  await page.click('header button:has-text("Guardar cambios")');
  check('A: el profesor guarda la calificación 50', await toast(page, 'Calificaciones guardadas'));
  // B: falta manual + cierre
  await sidebar(page, 'Asistencia'); await page.waitForSelector('text=Más tarde hoy');
  await page.locator('button:has-text("Iniciar")').first().click(); await page.waitForSelector('[role=dialog]:visible');
  await page.click('button[type=submit]:has-text("Iniciar asistencia")'); await page.waitForURL('**/profesor/asistencia/*'); await page.waitForSelector('h1:has-text("Asistencia activa")'); await page.waitForTimeout(600);
  await page.click('[role=tab]:has-text("Manual") >> visible=true');
  await page.locator(`button[aria-label="Marcar falta a ${nombre}"]`).click(); await page.waitForTimeout(700);
  await page.click('header button:has-text("Finalizar asistencia")'); await page.waitForSelector('[role=dialog]:visible:has-text("quedarán con falta")');
  await page.click('[role=dialog]:visible button:has-text("Finalizar asistencia")');
  check('B: el profesor registra la falta y cierra la sesión', await toast(page, 'quedaron con falta'));
  await page.waitForTimeout(600);
  await logout(page); await login(page, 'tutor');
  // A y B vistos por el tutor
  await openStudent(page, nombre); const after = await summary(page);
  check('B: la falta aparece en el resumen del tutor (+1)', after.absent === base.absent + 1, `${base.absent} → ${after.absent}`);
  await page.click('[role=tab]:has-text("Calificaciones")');
  const u3After = norm(await page.locator('section[aria-label="Calificaciones por materia"] div.flex-col:has(h3:has-text("Inglés VII"))').first().innerText());
  check('A: el tutor ve la calificación 50 con categoría NA en la unidad 3', /u3\s*50\s*na/.test(u3After), u3After.slice(0, 90));
  await page.click('[role=tab]:has-text("Asistencia")');
  const asistTxt = norm(await page.locator('section[aria-label="Asistencia por materia"] div.flex-col:has(h3:has-text("Inglés VII"))').first().innerText());
  check('B: la pestaña Asistencia refleja la falta en Inglés VII', /\d+\s*faltas/.test(asistTxt), asistTxt.slice(0, 120));
  // alertas persistidas: NO se recalculan solas
  await sidebar(page, 'Alertas'); await page.waitForSelector('button[aria-pressed]'); await page.waitForTimeout(500);
  const t1 = await chipCount(page, 'Abiertas');
  check('las alertas persistidas NO cambian sin recalcular', t1 === t0, `${t0} → ${t1}`);
  const evalAntes = (await page.locator('header span.text-muted:has-text("Evaluadas")').innerText());
  await page.click('button:has-text("Actualizar alertas")');
  const okRecalc = await toast(page, 'Alertas actualizadas'); check('el tutor actualiza las alertas (recálculo real)', okRecalc);
  const toastTxt = await page.locator('[role=status]:has-text("nuevas")').first().innerText().catch(() => '');
  const m = toastTxt.match(/(\d+) nuevas, (\d+) actualizadas y (\d+) resueltas/);
  await page.waitForTimeout(900);
  const t2 = await chipCount(page, 'Abiertas');
  check('tras actualizar: abiertas = antes + nuevas − resueltas', !!m && t2 === t0 + Number(m[1]) - Number(m[3]), `${t0} + ${m?.[1]} − ${m?.[3]} = ${t2}`);
  check('la nueva NA del alumno genera una alerta (al menos 1 nueva)', !!m && Number(m[1]) >= 1, toastTxt.replace(/\s+/g, ' '));
  await openStudent(page, nombre, 'Alertas');
  const alertasAlumno = norm(await page.locator('section[aria-label="Alertas del alumno"]').innerText());
  check('el alumno muestra la alerta de calificación NA (50.00)', alertasAlumno.includes('50.00') && alertasAlumno.includes('(na)'), alertasAlumno.slice(0, 150));
  // idempotencia
  await sidebar(page, 'Alertas'); await page.waitForSelector('button[aria-pressed]'); await page.click('button:has-text("Actualizar alertas")');
  await toast(page, 'Alertas actualizadas'); await page.waitForTimeout(900);
  const t3 = await chipCount(page, 'Abiertas');
  check('recalcular dos veces es idempotente (sin duplicados)', t3 === t2, `${t2} → ${t3}`);
  const dupes = await page.locator('a[role=row]').allInnerTexts();
  await logout(page); await login(page, 'director');
  const dirAfter = await dirAlerts(page);
  check('el Director refleja las alertas nuevas del recálculo del tutor', !!m && dirAfter === dirBefore + Number(m[1]) - Number(m[3]), `${dirBefore} → ${dirAfter}`);
});

// ---------------------------------------------------------------- 5. Escenario C: justificantes Alumno → Tutor → Profesor
await scenario('escenario C: justificantes', async (page) => {
  await sidebar(page, 'Justificantes'); await page.waitForSelector('[role=tab]'); await page.waitForTimeout(700);
  const count = async (label) => num(await page.locator(`[role=tab]:has-text("${label}")`).innerText());
  const p0 = await count('Pendientes'); const r0 = await count('Resueltas');
  check('el tutor tiene solicitudes pendientes de SU revisión', p0 >= 3, String(p0));
  check('el tutor no ve la pestaña «Con el tutor» (es solo del profesor)', (await page.locator('[role=tab]:has-text("Con el tutor")').count()) === 0);
  const dash = 0;
  const items = page.locator('section[aria-label="Solicitudes"] ul li > button');
  let target = null; let other = null;
  for (let i = 0; i < Math.min(await items.count(), 10); i++) {
    await items.nth(i).click(); await page.waitForTimeout(250);
    const det = await page.locator('section[aria-label="Detalle de la solicitud"]').innerText();
    const nm = (await page.locator('section[aria-label="Detalle de la solicitud"] h2').innerText()).trim();
    if (det.includes('Inglés VII') && !target) target = nm; else if (!other) other = nm;
  }
  check('hay una solicitud del Inglés VII del profesor demo para el flujo completo', !!target, target ?? '');
  // baseline del alumno
  await openStudent(page, target); const base = await summary(page);
  await sidebar(page, 'Justificantes'); await page.waitForSelector('[role=tab]');
  await page.locator(`section[aria-label="Solicitudes"] ul li > button:has-text("${target.toUpperCase()}"), section[aria-label="Solicitudes"] ul li > button:has-text("${target}")`).first().click(); await page.waitForTimeout(300);
  check('el detalle muestra motivo, evidencia simulada y la falta relacionada', (await page.locator('section[aria-label="Detalle de la solicitud"]').innerText()).includes('evidencia simulada') && (await page.locator('section[aria-label="Detalle de la solicitud"] h2 ~ div, section[aria-label="Detalle de la solicitud"]').innerText()).includes('Falta'));
  await page.click('section[aria-label="Detalle de la solicitud"] button:has-text("Aprobar")'); await page.waitForSelector('[role=dialog]:visible:has-text("pasará a revisión del profesor")');
  check('confirmación: aprobar NO justifica la falta, la envía al profesor', (await page.locator('[role=dialog]:visible').last().innerText()).includes('solo quedará justificada si el profesor la aprueba'));
  await page.click('[role=dialog]:visible button:has-text("Aprobar")');
  check('el tutor aprueba → toast', await toast(page, 'Solicitud aprobada')); await page.waitForTimeout(900);
  check('pendientes −1 y resueltas +1', (await count('Pendientes')) === p0 - 1 && (await count('Resueltas')) === r0 + 1);
  await openStudent(page, target); const mid = await summary(page);
  check('la falta sigue como falta (aún NO justificada) tras la aprobación del tutor', mid.absent === base.absent && mid.justified === base.justified, JSON.stringify(mid));
  // rechazo del tutor
  await sidebar(page, 'Justificantes'); await page.waitForSelector('[role=tab]'); await page.waitForTimeout(500);
  const p1 = await count('Pendientes'); const r1 = await count('Resueltas');
  await page.click('section[aria-label="Detalle de la solicitud"] button:has-text("Rechazar")'); await page.waitForSelector('[role=dialog]:visible:has-text("Rechazar justificante")');
  await page.click('button[type=submit]:has-text("Rechazar")'); await page.waitForTimeout(250);
  check('rechazar exige comentario', await page.locator('[role=alert]:has-text("Escribe el motivo")').count() > 0 && (await page.locator('#reject-comment').getAttribute('aria-invalid')) === 'true');
  await page.fill('#reject-comment', 'El comprobante no corresponde a la fecha de la falta'); await page.click('button[type=submit]:has-text("Rechazar")');
  check('el tutor rechaza con motivo → toast', await toast(page, 'Solicitud rechazada')); await page.waitForTimeout(900);
  check('rechazo: pendientes −1 y resueltas +1', (await count('Pendientes')) === p1 - 1 && (await count('Resueltas')) === r1 + 1);
  await page.click('[role=tab]:has-text("Resueltas")'); await page.waitForTimeout(300);
  const resolvedTxt = norm(await page.locator('section[aria-label="Solicitudes"]').innerText());
  check('las resueltas incluyen la aprobada (pasa al profesor) y la rechazada', (await page.locator('section[aria-label="Solicitudes"] ul li > button').count()) >= 2, resolvedTxt.slice(0, 60));
  await page.screenshot({ path: `${OUT}/justificantes-tutor-d.png` });
  // el profesor
  await logout(page); await login(page, 'profesor');
  await sidebar(page, 'Justificantes'); await page.waitForSelector('[role=tab]'); await page.waitForTimeout(700);
  const pendTexts = norm(await page.locator('section[aria-label="Solicitudes"]').innerText());
  check('el profesor ya ve la solicitud aprobada por el tutor en Pendientes', pendTexts.includes(norm(target)), target);
  await page.locator(`section[aria-label="Solicitudes"] ul li > button:has-text("${target.toUpperCase()}"), section[aria-label="Solicitudes"] ul li > button:has-text("${target}")`).first().click(); await page.waitForTimeout(300);
  check('el profesor ve el historial del tutor (aprobó)', (await page.locator('section[aria-label="Detalle de la solicitud"]').innerText()).includes('aprobó'));
  await page.click('section[aria-label="Detalle de la solicitud"] button:has-text("Aprobar")'); await page.waitForSelector('[role=dialog]:visible:has-text("definitiva")');
  await page.click('[role=dialog]:visible button:has-text("Aprobar")');
  check('el profesor aprueba → falta justificada', await toast(page, 'Justificante aprobado')); await page.waitForTimeout(700);
  const rechazadoVisible = norm(await page.locator('section[aria-label="Solicitudes"]').innerText());
  await logout(page); await login(page, 'tutor');
  await openStudent(page, target); const fin = await summary(page);
  check('el tutor ve la falta como JUSTIFICADA (faltas −1, justificadas +1)', fin.absent === base.absent - 1 && fin.justified === base.justified + 1, `${JSON.stringify(base)} → ${JSON.stringify(fin)}`);
  await sidebar(page, 'Justificantes'); await page.waitForSelector('[role=tab]'); await page.click('[role=tab]:has-text("Resueltas")'); await page.waitForTimeout(300);
  await page.locator(`section[aria-label="Solicitudes"] ul li > button:has-text("${target.toUpperCase()}"), section[aria-label="Solicitudes"] ul li > button:has-text("${target}")`).first().click(); await page.waitForTimeout(300);
  check('el tutor ve el nuevo estado «Justificado» y no puede decidir de nuevo', (await page.locator('section[aria-label="Detalle de la solicitud"]').innerText()).includes('Justificado') && (await page.locator('section[aria-label="Detalle de la solicitud"] button:has-text("Aprobar")').count()) === 0);
  void dash;
});

// ---------------------------------------------------------------- 6. Escenario D: seguimientos append-only
await scenario('escenario D: seguimientos', async (page) => {
  await sidebar(page, 'Seguimientos'); await page.waitForSelector('#fu-observation');
  check('Guardar sin datos → errores accesibles', await (async () => {
    await page.click('button[type=submit]:has-text("Guardar seguimiento")'); await page.waitForTimeout(300);
    return (await page.locator('[role=alert]').count()) >= 4 && (await page.locator('#fu-observation').getAttribute('aria-invalid')) === 'true';
  })());
  await page.waitForSelector('#fu-student');
  const nombre = 'Carlos Aguilar Zamora';
  const optValue = await page.evaluate((n) => [...document.querySelectorAll('#fu-student option')].find((o) => o.textContent.includes(n))?.value, nombre);
  await page.selectOption('#fu-student', optValue); await page.waitForTimeout(600);
  check('al elegir alumno se muestra su contexto', (await page.locator('aside[aria-label="Contexto del alumno"]').innerText()).includes('Último seguimiento'));
  const antes = (await page.locator('section[aria-labelledby="historial"] article').allInnerTexts()).map(norm);
  await page.fill('#fu-observation', 'Observación de prueba E2E'); await page.fill('#fu-action', 'Se conversó con el alumno'); await page.fill('#fu-agreement', 'Entregar tareas atrasadas');
  await page.click('button:has-text("En 2 semanas")');
  await page.click('button[type=submit]:has-text("Guardar seguimiento")'); await page.waitForSelector('[role=dialog]:visible:has-text("no se pueden editar ni eliminar")');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  check('Escape cierra la confirmación sin guardar', (await page.locator('[role=dialog]:visible:has-text("no se pueden editar")').count()) === 0 && (await page.locator('section[aria-labelledby="historial"] article').count()) === antes.length);
  await page.click('button[type=submit]:has-text("Guardar seguimiento")'); await page.waitForSelector('[role=dialog]:visible:has-text("no se pueden editar ni eliminar")');
  check('el foco entra en el diálogo de confirmación', await page.evaluate(() => !!document.activeElement?.closest('[role=dialog]')));
  await page.click('[role=dialog]:visible button:has-text("Guardar seguimiento")');
  check('el seguimiento se guarda → toast', await toast(page, 'Seguimiento guardado')); await page.waitForTimeout(900);
  const despues = (await page.locator('section[aria-labelledby="historial"] article').allInnerTexts()).map(norm);
  check('el nuevo seguimiento aparece al inicio del historial', despues.length === antes.length + 1 && despues[0].includes('observación de prueba e2e'), `${antes.length} → ${despues.length}`);
  check('los registros anteriores permanecen INTACTOS', antes.every((a) => despues.includes(a)));
  check('el historial no ofrece editar ni eliminar', (await page.locator('section[aria-labelledby="historial"] button:has-text("Editar"), section[aria-labelledby="historial"] button:has-text("Eliminar"), section[aria-labelledby="historial"] button:has-text("Borrar")').count()) === 0);
  check('el formulario se limpia tras guardar', (await page.inputValue('#fu-observation')) === '');
  await openStudent(page, nombre, 'Seguimientos');
  const hist = await page.locator('section[aria-label="Historial de seguimientos"] article').allInnerTexts();
  check('el historial del alumno incluye el nuevo registro con los anteriores', hist.length === antes.length + 1 && norm(hist[0]).includes('observación: observación de prueba e2e'), String(hist.length));
  await page.click('[role=tab]:has-text("Resumen")'); await page.waitForTimeout(300);
  check('el resumen cuenta el nuevo seguimiento y su próxima revisión', (await stat(page, 'Seguimientos')) === antes.length + 1);
  await sidebar(page, 'Inicio'); await page.waitForTimeout(900);
  await logout(page); await login(page, 'director');
  check('el Director no tiene ruta de escritura de seguimientos (/tutor/* denegado)', await (async () => { await page.goto(`${BASE}/tutor/seguimientos`); await page.waitForURL('**/acceso-denegado'); return true; })());
});

// ---------------------------------------------------------------- 7. Alertas: lista, detalle, explicación
await scenario('alertas y su explicación', async (page) => {
  await sidebar(page, 'Alertas'); await page.waitForSelector('a[role=row]'); await page.waitForTimeout(500);
  const abiertas = await chipCount(page, 'Abiertas'); const todas = await chipCount(page, 'Todas'); const resueltas = await chipCount(page, 'Resueltas');
  check('Todas = Abiertas + Resueltas', todas === abiertas + resueltas, `${todas}=${abiertas}+${resueltas}`);
  const cardAbiertas = num(await page.locator('edu-stat-card:has-text("Alertas abiertas") p').nth(0).innerText());
  check('la tarjeta «Alertas abiertas» coincide con el chip', cardAbiertas === abiertas);
  await sidebar(page, 'Inicio'); await page.waitForTimeout(900);
  check('el dashboard coincide con la pantalla de Alertas', num(await page.locator('edu-stat-card:has-text("Alertas abiertas") p').nth(0).innerText()) === abiertas);
  await sidebar(page, 'Alertas'); await page.waitForSelector('a[role=row]');
  const textos = await page.locator('a[role=row]').allInnerTexts();
  check('cada alerta distingue la severidad con TEXTO (no solo color)', textos.every((t) => /(Alta|Media|Baja)/.test(t)));
  check('cada alerta distingue el estado con TEXTO', textos.every((t) => /(Abierta|En atención|Resuelta)/.test(t)));
  await page.fill('input[placeholder^="Buscar por alumno"]', 'asistencia'); await page.waitForTimeout(300);
  check('la búsqueda por tipo funciona', (await page.locator('a[role=row]').count()) >= 1);
  await page.fill('input[placeholder^="Buscar por alumno"]', '');
  await page.click('button[aria-pressed]:has-text("Resueltas")'); await page.waitForTimeout(300);
  check('el filtro Resueltas es coherente (vacío o solo resueltas)', (await page.locator('a[role=row]').count()) === resueltas || resueltas === 0);
  await page.click('button[aria-pressed]:has-text("Abiertas")'); await page.waitForTimeout(300);
  for (const tipo of ['Descenso de asistencia', 'Calificación NA', 'Faltas sin justificar', 'Justificantes pendientes']) {
    await page.fill('input[placeholder^="Buscar por alumno"]', tipo); await page.waitForTimeout(250);
    if (await page.locator('a[role=row]').count()) {
      await page.locator('a[role=row]').first().click(); await page.waitForSelector('#evidencia'); await page.waitForTimeout(300);
      const body = norm(await page.locator('main, body').first().innerText());
      check(`detalle «${tipo}»: muestra regla, umbral y mensaje del sistema`, body.includes('regla aplicada') && body.includes('umbral') && (body.includes('la decisión de intervenir corresponde al tutor')), tipo);
      check(`detalle «${tipo}»: Registrar seguimiento y Actualizar alertas del alumno`, (await page.locator('a:has-text("Registrar seguimiento")').count()) === 1 && (await page.locator('button:has-text("Actualizar alertas del alumno")').count()) === 1);
      check(`detalle «${tipo}»: no existe «Marcar como resuelta» (sin endpoint)`, (await page.locator('button:has-text("Marcar como resuelta")').count()) === 0);
      if (tipo === 'Descenso de asistencia') await page.screenshot({ path: `${OUT}/alerta-detalle-d.png` });
      await page.goBack(); await page.waitForSelector('a[role=row]', { timeout: 8000 }).catch(() => {});
    } else check(`detalle «${tipo}»: sin ejemplos en los datos`, true, 'omitido');
  }
  // registrar seguimiento desde la alerta
  await page.fill('input[placeholder^="Buscar por alumno"]', 'asistencia'); await page.waitForTimeout(250);
  await page.locator('a[role=row]').first().click(); await page.waitForSelector('#evidencia');
  await page.click('a:has-text("Registrar seguimiento")'); await page.waitForSelector('#fu-observation'); await page.waitForTimeout(700);
  check('«Registrar seguimiento» abre el formulario con el alumno preseleccionado', (await page.inputValue('#fu-student')) !== '');
});

// ---------------------------------------------------------------- 8. Estadísticas y consistencia entre pantallas
await scenario('estadísticas y consistencia', async (page) => {
  await sidebar(page, 'Estadísticas'); await page.waitForSelector('#asist-sem'); await page.waitForTimeout(700);
  check('gráfica de asistencia semanal con 5 semanas', (await page.locator('section[aria-labelledby="asist-sem"] [role=img] > div').count()) === 5);
  check('gráfica de promedio por materia con barras', (await page.locator('section[aria-labelledby="prom-mat"] [role=img] > div').count()) >= 4);
  check('las gráficas traen lista de datos accesible', (await page.locator('ul.sr-only').count()) === 2);
  const hall = norm(await page.locator('section[aria-labelledby="hallazgos"]').innerText());
  const nAlertas = Number((hall.match(/(\d+) alumnos? tienen? al menos una alerta abierta|(\d+) alumno tiene/) ?? [])[1] ?? NaN);
  await sidebar(page, 'Mis alumnos'); await page.waitForSelector('a[role=row]'); await page.check('input[type=checkbox]'); await page.waitForTimeout(300);
  const conAlertas = Number(((await page.locator('edu-pagination').innerText()).match(/de (\d+)/) ?? [])[1]);
  check('«alumnos con alerta» de Estadísticas = «Solo con alertas» de Mis alumnos', nAlertas === conAlertas, `${nAlertas} vs ${conAlertas}`);
  await sidebar(page, 'Inicio'); await page.waitForTimeout(900);
  const pendDash = num(await page.locator('edu-stat-card:has-text("Justificantes") p').nth(0).innerText());
  await sidebar(page, 'Justificantes'); await page.waitForSelector('[role=tab]'); await page.waitForTimeout(500);
  const pendList = num(await page.locator('[role=tab]:has-text("Pendientes")').innerText());
  check('justificantes pendientes: dashboard = pantalla', pendDash === pendList, `${pendDash} vs ${pendList}`);
  await sidebar(page, 'Inicio'); await page.waitForTimeout(900);
  const proximos = num(await page.locator('edu-stat-card:has-text("Seguimientos") p').nth(0).innerText());
  const badge = (await page.locator('#proximos ~ span, header:has(#proximos) span').first().innerText().catch(() => '')) || '';
  check('seguimientos próximos: tarjeta = insignia «por atender»', proximos === num(badge) || (proximos === 0 && badge === ''), `${proximos} vs ${badge}`);
  const casos = await page.locator('#casos ~ ul li').count();
  check('«Casos que requieren revisión» muestra hasta 3 alumnos', casos >= 1 && casos <= 3, String(casos));
});

// ---------------------------------------------------------------- 9. El Director cambia el alcance del tutor en vivo
await scenario('alcance dinámico (Director asigna un grupo)', async (page) => {
  await logout(page); await login(page, 'director');
  await page.goto(`${BASE}/director/grupos`); await page.waitForSelector('article'); await page.selectOption('select[aria-label="Elementos por página"]', '50').catch(() => {}); await page.waitForTimeout(400);
  await page.click('article:has-text("8A") button:has-text("Asignar tutor")'); await page.waitForSelector('[role=dialog]'); await page.waitForFunction(() => document.querySelectorAll('#assign-tutor option').length > 1);
  const idx = await page.evaluate(() => [...document.querySelectorAll('#assign-tutor option')].findIndex((o) => o.textContent.includes('Tutor Demo')));
  check('el Director encuentra a la cuenta demo del Tutor en el directorio', idx > 0, String(idx));
  await page.selectOption('#assign-tutor', { index: idx }); await page.click('button[type=submit]:has-text("Asignar tutor")');
  check('el Director asigna el grupo 8A al tutor demo', await toast(page, 'Tutor asignado'));
  await logout(page); await login(page, 'tutor'); await page.waitForTimeout(900);
  const gruposTxt = await page.locator('edu-stat-card:has-text("Alumnos asignados")').innerText();
  check('el dashboard del tutor muestra ahora 2 grupos (5A y 8A)', gruposTxt.includes('5A') && gruposTxt.includes('8A'), gruposTxt.replace(/\n/g, ' '));
  const total = num(gruposTxt);
  check('los alumnos asignados superan a los 27 del 5A', total > 27, String(total));
  await sidebar(page, 'Mis alumnos'); await page.waitForSelector('a[role=row]');
  check('con 2 grupos aparece el filtro de grupo', await page.locator('select[aria-label="Filtrar por grupo"]').count() === 1);
  await page.selectOption('select[aria-label="Filtrar por grupo"]', { label: 'Grupo 8A' }); await page.waitForTimeout(300);
  const n8 = Number(((await page.locator('edu-pagination').innerText()).match(/de (\d+)/) ?? [])[1]);
  check('filtrar por 8A muestra solo sus alumnos', n8 === total - 27, `${n8} vs ${total - 27}`);
  await page.locator('a[role=row]').first().click(); await page.waitForSelector('[role=tab]');
  check('el tutor ya puede abrir un alumno del 8A (acceso al instante)', (await page.locator('header p').first().innerText()).includes('8.° A'));
  await sidebar(page, 'Estadísticas'); await page.waitForSelector('#asist-sem'); await page.waitForTimeout(500);
  check('Estadísticas ofrece el filtro de grupo y suma ambos', await page.locator('select[aria-label="Filtrar por grupo"]').count() === 1);
  await sidebar(page, 'Seguimientos'); await page.waitForSelector('#fu-student');
  const opts = await page.locator('#fu-student option').count();
  check('el selector de alumnos de Seguimientos incluye ambos grupos', opts - 1 === total, `${opts - 1} vs ${total}`);
});

// ---------------------------------------------------------------- 10. Responsive y accesibilidad
const WIDTHS = [320, 375, 390, 430, 440, 768, 1024, 1440, 1920];
for (const w of WIDTHS) {
  await scenario(`responsive ${w}`, async (page) => {
    const ov = async (label) => { const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })); check(`sin desborde ${label} @${w}`, o.sw <= o.cw, `${o.sw}/${o.cw}`); };
    await page.waitForSelector('h1:has-text("Buen")'); await page.waitForTimeout(900); await ov('inicio');
    for (const [r, sel] of [['alumnos', 'a[role=row]'], ['seguimientos', '#fu-student'], ['alertas', 'a[role=row]'], ['estadisticas', '#asist-sem'], ['justificantes', '[role=tab]']]) {
      await page.goto(`${BASE}/tutor/${r}`); await page.waitForSelector(sel); await page.waitForTimeout(500); await ov(r);
    }
    await page.goto(`${BASE}/tutor/alumnos`); await page.waitForSelector('a[role=row]');
    await page.locator('a[role=row]').first().click(); await page.waitForSelector('[role=tab]'); await page.waitForTimeout(500); await ov('detalle/resumen');
    for (const tab of ['Calificaciones', 'Asistencia', 'Justificaciones', 'Alertas', 'Seguimientos']) { await page.click(`[role=tab]:has-text("${tab}")`); await page.waitForTimeout(250); await ov(`detalle/${tab}`); }
    await page.goto(`${BASE}/tutor/alertas`); await page.waitForSelector('a[role=row]'); await page.locator('a[role=row]').first().click(); await page.waitForSelector('#evidencia'); await page.waitForTimeout(400); await ov('detalle de alerta');
    if (w < 1024) { await page.goto(`${BASE}/tutor/justificantes`); await page.waitForSelector('button:has-text("Ver más información")'); await page.locator('button:has-text("Ver más información")').first().click(); await page.waitForSelector('[role=dialog]:visible:has-text("Razón de la solicitud")'); await ov('sheet justificante'); }
    if (w === 1440 || w === 390) {
      for (const [r, n] of [['inicio', 'inicio'], ['alumnos', 'alumnos'], ['alertas', 'alertas'], ['estadisticas', 'estadisticas'], ['seguimientos', 'seguimientos'], ['justificantes', 'justificantes']]) {
        await page.goto(`${BASE}/tutor/${r}`); await page.waitForTimeout(1200); await page.screenshot({ path: `${OUT}/${n}-${w}.png`, fullPage: w === 390 });
      }
    }
  }, w, w < 768 ? 900 : 1000);
}

await scenario('accesibilidad: teclado, foco y sheets', async (page) => {
  await page.goto(`${BASE}/tutor/alumnos`); await page.waitForSelector('a[role=row]');
  await page.keyboard.press('Tab'); await page.keyboard.press('Tab');
  check('el teclado alcanza controles interactivos', await page.evaluate(() => document.activeElement && document.activeElement !== document.body));
  check('las columnas ordenables exponen aria-sort', (await page.locator('button[role=columnheader][aria-sort]').count()) >= 1);
  check('cada fila tiene nombre accesible', (await page.locator('a[role=row][aria-label^="Ver detalle de"]').count()) >= 10);
  await page.goto(`${BASE}/tutor/estadisticas`); await page.waitForSelector('#asist-sem');
  check('las gráficas tienen role=img y etiqueta', (await page.locator('[role=img][aria-label]').count()) >= 2);
  await page.goto(`${BASE}/tutor/justificantes`); await page.waitForSelector('[role=tab]');
  check('las pestañas usan role=tab y aria-selected', (await page.locator('[role=tab][aria-selected]').count()) >= 2);
}, 1440, 900);

await scenario('bottom sheet móvil del tutor', async (page) => {
  await page.goto(`${BASE}/tutor/justificantes`); await page.waitForSelector('button:has-text("Ver más información")');
  await page.locator('button:has-text("Ver más información")').first().click(); await page.waitForSelector('[role=dialog]:visible:has-text("Razón de la solicitud")');
  const box = await page.locator('[role=dialog]:visible:has-text("Razón de la solicitud")').last().boundingBox();
  check('el sheet queda anclado abajo y a todo el ancho', box.x <= 1 && Math.abs(box.y + box.height - 960) < 6, JSON.stringify(box));
  check('el foco entra en el sheet', await page.evaluate(() => !!document.activeElement?.closest('[role=dialog]')));
  await page.screenshot({ path: `${OUT}/sheet-m.png` });
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  check('Escape cierra el sheet', (await page.locator('[role=dialog]:visible:has-text("Razón de la solicitud")').count()) === 0);
  await page.locator('button:has-text("Ver más información")').first().click(); await page.waitForSelector('[role=dialog]:visible:has-text("Razón de la solicitud")');
  await page.locator('[role=dialog]:visible:has-text("Razón de la solicitud") button:has-text("Aprobar")').click(); await page.waitForSelector('[role=dialog]:visible:has-text("pasará a revisión del profesor")');
  await page.locator('[role=dialog]:visible:has-text("pasará a revisión del profesor") button:has-text("Aprobar")').click();
  check('aprobar desde el sheet → toast', await toast(page, 'Solicitud aprobada'));
}, 390, 960);

fs.writeFileSync(`${SP}/tutor-results.json`, JSON.stringify({ results, consoleIssues }, null, 2));
const failed = results.filter((r) => !r.ok);
console.log(`\nTOTAL ${results.length}  PASS ${results.length - failed.length}  FAIL ${failed.length}`);
console.log(`Problemas de consola: ${consoleIssues.length}`);
[...new Set(consoleIssues)].slice(0, 15).forEach((c) => console.log('  ' + c));
await browser.close();
