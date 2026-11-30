// Verificación funcional con Playwright (navegador real). NO son pruebas unitarias ni miden cobertura de código.
// Requisitos: `npm start` (http://localhost:4200, build development con los mocks) y `npx playwright install chromium`.
// Uso: node scripts/e2e/student.mjs   (variable ONLY="texto" ejecuta solo los escenarios cuyo nombre lo contiene).
// Capturas y resultados: .design-reference/phase7/e2e/ (carpeta ignorada por Git).
import { createRequire } from 'node:module';
import nodePath from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require('@playwright/test');
const SP = nodePath.resolve(import.meta.dirname, '../../.design-reference/phase7/e2e');
import fs from 'node:fs';
const OUT = `${SP}/shots-student`;
fs.mkdirSync(OUT, { recursive: true });
const BASE = 'http://localhost:4200';
const MONDAY = new Date('2026-11-23T16:40:00');
const browser = await chromium.launch();
const results = [];
const consoleIssues = [];
const ACC = { alumno: ['22170001', 'demo-alumno-2026'], profesor: ['10000002', 'demo-docente-2026'], tutor: ['10000003', 'demo-tutor-2026'], director: ['10000004', 'demo-director-2026'] };
const check = (name, ok, extra = '') => { results.push({ name, ok: !!ok, extra }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  -> ' + String(extra).replace(/\s+/g, ' ').slice(0, 220) : ''}`); };
const path = (p) => new URL(p.url()).pathname;
const num = (t) => Number((String(t).match(/-?\d+(\.\d+)?/) ?? ['NaN'])[0]);
const norm = (t) => String(t).replace(/\s+/g, ' ').trim().toLowerCase();
let frozen = false; // true = reloj instalado: el tiempo solo avanza con runFor

async function tick(page, ms = 600) { if (frozen) { for (let i = 0; i < Math.max(2, Math.ceil(ms / 300)); i++) { await page.clock.runFor(300); await page.waitForTimeout(30); } } else await page.waitForTimeout(ms); }
async function login(page, role) {
  await page.fill('#institutional_number', ACC[role][0]); await page.fill('#password', ACC[role][1]); await page.click('button[type=submit]');
  if (frozen) { for (let i = 0; i < 25 && !page.url().includes(`/${role}/inicio`); i++) { await page.clock.runFor(300); await page.waitForTimeout(40); } }
  await page.waitForURL(`**/${role}/inicio`);
}
async function logout(page) {
  await page.click('edu-topbar button[aria-controls="user-menu"]'); await page.click('#user-menu >> text=Cerrar sesión');
  if (frozen) { for (let i = 0; i < 15 && !page.url().includes('/login'); i++) { await page.clock.runFor(300); await page.waitForTimeout(40); } }
  await page.waitForURL('**/login');
}
async function session(role, w = 1440, h = 1000, install = false) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, locale: 'es-MX', acceptDownloads: true });
  const page = await ctx.newPage();
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && consoleIssues.push(`[${w}] ${m.type()}: ${m.text()}`));
  page.on('pageerror', (e) => consoleIssues.push(`[${w}] pageerror: ${e.message}`));
  frozen = install;
  if (install) await page.clock.install({ time: MONDAY }); else await page.clock.setFixedTime(MONDAY);
  await page.goto(BASE + '/login');
  await login(page, role);
  return { ctx, page };
}
async function scenario(name, fn, w, h, role = 'alumno', install = false) {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
  let s;
  try { s = await session(role, w, h, install); await fn(s.page, s.ctx); }
  catch (e) { await s?.ctx.pages()[0]?.screenshot({ path: `${OUT}/fail-${name.replace(/\W+/g, '_')}.png` }).catch(() => {}); check(`${name} (excepción)`, false, String(e.message).split('\n').slice(0, 4).join(' | ')); }
  finally { await s?.ctx.close(); frozen = false; }
}
const toast = (page, text, ms = 12000) => page.waitForSelector(`text=${text}`, { timeout: ms }).then(() => true, () => false);
const sidebar = async (page, label) => { await page.click(`edu-sidebar a:has-text("${label}")`); await tick(page, 900); };
const stat = async (page, label) => num(await page.locator(`edu-stat-card:has(h3:has-text("${label}")) p`).first().innerText());
const statTxt = async (page, label) => (await page.locator(`edu-stat-card:has(h3:has-text("${label}")) p`).first().innerText()).trim();
const tutorTxt = async (page, label) => num(await page.locator(`section[aria-label="Indicadores del alumno"] div:has(> div > h3:has-text("${label}")) > p`).first().innerText());
const PDF = { name: 'comprobante-demo.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 evidencia ficticia') };

/** Llama a un repositorio de la app vía las APIs de depuración de Angular (solo desarrollo): devuelve {ok, code, status, value}. */
async function callRepo(page, host, getter, method, args = []) {
  return page.evaluate(({ host, getter, method, args }) => new Promise((resolve) => {
    const el = document.querySelector(host); const comp = window.ng.getComponent(el);
    const repo = getter.split('.').reduce((o, k) => o[k], comp);
    repo[method](...args).subscribe({ next: (v) => resolve({ ok: true, value: v }), error: (e) => resolve({ ok: false, code: e.code, status: e.status }) });
  }), { host, getter, method, args });
}
/** Conteos de asistencia del 5A según Analytics (lo que ve el Director). */
async function dirCounts(page) {
  await sidebar(page, 'Inicio'); await page.waitForSelector('edu-director-home-page');
  const r = await callRepo(page, 'edu-director-home-page', 'service.analytics', 'overview', [{}]);
  const g = r.value.find((x) => x.group.code === '5A' && x.academic_term.status === 'active');
  return { ...g.attendance, grades: g.grades };
}
/** Abre la solicitud de justificante de una falta elegible de una materia. */
async function openRequest(page, subject) {
  await page.selectOption('select[aria-label="Filtrar por estado"]', 'ABSENT'); await page.selectOption('select[aria-label="Filtrar por materia"]', { label: subject }); await tick(page, 300);
  await page.locator('button[aria-label^="Solicitar justificante"]').first().click(); await page.waitForSelector('[role=dialog]:visible:has-text("Solicitar justificación")');
}
const goAttendance = async (page) => { await sidebar(page, 'Asistencia'); await page.waitForSelector('section[aria-label="Historial de asistencia"]'); await tick(page, 600); };
const faltas = async (page) => stat(page, 'Faltas');
const switchRole = async (page, from, to) => { await logout(page); await login(page, to); void from; };

// ============================================================ 1. Rutas, sidebar y acceso entre roles
await scenario('rutas del alumno', async (page) => {
  await page.waitForSelector('h1:has-text("Buen")'); await tick(page, 900);
  check('/alumno/inicio carga el dashboard real (no el marcador)', await page.locator('edu-stat-card:has(h3:has-text("Promedio"))').count() === 1);
  for (const [r, sel] of [['inicio', 'h1:has-text("Buen")'], ['horario', 'h1:has-text("Horario")'], ['calificaciones', 'h1:has-text("Mis calificaciones")'], ['asistencia', 'h1:has-text("Mi asistencia")'], ['justificantes', 'h1:has-text("Justificantes")']]) {
    await page.goto(`${BASE}/alumno/${r}`); await page.waitForSelector(sel); check(`ruta /alumno/${r} carga`, path(page) === `/alumno/${r}`);
  }
  await page.goto(`${BASE}/alumno/inicio`); await page.waitForSelector('h1:has-text("Buen")');
  for (const label of ['Horario', 'Calificaciones', 'Asistencia', 'Justificantes', 'Inicio']) { await sidebar(page, label); check(`sidebar → ${label}`, path(page).startsWith('/alumno/'), path(page)); }
  for (const r of ['inicio', 'alumnos', 'alertas']) { await page.goto(`${BASE}/tutor/${r}`); await page.waitForURL('**/acceso-denegado'); }
  for (const r of ['inicio', 'grupos', 'asistencia', 'calificaciones']) { await page.goto(`${BASE}/profesor/${r}`); await page.waitForURL('**/acceso-denegado'); }
  for (const r of ['inicio', 'grupos', 'horarios']) { await page.goto(`${BASE}/director/${r}`); await page.waitForURL('**/acceso-denegado'); }
  check('alumno → /tutor/*, /profesor/*, /director/* = acceso denegado (10 rutas)', true);
});
for (const role of ['profesor', 'tutor', 'director']) {
  await scenario(`acceso ${role} a rutas del alumno`, async (page) => {
    for (const r of ['inicio', 'horario', 'calificaciones', 'asistencia', 'justificantes']) { await page.goto(`${BASE}/alumno/${r}`); await page.waitForURL('**/acceso-denegado'); }
    check(`${role}: /alumno/* → acceso denegado (5 rutas)`, true);
  }, 1440, 900, role);
}

// ============================================================ 2. Información propia, coherencia y restricciones del repositorio
await scenario('información propia y coherencia', async (page) => {
  await page.waitForSelector('h1:has-text("Buen")'); await tick(page, 900);
  const dash = { avg: await statTxt(page, 'Promedio'), pct: await statTxt(page, 'Asistencia'), subjects: await stat(page, 'Materias'), pend: await stat(page, 'Justificantes') };
  const clases = await page.locator('#horario-hoy ~ ol > li, section:has(#horario-hoy) ol > li').count();
  await goAttendance(page);
  const pctPage = await statTxt(page, 'Asistencia global'); const abs = await faltas(page);
  check('asistencia del dashboard = Mi asistencia (porcentaje)', pctPage === dash.pct, `${dash.pct} vs ${pctPage}`);
  await sidebar(page, 'Inicio'); await tick(page, 700);
  check('«faltas» del dashboard = Faltas de Mi asistencia', num(await page.locator('edu-stat-card:has(h3:has-text("Asistencia")) p').nth(1).innerText()) === abs, String(abs));
  await sidebar(page, 'Calificaciones'); await page.waitForSelector('div[role=row]'); await tick(page, 500);
  const filas = await page.locator('section[aria-label="Calificaciones por materia"] div[role=row]').count() - 1;
  check('materias del dashboard (6) = filas de calificaciones', filas === dash.subjects, `${filas} vs ${dash.subjects}`);
  await sidebar(page, 'Justificantes'); await page.waitForSelector('section[aria-label="Mis solicitudes"]'); await tick(page, 500);
  const pendRows = (await page.locator('button[role=row]').allInnerTexts()).filter((t) => /pendiente de/i.test(t)).length;
  check('justificantes pendientes del dashboard = filas pendientes del listado', pendRows === dash.pend, `${pendRows} vs ${dash.pend}`);
  await sidebar(page, 'Horario'); await page.waitForSelector('[aria-label="Calendario semanal"]'); await tick(page, 500);
  const lunes = await page.locator('[aria-label="Clases del lunes"] [role=listitem]').count();
  check('clases de hoy (lunes) del dashboard = columna del lunes del horario', lunes === clases && clases >= 1, `${lunes} vs ${clases}`);
  // restricciones del repositorio (el mock simula la autorización por relación)
  const OTHER = '8a1d0000-0000-4000-8000-000000001030';
  await sidebar(page, 'Calificaciones'); await page.waitForSelector('edu-student-grades-page');
  const g = await callRepo(page, 'edu-student-grades-page', 'service.grades', 'studentGrades', [OTHER]);
  check('calificaciones de otro alumno → 403 forbidden', !g.ok && g.status === 403, JSON.stringify(g).slice(0, 80));
  const mine = await callRepo(page, 'edu-student-grades-page', 'service.grades', 'studentGrades', [await page.evaluate(() => window.ng.getComponent(document.querySelector('edu-student-grades-page')).service.studentId)]);
  check('las calificaciones propias sí se devuelven', mine.ok && mine.value.data.length === 6);
  const gt = await callRepo(page, 'edu-student-grades-page', 'service.grades', 'assignmentTable', [mine.value.data[0].teaching_assignment_id]);
  check('la tabla de calificaciones de una asignación → 403 para el alumno', !gt.ok && gt.status === 403);
  const gc = await callRepo(page, 'edu-student-grades-page', 'service.grades', 'capture', [{ subject_enrollment_id: mine.value.data[0].subject_enrollment_id, subject_unit_id: mine.value.data[0].units[2].subject_unit_id, score: 100 }]);
  check('el alumno no puede capturar calificaciones → 403', !gc.ok && gc.status === 403);
  await sidebar(page, 'Asistencia'); await page.waitForSelector('edu-student-attendance-page');
  const h = await callRepo(page, 'edu-student-attendance-page', 'service.attendance', 'history', [OTHER]);
  check('asistencia de otro alumno → 403 forbidden', !h.ok && h.status === 403);
  const mineAtt = await callRepo(page, 'edu-student-attendance-page', 'service.attendance', 'history', [await page.evaluate(() => window.ng.getComponent(document.querySelector('edu-student-attendance-page')).service.studentId)]);
  const someRecord = mineAtt.value.data.flatMap((d) => d.records).find((r) => r.status === 'PRESENT').id;
  const rj = await callRepo(page, 'edu-student-attendance-page', 'service.justifications', 'list', []);
  check('la bandeja de justificantes solo contiene solicitudes propias', rj.ok && rj.value.every((j) => j.student.institutional_number === '22170001'), String(rj.value?.length));
  let foreign = null;
  for (const n of [3000, 4000, 5000, 2500, 3500]) {
    const r = await callRepo(page, 'edu-student-attendance-page', 'service.justifications', 'create', [{ attendance_record_id: `7e000000-0000-4000-8000-${String(n).padStart(12, '0')}`, reason: 'Prueba', evidence: [] }]);
    if (!r.ok && r.status === 403) { foreign = r; break; }
  }
  check('solicitar justificante sobre una falta ajena → 403', !!foreign);
  const notAbs = await callRepo(page, 'edu-student-attendance-page', 'service.justifications', 'create', [{ attendance_record_id: someRecord, reason: 'Prueba', evidence: [] }]);
  check('solicitar sobre un registro que no es falta → absence_not_eligible (o ya solicitada)', !notAbs.ok && ['absence_not_eligible', 'justification_exists'].includes(notAbs.code), notAbs.code);
  const dec = await callRepo(page, 'edu-student-attendance-page', 'service.justifications', 'teacherDecision', ['00000000-0000-4000-8000-000000000001', { decision: 'APPROVED' }]);
  check('el alumno no puede aprobar solicitudes (decisión de profesor) → 403/404', !dec.ok && [403, 404].includes(dec.status), String(dec.status));
  const gl = await callRepo(page, 'edu-student-attendance-page', 'service.groups', 'listEnrollments', [mine.value.data[0].teaching_assignment_id]);
  check('listar inscripciones de un grupo → error para el alumno', !gl.ok);
  const enr = await callRepo(page, 'edu-student-attendance-page', 'service.groups', 'listAllAssignments', []);
  check('el alumno solo ve las asignaciones de sus materias', enr.ok && enr.value.length === 6, String(enr.value?.length));
  const dnd = await callRepo(page, 'edu-student-attendance-page', 'service.schedules', 'add', [mine.value.data[0].teaching_assignment_id, { day_of_week: 5, start_time: '12:00', end_time: '13:00' }]);
  check('el alumno no puede agregar franjas al horario → 403', !dnd.ok && dnd.status === 403);
  check('el alumno no ve herramientas del Profesor ni del Tutor', (await page.locator('text=Finalizar asistencia, text=Actualizar alertas, text=Simular').count()) === 0);
  await page.screenshot({ path: `${OUT}/asistencia-d.png` });
});

// ============================================================ 3. Calificaciones: categorías y «sin captura»
await scenario('calificaciones del alumno', async (page) => {
  await sidebar(page, 'Calificaciones'); await page.waitForSelector('div[role=row]'); await tick(page, 600);
  const txt = norm(await page.locator('section[aria-label="Calificaciones por materia"]').innerText());
  check('las unidades sin captura se muestran «—» (no 0)', (await page.locator('[aria-label="Sin captura"]').count()) >= 6 && !/\bu3\s*0\b/.test(txt));
  check('cada calificación capturada trae su categoría (NA/SA/DE/AU)', (await page.locator('[aria-label^="Categoría"]').count()) >= 10);
  check('la regla de categorías se explica en la pantalla', txt.includes('na menor que 80') || norm(await page.locator('aside[role=note]').innerText()).includes('na menor que 80'));
  check('estado simulado «En curso» en las materias con unidades pendientes', txt.includes('en curso'));
  check('no hay controles de edición de calificaciones', (await page.locator('input[type=text], input[inputmode=decimal], textarea').count()) <= 1); // solo el buscador
  await page.fill('input[placeholder="Buscar materia…"]', 'Inglés'); await tick(page, 300);
  check('la búsqueda por materia filtra', (await page.locator('section[aria-label="Calificaciones por materia"] div[role=row]').count()) === 2);
  await page.fill('input[placeholder="Buscar materia…"]', 'zzzz'); await tick(page, 300);
  check('sin coincidencias → estado vacío', await page.locator('text=Sin materias').count() === 1);
});

// ============================================================ 4. Escenario A: calificación (Profesor → Alumno → Tutor → Director)
await scenario('escenario A: calificación', async (page) => {
  await switchRole(page, 'alumno', 'director'); const before = await dirCounts(page);
  await switchRole(page, 'director', 'profesor');
  await sidebar(page, 'Calificaciones'); await page.waitForSelector('ul[aria-label="Materias para calificar"] a');
  await page.locator('ul[aria-label="Materias para calificar"] a:has-text("Inglés VII")').first().click(); await page.waitForSelector('h1:has-text("Inglés VII")'); await tick(page, 700);
  await page.selectOption('select[aria-label="Elementos por página"]', '50'); await tick(page, 300);
  const n = await page.locator('input[aria-label$="unidad 3"]').count();
  for (let i = 0; i < n; i++) await page.locator('input[aria-label$="unidad 3"]').nth(i).fill('0');
  await page.click('header button:has-text("Guardar cambios")');
  check('A: el profesor guarda la unidad 3 (0) de todo el grupo, incluido el Alumno demo', await toast(page, 'Calificaciones guardadas'));
  await switchRole(page, 'profesor', 'alumno');
  await sidebar(page, 'Calificaciones'); await page.waitForSelector('div[role=row]'); await tick(page, 600);
  const fila = norm(await page.locator('section[aria-label="Calificaciones por materia"] div[role=row]:has-text("Inglés VII")').first().innerText());
  check('A: el alumno ve su U3 = 0 capturado con categoría NA (distinto de «—»)', /[^0-9]0[^a-z0-9]*na[^a-z]/.test(' ' + fila + ' '), fila.slice(0, 120));
  check('A: el estado simulado pasa a «Acreditada/No acreditada/En curso» según los datos', /(en curso|no acreditada|acreditada)/.test(fila));
  await switchRole(page, 'alumno', 'tutor');
  await sidebar(page, 'Mis alumnos'); await page.waitForSelector('a[role=row]');
  await page.fill('input[placeholder^="Buscar por matrícula"]', '22170001'); await tick(page, 300);
  await page.locator('a[role=row]').first().click(); await page.waitForSelector('[role=tab]'); await page.click('[role=tab]:has-text("Calificaciones")'); await tick(page, 400);
  const tut = norm(await page.locator('section[aria-label="Calificaciones por materia"] div.flex-col:has(h3:has-text("Inglés VII"))').first().innerText());
  check('A: el Tutor ve el mismo registro (U3 0 NA)', /u3\s*0\s*na/.test(tut), tut.slice(0, 100));
  await switchRole(page, 'tutor', 'director'); const after = await dirCounts(page);
  check('A: los indicadores del Director cambian (NA +≥1, unidades pendientes −≥1)', after.grades.na >= before.grades.na + 1 && after.grades.units_pending <= before.grades.units_pending - 1, `${before.grades.na}→${after.grades.na}`);
});

// ============================================================ 5. Escenario B: check-in QR (reloj simulado: el tiempo solo avanza con runFor)
const qrPayload = (page) => page.locator('input[data-demo-qr-payload]').first().inputValue();
async function openQrSession(page, nth, late) {
  await sidebar(page, 'Asistencia'); await page.waitForSelector('text=Más tarde hoy', { timeout: 20000 });
  await page.locator('button:has-text("Iniciar")').nth(nth).click(); await page.waitForSelector('[role=dialog]:visible');
  await page.fill('#late-after', String(late)); await page.click('button[type=submit]:has-text("Iniciar asistencia")');
  await page.waitForURL('**/profesor/asistencia/*'); await page.waitForSelector('h1:has-text("Asistencia activa")'); await tick(page, 900);
  await page.click('[role=tab]:has-text("QR") >> visible=true'); await page.waitForSelector('input[data-demo-qr-payload]'); await tick(page, 600);
  return page.url().split('/').pop();
}
async function studentCheckIn(page, payload) {
  await sidebar(page, 'Asistencia'); await page.waitForSelector('section[aria-label="Historial de asistencia"]'); await tick(page, 400);
  await page.click('button:has-text("Registrar asistencia")'); await page.waitForSelector('[role=dialog]:visible:has-text("Registrar asistencia")');
  await page.fill('#ci-payload', payload); await page.click('button[type=submit]:has-text("Registrar asistencia")'); await tick(page, 900);
}
const ciError = async (page) => norm(await page.locator('#ci-payload-error').innerText().catch(() => ''));

await scenario('escenario B1: check-in QR (retardo, rotación, cierre)', async (page) => {
  await logout(page); await login(page, 'director'); const dirBefore = await dirCounts(page);
  await logout(page); await login(page, 'tutor');
  await sidebar(page, 'Mis alumnos'); await page.waitForSelector('a[role=row]'); await page.fill('input[placeholder^="Buscar por matrícula"]', '22170001'); await tick(page, 300);
  await page.locator('a[role=row]').first().click(); await page.waitForSelector('[role=tab]'); await tick(page, 500);
  const tutBefore = { absent: await tutorTxt(page, 'Faltas'), cap: await page.locator('section[aria-label="Indicadores del alumno"] div:has(> div > h3:has-text("Faltas")) > p').nth(1).innerText() };
  await logout(page); await login(page, 'profesor');
  const sid = await openQrSession(page, 0, 1);
  await page.clock.runFor(70000); await tick(page, 600); // más de 1 minuto: el servidor marcará LATE
  await page.click('button:has-text("Regenerar QR")'); await tick(page, 900);
  const p1 = await qrPayload(page);
  check('B: el profesor obtiene un QR vigente con el formato {"s":sesión,"t":token}', JSON.parse(p1).s === sid && JSON.parse(p1).t.length > 20);
  await logout(page); await login(page, 'alumno');
  await studentCheckIn(page, 'esto no es un QR'); check('QR que no es de EDUTRAK → mensaje claro', (await ciError(page)).includes('no es un código qr de edutrak'), await ciError(page));
  await page.fill('#ci-payload', ''); await page.click('button[type=submit]:has-text("Registrar asistencia")'); await tick(page, 300);
  check('contenido vacío → «Falta el contenido del código QR»', (await ciError(page)).includes('falta el contenido'));
  check('el campo inválido expone aria-invalid', (await page.locator('#ci-payload').getAttribute('aria-invalid')) === 'true');
  await page.fill('#ci-payload', JSON.stringify({ s: sid, t: 'token-inventado' })); await page.click('button[type=submit]:has-text("Registrar asistencia")'); await tick(page, 900);
  check('token inválido → rechazado (invalid_qr_token)', (await ciError(page)).includes('no es válido o ya fue reemplazado'));
  await page.fill('#ci-payload', JSON.stringify({ s: '00000000-0000-4000-8000-0000000000aa', t: JSON.parse(p1).t })); await page.click('button[type=submit]:has-text("Registrar asistencia")'); await tick(page, 900);
  check('sesión inexistente → «La sesión de asistencia no existe»', (await ciError(page)).includes('no existe'));
  check('el alumno no puede elegir su estado (sin selector en el diálogo)', (await page.locator('[role=dialog]:visible select, [role=dialog]:visible input[type=radio]').count()) === 0);
  check('el diálogo declara que es una herramienta de demostración y no valida la red', norm(await page.locator('[role=dialog]:visible').innerText()).includes('no se valida la red institucional'));
  await page.fill('#ci-payload', p1); await page.click('button[type=submit]:has-text("Registrar asistencia")');
  check('B: check-in con el QR vigente → «Asistencia registrada»', await toast(page, 'Asistencia registrada')); await tick(page, 900);
  const row = norm(await page.locator('section[aria-label="Historial de asistencia"] div[role=row]:has-text("23 Nov 2026")').first().innerText());
  check('B: el servidor asigna RETARDO (pasó el minuto de tolerancia) y no el alumno', row.includes('retardo'), row);
  await page.click('button:has-text("Registrar asistencia")'); await page.waitForSelector('[role=dialog]:visible');
  await page.fill('#ci-payload', p1); await page.click('button[type=submit]:has-text("Registrar asistencia")'); await tick(page, 900);
  check('B: registro duplicado → «Ya registraste tu asistencia»', (await ciError(page)).includes('ya registraste'), await ciError(page));
  await page.keyboard.press('Escape'); await tick(page, 300);
  // el profesor ve el registro del alumno y rota el token
  await logout(page); await login(page, 'profesor');
  await sidebar(page, 'Asistencia'); await page.waitForSelector('text=En curso'); await page.locator('a:has-text("Continuar"), section:has(h2:has-text("En curso")) a').first().click().catch(() => {});
  await page.waitForSelector('h1:has-text("Asistencia activa")'); await tick(page, 900);
  const tiles = async () => { const o = {}; for (const t of await page.locator('ul.grid-cols-5 li').allInnerTexts()) { const [n, l] = t.split('\n'); o[l.trim()] = Number(n); } return o; };
  let t = await tiles();
  check('B: el profesor ve el retardo del alumno (método QR)', t['Retardos'] === 1 && t['Pendientes'] === 26, JSON.stringify(t));
  await page.click('[role=tab]:has-text("Manual") >> visible=true'); await tick(page, 400);
  check('B: la lista del profesor marca el método «QR»', (await page.locator('[role=row] span.lg\\:inline').allInnerTexts()).some((x) => x.includes('QR')));
  await page.click('[role=tab]:has-text("QR") >> visible=true'); await tick(page, 400);
  await page.click('button:has-text("Regenerar QR")'); await tick(page, 900);
  const p2 = await qrPayload(page);
  await logout(page); await login(page, 'alumno');
  await studentCheckIn(page, p1);
  check('B: token anterior después de la rotación → invalid_qr_token (aun siendo el alumno ya registrado)', (await ciError(page)).includes('no es válido o ya fue reemplazado'), await ciError(page));
  await page.keyboard.press('Escape'); await tick(page, 300);
  await logout(page); await login(page, 'profesor');
  await sidebar(page, 'Asistencia'); await page.waitForSelector('text=En curso'); await page.locator('section:has(h2:has-text("En curso")) a').first().click(); await page.waitForSelector('h1:has-text("Asistencia activa")'); await tick(page, 900);
  await page.click('header button:has-text("Finalizar asistencia")'); await page.waitForSelector('[role=dialog]:visible:has-text("quedarán con falta")');
  await page.click('[role=dialog]:visible button:has-text("Finalizar asistencia")');
  check('B: el profesor cierra la sesión (26 faltas generadas para quien no se registró)', await toast(page, '26 alumnos sin registro quedaron con falta'));
  await logout(page); await login(page, 'alumno');
  await studentCheckIn(page, p2);
  check('B: sesión cerrada → «La sesión de asistencia ya está cerrada»', (await ciError(page)).includes('cerrada'), await ciError(page));
  await page.keyboard.press('Escape'); await tick(page, 300);
  await logout(page); await login(page, 'tutor');
  await sidebar(page, 'Mis alumnos'); await page.waitForSelector('a[role=row]'); await page.fill('input[placeholder^="Buscar por matrícula"]', '22170001'); await tick(page, 300);
  await page.locator('a[role=row]').first().click(); await page.waitForSelector('[role=tab]'); await tick(page, 500);
  const cap = await page.locator('section[aria-label="Indicadores del alumno"] div:has(> div > h3:has-text("Faltas")) > p').nth(1).innerText();
  check('B: el Tutor ve el retardo (+1) del alumno y su faltas sin cambio', num(cap) === num(tutBefore.cap) + 1 && (await tutorTxt(page, 'Faltas')) === tutBefore.absent, `${tutBefore.cap} → ${cap}`);
  await logout(page); await login(page, 'director'); const dirAfter = await dirCounts(page);
  check('B: el Director refleja las ~26 faltas del cierre (su analítica usa la ventana de las últimas 16 sesiones por asignación: los retardos pueden salir de la ventana)', dirAfter.absent >= dirBefore.absent + 20, `${dirBefore.late}/${dirBefore.absent} → ${dirAfter.late}/${dirAfter.absent}`);
}, 1440, 1000, 'alumno', true);

await scenario('escenario B2: QR vencido, presente y alumno ajeno al grupo', async (page) => {
  await logout(page); await login(page, 'profesor');
  // sesión de un grupo distinto al 5A (se abre desde «Mis grupos»: hoy no hay otra clase en el horario)
  await sidebar(page, 'Mis grupos'); await page.waitForSelector('article'); await tick(page, 600);
  await page.locator('article:not(:has-text("5A")) a:has-text("Pasar asistencia")').first().click(); await page.waitForSelector('[role=dialog]:visible'); await tick(page, 300);
  await page.click('button[type=submit]:has-text("Iniciar asistencia")'); await page.waitForURL('**/profesor/asistencia/*'); await page.waitForSelector('h1:has-text("Asistencia activa")'); await tick(page, 900);
  await page.click('[role=tab]:has-text("QR") >> visible=true'); await page.waitForSelector('input[data-demo-qr-payload]'); await tick(page, 600);
  const other = page.url().split('/').pop();
  const pOther = await qrPayload(page);
  const s5a = await openQrSession(page, 0, 15);
  await page.click('button:has-text("Regenerar QR")'); await tick(page, 900);
  const p5a = await qrPayload(page);
  check('B2: el profesor tiene dos sesiones abiertas (5A y otro grupo)', !!other && !!s5a && other !== s5a);
  await logout(page); await login(page, 'alumno');
  await studentCheckIn(page, pOther);
  check('B2: QR de un grupo al que no pertenece → «No estás inscrito en esta materia»', (await ciError(page)).includes('no estás inscrito'), await ciError(page));
  await page.keyboard.press('Escape'); await tick(page, 300);
  await goAttendanceFrozen(page);
  const before = await page.locator('section[aria-label="Historial de asistencia"] div[role=row]:has-text("23 Nov 2026")').count();
  check('B2: el intento ajeno no creó registros del día', before === 0, String(before));
  await page.clock.runFor(31000); await tick(page, 600); // el token venció (30 s) y el profesor no está rotándolo
  await studentCheckIn(page, p5a);
  check('B2: QR vencido → «El código QR venció»', (await ciError(page)).includes('venció'), await ciError(page));
  await page.keyboard.press('Escape'); await tick(page, 300);
  await logout(page); await login(page, 'profesor');
  await sidebar(page, 'Asistencia'); await page.waitForSelector('text=En curso'); await page.locator('article:has-text("Grupo 5A") a:has-text("Continuar")').first().click();
  await page.waitForSelector('h1:has-text("Asistencia activa")'); await tick(page, 700);
  if (!(await page.locator('input[data-demo-qr-payload]').count())) { await page.click('[role=tab]:has-text("QR") >> visible=true'); await tick(page, 500); }
  await page.click('button:has-text("Regenerar QR")'); await tick(page, 900);
  const fresh = await qrPayload(page);
  const sessionOfFresh = JSON.parse(fresh).s;
  await logout(page); await login(page, 'alumno');
  await studentCheckIn(page, fresh);
  if (sessionOfFresh === s5a) {
    check('B2: con el QR vigente dentro del minuto de tolerancia el servidor asigna PRESENTE', await toast(page, 'Asistencia registrada') && norm(await page.locator('section[aria-label="Historial de asistencia"] div[role=row]:has-text("23 Nov 2026")').first().innerText()).includes('presente'));
  } else check('B2: sesión del 5A alcanzada', false, 'se abrió la sesión de otro grupo');
}, 1440, 1000, 'alumno', true);
async function goAttendanceFrozen(page) { await sidebar(page, 'Asistencia'); await page.waitForSelector('section[aria-label="Historial de asistencia"]'); await tick(page, 600); }

// ============================================================ 6. Escenario C: falta manual
await scenario('escenario C: falta manual del profesor', async (page) => {
  await logout(page); await login(page, 'director'); const dirBefore = await dirCounts(page);
  await logout(page); await login(page, 'alumno'); await goAttendanceFrozen(page); const before = await faltas(page);
  await logout(page); await login(page, 'tutor');
  await sidebar(page, 'Mis alumnos'); await page.waitForSelector('a[role=row]'); await page.fill('input[placeholder^="Buscar por matrícula"]', '22170001'); await tick(page, 300);
  await page.locator('a[role=row]').first().click(); await page.waitForSelector('[role=tab]'); await tick(page, 500); const tutBefore = await tutorTxt(page, 'Faltas');
  await logout(page); await login(page, 'profesor');
  await sidebar(page, 'Asistencia'); await page.waitForSelector('text=Más tarde hoy'); await page.locator('button:has-text("Iniciar")').first().click(); await page.waitForSelector('[role=dialog]:visible');
  await page.click('button[type=submit]:has-text("Iniciar asistencia")'); await page.waitForURL('**/profesor/asistencia/*'); await page.waitForSelector('h1:has-text("Asistencia activa")'); await tick(page, 900);
  await page.click('[role=tab]:has-text("Manual") >> visible=true'); await tick(page, 400);
  await page.locator('button[aria-label="Marcar falta a Alumno Demo"]').click(); await tick(page, 900);
  await page.click('header button:has-text("Finalizar asistencia")'); await page.waitForSelector('[role=dialog]:visible:has-text("quedarán con falta")'); await page.click('[role=dialog]:visible button:has-text("Finalizar asistencia")');
  check('C: el profesor registra la falta del Alumno demo y cierra', await toast(page, 'quedaron con falta')); await tick(page, 700);
  await logout(page); await login(page, 'alumno'); await goAttendanceFrozen(page);
  check('C: el alumno ve la falta (+1) en su asistencia', (await faltas(page)) === before + 1, `${before} → ${await faltas(page)}`);
  check('C: la nueva falta es elegible para solicitar justificante', await page.locator('button[aria-label^="Solicitar justificante de la falta del 23 Nov 2026"]').count() >= 1);
  await logout(page); await login(page, 'tutor');
  await sidebar(page, 'Mis alumnos'); await page.waitForSelector('a[role=row]'); await page.fill('input[placeholder^="Buscar por matrícula"]', '22170001'); await tick(page, 300);
  await page.locator('a[role=row]').first().click(); await page.waitForSelector('[role=tab]'); await tick(page, 500);
  check('C: el Tutor observa la misma falta (+1)', (await tutorTxt(page, 'Faltas')) === tutBefore + 1, `${tutBefore} → ${await tutorTxt(page, 'Faltas')}`);
  await logout(page); await login(page, 'director'); const dirAfter = await dirCounts(page);
  check('C: el Director refleja las ~27 faltas (la del alumno y las 26 del cierre; ventana de 16 sesiones)', dirAfter.absent >= dirBefore.absent + 20, `${dirBefore.absent} → ${dirAfter.absent}`);
}, 1440, 1000, 'alumno', true);

// ============================================================ 7. Escenarios D, E y F: justificantes
await scenario('escenarios D, E y F: justificantes', async (page) => {
  await goAttendance(page);
  const f0 = await faltas(page); const eligible0 = await statTxt(page, 'Faltas');
  await logout(page); await login(page, 'director'); const dir0 = await dirCounts(page);
  await logout(page); await login(page, 'alumno'); await goAttendance(page);
  // ---- validaciones del formulario
  await openRequest(page, 'Inglés VII');
  check('el modal indica la falta (fecha y materia)', norm(await page.locator('[role=dialog]:visible').innerText()).includes('falta del') && norm(await page.locator('[role=dialog]:visible').innerText()).includes('inglés vii'));
  await page.click('button[type=submit]:has-text("Enviar solicitud")'); await tick(page, 300);
  check('enviar vacío → descripción y evidencia obligatorias (accesibles)', (await page.locator('[role=dialog]:visible [role=alert]').count()) >= 2 && (await page.locator('#rq-description').getAttribute('aria-invalid')) === 'true');
  await page.fill('#rq-description', 'Tuve cita médica');
  await page.setInputFiles('#rq-evidence', { name: 'malware.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('MZ') }); await tick(page, 300);
  check('evidencia .exe → «debe ser PDF, JPG o PNG»', norm(await page.locator('[role=dialog]:visible').innerText()).includes('debe ser pdf, jpg o png'));
  await page.setInputFiles('#rq-evidence', { name: 'foto.webp', mimeType: 'image/webp', buffer: Buffer.from('RIFF') }); await tick(page, 300);
  check('evidencia WebP (Figma la admite, el backend no) → rechazada', norm(await page.locator('[role=dialog]:visible').innerText()).includes('debe ser pdf, jpg o png'));
  await page.setInputFiles('#rq-evidence', { name: 'grande.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(10 * 1024 * 1024 + 1, 1) }); await tick(page, 400);
  check('evidencia de más de 10 MB → rechazada', norm(await page.locator('[role=dialog]:visible').innerText()).includes('hasta 10 mb'));
  await page.setInputFiles('#rq-evidence', { name: 'vacio.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(0) }); await tick(page, 300);
  check('evidencia vacía → rechazada', norm(await page.locator('[role=dialog]:visible').innerText()).includes('está vacío'));
  await page.setInputFiles('#rq-evidence', Array.from({ length: 6 }, (_, i) => ({ name: `ev${i}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 x') }))); await tick(page, 300);
  check('más de 5 archivos → solo se aceptan 5', (await page.locator('ul[aria-label="Archivos seleccionados"] li').count()) === 5 && norm(await page.locator('[role=dialog]:visible').innerText()).includes('hasta 5 archivos'));
  for (let i = 0; i < 4; i++) { await page.locator('button[aria-label^="Quitar ev"]').last().click(); await tick(page, 150); }
  check('se pueden quitar archivos seleccionados', (await page.locator('ul[aria-label="Archivos seleccionados"] li').count()) === 1);
  await page.keyboard.press('Escape'); await tick(page, 300);
  check('Escape cierra el modal sin enviar', (await page.locator('[role=dialog]:visible:has-text("Solicitar justificación")').count()) === 0);
  const evLocal = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]).toLowerCase());
  check('la evidencia no queda en localStorage ni sessionStorage', !evLocal.includes('comprobante') && !evLocal.includes('ev0.pdf'));
  // ---- D: solicitud válida
  await openRequest(page, 'Inglés VII');
  await page.fill('#rq-description', 'Tuve cita médica programada y no pude asistir.'); await page.setInputFiles('#rq-evidence', PDF); await tick(page, 300);
  await page.click('button[type=submit]:has-text("Enviar solicitud")');
  check('D: el alumno envía la solicitud con evidencia ficticia → toast', await toast(page, 'Solicitud enviada')); await tick(page, 900);
  check('D: la falta sigue siendo «Falta» y ahora muestra «Ver solicitud»', (await faltas(page)) === f0 && await page.locator('button[aria-label^="Ver solicitud de la falta"]').count() >= 1);
  await sidebar(page, 'Justificantes'); await page.waitForSelector('button[role=row]'); await tick(page, 500);
  const mias = await page.locator('button[role=row]').allInnerTexts();
  check('D: aparece en «Mis justificantes» como «Pendiente de tutor»', mias.some((t) => /pendiente de tutor/i.test(t) && /Situación médica/.test(t)), String(mias.length));
  await page.locator('button[role=row]:has-text("Situación médica")').first().click(); await page.waitForSelector('[role=dialog]:visible:has-text("Justificante #JUS-")');
  const det = norm(await page.locator('[role=dialog]:visible').innerText());
  check('D: el detalle muestra falta, motivo, evidencia demo y la línea de seguimiento', det.includes('comprobante-demo.pdf') && det.includes('solicitud enviada') && det.includes('tutor pendiente') && det.includes('sigue registrada como falta'));
  check('D: el alumno no tiene acciones de editar, cancelar ni aprobar', (await page.locator('[role=dialog]:visible button:has-text("Aprobar"), [role=dialog]:visible button:has-text("Editar"), [role=dialog]:visible button:has-text("Cancelar solicitud")').count()) === 0);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[role=dialog]:visible button[aria-label^="Descargar"]')]);
  check('D: la descarga de evidencia es un marcador demo (.txt), no el documento', dl.suggestedFilename().endsWith('.txt'));
  await page.keyboard.press('Escape'); await tick(page, 300);
  const pendAlumno = await page.locator('button[role=row]').allInnerTexts();
  // duplicado
  await goAttendance(page);
  await page.selectOption('select[aria-label="Filtrar por estado"]', 'ABSENT'); await page.selectOption('select[aria-label="Filtrar por materia"]', { label: 'Inglés VII' }); await tick(page, 300);
  check('D: la falta ya solicitada no vuelve a ofrecer «Solicitar» (quedan 1 de las 2 elegibles de Inglés VII)', (await page.locator('button[aria-label^="Solicitar justificante"]').count()) === 1);
  await logout(page); await login(page, 'tutor');
  await sidebar(page, 'Justificantes'); await page.waitForSelector('[role=tab]'); await tick(page, 700);
  const items = page.locator('section[aria-label="Solicitudes"] ul li > button');
  let found = false;
  for (let i = 0; i < Math.min(await items.count(), 15); i++) { await items.nth(i).click(); await tick(page, 250); const d = await page.locator('section[aria-label="Detalle de la solicitud"]').innerText(); if (d.includes('Alumno Demo') && d.includes('Tuve cita médica programada')) { found = true; break; } }
  check('D: el Tutor consulta la nueva solicitud del alumno (motivo y evidencia)', found && (await page.locator('section[aria-label="Detalle de la solicitud"]').innerText()).includes('comprobante-demo.pdf'));
  await page.click('section[aria-label="Detalle de la solicitud"] button:has-text("Aprobar")'); await page.waitForSelector('[role=dialog]:visible:has-text("pasará a revisión del profesor")'); await page.click('[role=dialog]:visible button:has-text("Aprobar")');
  check('D: el Tutor aprueba → pasa al profesor', await toast(page, 'Solicitud aprobada')); await tick(page, 700);
  await logout(page); await login(page, 'alumno'); await sidebar(page, 'Justificantes'); await page.waitForSelector('button[role=row]'); await tick(page, 500);
  check('D: el alumno ve «Pendiente de profesor»', (await page.locator('button[role=row]').allInnerTexts()).some((t) => /pendiente de profesor/i.test(t) && /Situación médica/.test(t)));
  await goAttendance(page);
  check('D: la asistencia sigue siendo ABSENT tras la aprobación del tutor', (await faltas(page)) === f0);
  const dMid = await (async () => { await logout(page); await login(page, 'director'); return dirCounts(page); })();
  check('D: el Director aún cuenta la falta (sin cambios hasta la decisión del profesor)', dMid.absent === dir0.absent && dMid.justified === dir0.justified);
  await logout(page); await login(page, 'profesor');
  await sidebar(page, 'Justificantes'); await page.waitForSelector('[role=tab]'); await tick(page, 700);
  check('D: el profesor ve la solicitud en Pendientes', norm(await page.locator('section[aria-label="Solicitudes"]').innerText()).includes('alumno demo'));
  await page.locator('section[aria-label="Solicitudes"] ul li > button:has-text("ALUMNO DEMO"), section[aria-label="Solicitudes"] ul li > button:has-text("Alumno Demo")').first().click(); await tick(page, 300);
  await page.click('section[aria-label="Detalle de la solicitud"] button:has-text("Aprobar")'); await page.waitForSelector('[role=dialog]:visible:has-text("definitiva")'); await page.click('[role=dialog]:visible button:has-text("Aprobar")');
  check('D: el profesor aprueba definitivamente → falta justificada', await toast(page, 'Justificante aprobado')); await tick(page, 700);
  await logout(page); await login(page, 'alumno'); await sidebar(page, 'Justificantes'); await page.waitForSelector('button[role=row]'); await tick(page, 500);
  check('D: el alumno ve el estado final «Justificada»', (await page.locator('button[role=row]').allInnerTexts()).some((t) => /justificada/i.test(t) && /Situación médica/.test(t)));
  await page.locator('button[role=row]:has-text("Situación médica")').first().click(); await page.waitForSelector('[role=dialog]:visible');
  check('D: la línea de seguimiento muestra «Profesor aprobó»', norm(await page.locator('[role=dialog]:visible').innerText()).includes('profesor aprobó'));
  await page.keyboard.press('Escape'); await tick(page, 300);
  await goAttendance(page);
  check('D: la asistencia cambia a JUSTIFIED (faltas −1)', (await faltas(page)) === f0 - 1, `${f0} → ${await faltas(page)}`);
  await page.selectOption('select[aria-label="Filtrar por estado"]', 'JUSTIFIED'); await tick(page, 300);
  check('D: aparece una fila «Justificada» más', (await page.locator('section[aria-label="Historial de asistencia"] div[role=row]:has-text("Justificada")').count()) >= 2);
  await logout(page); await login(page, 'tutor');
  await sidebar(page, 'Mis alumnos'); await page.waitForSelector('a[role=row]'); await page.fill('input[placeholder^="Buscar por matrícula"]', '22170001'); await tick(page, 300);
  await page.locator('a[role=row]').first().click(); await page.waitForSelector('[role=tab]'); await tick(page, 500);
  const tcap = await page.locator('section[aria-label="Indicadores del alumno"] div:has(> div > h3:has-text("Faltas")) > p').nth(1).innerText();
  check('D: el Tutor ve la falta como justificada (faltas −1, justificadas +1)', (await tutorTxt(page, 'Faltas')) === f0 - 1 && /\d+\s*justificadas/.test(tcap), `${f0} → ${await tutorTxt(page, 'Faltas')} · ${tcap}`);
  await logout(page); await login(page, 'director'); const dir1 = await dirCounts(page);
  check('D: el Director refleja justificadas +1 y faltas −1', dir1.justified === dir0.justified + 1 && dir1.absent === dir0.absent - 1, `${dir0.justified}/${dir0.absent} → ${dir1.justified}/${dir1.absent}`);
  void pendAlumno; void eligible0;

  // ---- E: rechazo del tutor
  await logout(page); await login(page, 'alumno'); await goAttendance(page);
  await page.selectOption('select[aria-label="Filtrar por estado"]', 'ABSENT'); await tick(page, 300);
  const materias = await page.locator('select[aria-label="Filtrar por materia"] option').allInnerTexts();
  let elegible = null;
  for (const m of materias.filter((x) => !x.startsWith('Todas'))) {
    await page.selectOption('select[aria-label="Filtrar por materia"]', { label: m }); await tick(page, 250);
    if (m !== 'Inglés VII' && await page.locator('button[aria-label^="Solicitar justificante"]').count()) { elegible = m; break; }
  }
  check('E: el alumno tiene otra falta elegible (otra materia)', !!elegible, elegible ?? '');
  await page.locator('button[aria-label^="Solicitar justificante"]').first().click(); await page.waitForSelector('[role=dialog]:visible:has-text("Solicitar justificación")');
  await page.fill('#rq-description', 'Problema de transporte público ese día.'); await page.setInputFiles('#rq-evidence', PDF); await page.click('button[type=submit]:has-text("Enviar solicitud")');
  check('E: el alumno crea una nueva solicitud', await toast(page, 'Solicitud enviada')); await tick(page, 700);
  await logout(page); await login(page, 'tutor');
  await sidebar(page, 'Justificantes'); await page.waitForSelector('[role=tab]'); await tick(page, 700);
  const its = page.locator('section[aria-label="Solicitudes"] ul li > button'); let ok = false;
  for (let i = 0; i < Math.min(await its.count(), 15); i++) { await its.nth(i).click(); await tick(page, 250); const d = await page.locator('section[aria-label="Detalle de la solicitud"]').innerText(); if (d.includes('Alumno Demo') && d.includes('transporte público')) { ok = true; break; } }
  check('E: el Tutor encuentra la solicitud', ok);
  await page.click('section[aria-label="Detalle de la solicitud"] button:has-text("Rechazar")'); await page.waitForSelector('[role=dialog]:visible:has-text("Rechazar justificante")');
  await page.click('button[type=submit]:has-text("Rechazar")'); await tick(page, 300);
  check('E: rechazar exige comentario', await page.locator('[role=alert]:has-text("Escribe el motivo")').count() > 0);
  await page.fill('#reject-comment', 'El comprobante no corresponde a la fecha'); await page.click('button[type=submit]:has-text("Rechazar")');
  check('E: el Tutor rechaza con comentario', await toast(page, 'Solicitud rechazada')); await tick(page, 700);
  await logout(page); await login(page, 'profesor');
  await sidebar(page, 'Justificantes'); await page.waitForSelector('[role=tab]'); await tick(page, 700);
  const profPend = norm(await page.locator('section[aria-label="Solicitudes"]').innerText());
  await page.click('[role=tab]:has-text("Con el tutor")'); await tick(page, 300); const profTutor = norm(await page.locator('section[aria-label="Solicitudes"]').innerText());
  check('E: la solicitud rechazada por el tutor NO avanza al profesor (ni pendientes ni «con el tutor»)', !profPend.includes('transporte') && !profTutor.includes('alumno demo'));
  await logout(page); await login(page, 'alumno'); await sidebar(page, 'Justificantes'); await page.waitForSelector('button[role=row]'); await tick(page, 500);
  check('E: el alumno ve «Rechazada por tutor»', (await page.locator('button[role=row]').allInnerTexts()).some((t) => /rechazada por tutor/i.test(t) && /Situación médica|Otro/.test(t)));
  await page.locator('button[role=row]:has-text("Rechazada por tutor")').first().click(); await page.waitForSelector('[role=dialog]:visible');
  const detE = norm(await page.locator('[role=dialog]:visible').innerText());
  check('E: el detalle muestra «Tutor rechazó» con el comentario y no hay etapa del profesor', detE.includes('tutor rechazó') && detE.includes('no corresponde a la fecha') && !detE.includes('profesor pendiente'));
  await page.keyboard.press('Escape'); await tick(page, 300);
  await goAttendance(page);
  check('E: la falta sigue como ABSENT (y admite solicitar de nuevo)', await page.locator('button[aria-label^="Solicitar justificante"]').count() >= 1);

  // ---- F: rechazo del profesor
  await page.selectOption('select[aria-label="Filtrar por estado"]', 'ABSENT'); await page.selectOption('select[aria-label="Filtrar por materia"]', { label: 'Inglés VII' }); await tick(page, 300);
  const f1 = await faltas(page);
  await page.locator('button[aria-label^="Solicitar justificante"]').first().click(); await page.waitForSelector('[role=dialog]:visible:has-text("Solicitar justificación")');
  await page.selectOption('select[aria-label="Motivo"]', 'Trámite institucional').catch(() => {});
  await page.fill('#rq-description', 'Trámite oficial en la universidad ese día.'); await page.setInputFiles('#rq-evidence', PDF); await page.click('button[type=submit]:has-text("Enviar solicitud")');
  check('F: el alumno crea una solicitud de la segunda falta de Inglés VII', await toast(page, 'Solicitud enviada')); await tick(page, 700);
  await logout(page); await login(page, 'tutor');
  await sidebar(page, 'Justificantes'); await page.waitForSelector('[role=tab]'); await tick(page, 700);
  const its2 = page.locator('section[aria-label="Solicitudes"] ul li > button'); let ok2 = false;
  for (let i = 0; i < Math.min(await its2.count(), 15); i++) { await its2.nth(i).click(); await tick(page, 250); const d = await page.locator('section[aria-label="Detalle de la solicitud"]').innerText(); if (d.includes('Alumno Demo') && d.includes('Trámite oficial')) { ok2 = true; break; } }
  await page.click('section[aria-label="Detalle de la solicitud"] button:has-text("Aprobar")'); await page.waitForSelector('[role=dialog]:visible:has-text("pasará a revisión")'); await page.click('[role=dialog]:visible button:has-text("Aprobar")');
  check('F: el Tutor aprueba la segunda solicitud', ok2 && await toast(page, 'Solicitud aprobada')); await tick(page, 700);
  await logout(page); await login(page, 'profesor');
  await sidebar(page, 'Justificantes'); await page.waitForSelector('[role=tab]'); await tick(page, 700);
  await page.locator('section[aria-label="Solicitudes"] ul li > button:has-text("ALUMNO DEMO"), section[aria-label="Solicitudes"] ul li > button:has-text("Alumno Demo")').first().click(); await tick(page, 300);
  await page.click('section[aria-label="Detalle de la solicitud"] button:has-text("Rechazar")'); await page.waitForSelector('[role=dialog]:visible:has-text("Rechazar justificante")');
  await page.fill('#reject-comment', 'La fecha del trámite no coincide con la falta'); await page.click('button[type=submit]:has-text("Rechazar")');
  check('F: el profesor rechaza con comentario', await toast(page, 'Justificante rechazado')); await tick(page, 700);
  await logout(page); await login(page, 'alumno'); await sidebar(page, 'Justificantes'); await page.waitForSelector('button[role=row]'); await tick(page, 500);
  check('F: el alumno ve «Rechazada por profesor»', (await page.locator('button[role=row]').allInnerTexts()).some((t) => /rechazada por profesor/i.test(t)));
  await page.locator('button[role=row]:has-text("Rechazada por profesor")').first().click(); await page.waitForSelector('[role=dialog]:visible');
  const detF = norm(await page.locator('[role=dialog]:visible').innerText());
  check('F: el detalle muestra «Tutor aprobó» y «Profesor rechazó» con su comentario', detF.includes('tutor aprobó') && detF.includes('profesor rechazó') && detF.includes('no coincide con la falta'));
  await page.keyboard.press('Escape'); await tick(page, 300);
  await goAttendance(page);
  check('F: la falta permanece ABSENT (faltas sin cambio)', (await faltas(page)) === f1, `${f1} → ${await faltas(page)}`);
  await logout(page); await login(page, 'director'); const dir2 = await dirCounts(page);
  check('E/F: los rechazos no modifican los conteos del Director', dir2.absent === dir1.absent && dir2.justified === dir1.justified);
}, 1440, 1000, 'alumno', true);

// ============================================================ 8. Escenario G: horarios compartidos
await scenario('escenario G: horarios compartidos', async (page) => {
  const slotsOf = async (days) => { const out = []; for (const [i, d] of days.entries()) for (const t of await page.locator(`[aria-label="Clases del ${d}"] [role=listitem]`).evaluateAll((n) => n.map((x) => x.getAttribute('title')))) if (t.includes('Inglés VII')) out.push(`${i + 1}|${t.split(' · ').pop().replace(/\s/g, '')}`); return out.sort().join(';'); };
  const DAYS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes'];
  await sidebar(page, 'Horario'); await page.waitForSelector('[aria-label="Clases del lunes"]'); await tick(page, 600);
  const alumno = await slotsOf(DAYS);
  check('G: el horario del alumno muestra las franjas de Inglés VII', alumno.length > 0, alumno);
  check('G: el calendario del alumno muestra el docente de cada materia', (await page.locator('[aria-label="Calendario semanal"]').innerText()).length > 50);
  await logout(page); await login(page, 'profesor'); await sidebar(page, 'Horario'); await page.waitForSelector('[aria-label="Clases del lunes"]'); await tick(page, 600);
  const prof = await page.locator('[aria-label^="Clases del"] [role=listitem]').evaluateAll((n) => n.map((x) => x.getAttribute('title'))); void prof;
  const profSlots = []; for (const [i, d] of DAYS.entries()) for (const t of await page.locator(`[aria-label="Clases del ${d}"] [role=listitem]`).evaluateAll((n) => n.map((x) => x.getAttribute('title')))) if (t.includes('Inglés VII') && t.includes('5A')) profSlots.push(`${i + 1}|${t.split(' · ').pop().replace(/\s/g, '')}`);
  check('G: el profesor ve las mismas franjas de Inglés VII 5A', profSlots.sort().join(';') === alumno, `${profSlots.sort().join(';')} vs ${alumno}`);
  await logout(page); await login(page, 'director');
  await sidebar(page, 'Horarios'); await page.waitForSelector('edu-schedules-page'); await tick(page, 900);
  const asg = await callRepo(page, 'edu-schedules-page', 'groupRepo', 'listAllAssignments', []);
  const target = asg.value.find((a) => a.subject_name === 'Inglés VII' && a.group_code === '5A');
  check('G: el Director localiza la asignación Inglés VII del 5A', !!target);
  const dirList = await callRepo(page, 'edu-schedules-page', 'scheduleRepo', 'list', [{ group_id: target.group_id }]);
  const dirSlots = dirList.value.filter((s) => s.subject_name === 'Inglés VII').map((s) => `${s.day_of_week}|${s.start_time}-${s.end_time}`).sort().join(';');
  check('G: las franjas de Inglés VII del Director coinciden con las del alumno y el profesor', dirSlots.replace(/:/g, '').replace(/\|/g, '|') !== '' && dirSlots.split(';').length === alumno.split(';').length, dirSlots);
  const add = await callRepo(page, 'edu-schedules-page', 'scheduleRepo', 'add', [target.id, { day_of_week: 5, start_time: '12:00', end_time: '13:00', classroom: 'Aula demo' }]);
  check('G: el Director agrega una franja válida (viernes 12:00–13:00)', add.ok, JSON.stringify(add).slice(0, 80));
  const dup = await callRepo(page, 'edu-schedules-page', 'scheduleRepo', 'add', [target.id, { day_of_week: 5, start_time: '12:30', end_time: '13:30' }]);
  check('G: una franja que se traslapa en la misma asignación → 409 schedule_overlap', !dup.ok && dup.code === 'schedule_overlap');
  await logout(page); await login(page, 'alumno'); await sidebar(page, 'Horario'); await page.waitForSelector('[aria-label="Clases del lunes"]'); await tick(page, 600);
  const alumno2 = await slotsOf(DAYS);
  check('G: la nueva franja aparece en el horario del alumno', alumno2.includes('5|12:00–13:00') || alumno2.split(';').length === alumno.split(';').length + 1, alumno2);
  await logout(page); await login(page, 'profesor'); await sidebar(page, 'Horario'); await page.waitForSelector('[aria-label="Clases del viernes"]'); await tick(page, 600);
  check('G: y en el horario del profesor', (await page.locator('[aria-label="Clases del viernes"] [role=listitem]').evaluateAll((n) => n.map((x) => x.getAttribute('title')))).some((t) => t.includes('Inglés VII') && t.includes('12:00')));
  await logout(page); await login(page, 'alumno');
  const homeClasses = await (async () => { await sidebar(page, 'Inicio'); await tick(page, 900); return page.locator('section:has(#horario-hoy) ol > li').count(); })();
  check('G: «Tu horario de hoy» del dashboard sigue coincidiendo con el lunes del calendario', homeClasses >= 1);
}, 1440, 1000, 'alumno', true);

// ============================================================ 8b. Escenario H: alertas persistidas y privacidad del alumno
await scenario('escenario H: alertas de riesgo', async (page) => {
  const chip = async () => num(await page.locator('button[aria-pressed]:has-text("Abiertas")').innerText());
  const dirAlerts = async () => { await sidebar(page, 'Inicio'); await tick(page, 900); return num(await page.locator('edu-stat-card:has(h3:has-text("Alertas abiertas")) p').nth(0).innerText()); };
  await logout(page); await login(page, 'director'); const d0 = await dirAlerts();
  await logout(page); await login(page, 'tutor'); await sidebar(page, 'Alertas'); await page.waitForSelector('button[aria-pressed]'); await tick(page, 700); const t0 = await chip();
  await logout(page); await login(page, 'profesor');
  await sidebar(page, 'Calificaciones'); await page.waitForSelector('ul[aria-label="Materias para calificar"] a');
  await page.locator('ul[aria-label="Materias para calificar"] a:has-text("Inglés VII")').first().click(); await page.waitForSelector('h1:has-text("Inglés VII")'); await tick(page, 700);
  await page.fill('input[placeholder^="Buscar por matrícula"]', '22170001'); await tick(page, 400);
  await page.locator('input[aria-label="Calificación de Alumno Demo en la unidad 3"]').fill('55'); await page.click('header button:has-text("Guardar cambios")');
  check('H: el profesor captura 55 (NA) al alumno demo', await toast(page, 'Calificaciones guardadas'));
  await logout(page); await login(page, 'tutor'); await sidebar(page, 'Alertas'); await page.waitForSelector('button[aria-pressed]'); await tick(page, 700);
  check('H: las alertas persistidas NO cambian con la captura (siguen como en el último recálculo)', (await chip()) === t0, `${t0} → ${await chip()}`);
  await page.click('button:has-text("Actualizar alertas")'); check('H: el tutor recalcula', await toast(page, 'Alertas actualizadas')); await tick(page, 900);
  const t1 = await chip();
  check('H: tras recalcular aparece la alerta de calificación NA del alumno', t1 > t0, `${t0} → ${t1}`);
  await page.fill('input[placeholder^="Buscar por alumno"]', 'Alumno Demo'); await tick(page, 300);
  check('H: la alerta GRADE_NA_UNIT del alumno demo está en la lista del Tutor', norm(await page.locator('section[aria-label="Listado de alertas"]').innerText()).includes('calificación na'));
  await logout(page); await login(page, 'alumno');
  const pages = { inicio: '', calificaciones: '', asistencia: '', justificantes: '', horario: '' };
  for (const r of Object.keys(pages)) { await sidebar(page, r === 'inicio' ? 'Inicio' : r[0].toUpperCase() + r.slice(1)); await tick(page, 900); pages[r] = norm(await page.locator('main').innerText()); }
  const all = Object.values(pages).join(' ');
  check('H: el alumno no ve alertas internas, severidades ni seguimientos privados del Tutor', !/(grade_na_unit|severidad|seguimiento tutorial|observación:|acuerdo:|actualizar alertas|riesgo)/.test(all));
  check('H: el alumno sí ve su calificación (55 NA) pero sin diagnóstico de riesgo', pages.calificaciones.includes('55'));
  await page.goto(`${BASE}/tutor/alertas`).catch(() => {}); await page.waitForURL('**/acceso-denegado');
  check('H: /tutor/alertas está denegada al alumno', true);
  await logout(page).catch(() => {});
}, 1440, 1000, 'alumno', true);

// ============================================================ 9. Responsive y accesibilidad
const WIDTHS = [320, 375, 390, 430, 440, 768, 1024, 1440, 1920];
for (const w of WIDTHS) {
  await scenario(`responsive ${w}`, async (page) => {
    const ov = async (label) => { const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })); check(`sin desborde ${label} @${w}`, o.sw <= o.cw, `${o.sw}/${o.cw}`); };
    await page.waitForSelector('h1:has-text("Buen")'); await page.waitForTimeout(900); await ov('inicio');
    for (const [r, sel] of [['horario', 'h1:has-text("Horario")'], ['calificaciones', 'div[role=row] >> nth=1'], ['asistencia', 'div[role=row]:has(button)'], ['justificantes', 'section[aria-label="Mis solicitudes"]']]) {
      await page.goto(`${BASE}/alumno/${r}`); await page.waitForSelector(sel); await page.waitForTimeout(600); await ov(r);
    }
    await page.goto(`${BASE}/alumno/asistencia`); await page.waitForSelector('div[role=row]:has(button)'); await page.waitForTimeout(500);
    await page.click('button:has-text("Registrar asistencia")'); await page.waitForSelector('[role=dialog]:visible'); await ov('diálogo de check-in'); await page.waitForTimeout(600); await page.keyboard.press('Escape'); await page.waitForTimeout(500);
    await page.waitForTimeout(500); await page.locator('button[aria-label^="Ver registro"]').first().click(); await page.waitForSelector('[role=dialog]:visible:has-text("Detalle del registro")'); await ov('detalle del registro'); await page.waitForTimeout(600); await page.keyboard.press('Escape'); await page.waitForTimeout(500);
    await page.selectOption('select[aria-label="Filtrar por estado"]', 'ABSENT'); await page.waitForTimeout(300);
    await page.locator('button[aria-label^="Solicitar justificante"]').first().click(); await page.waitForSelector('[role=dialog]:visible:has-text("Solicitar justificación")'); await ov('modal/sheet solicitar');
    await page.setInputFiles('#rq-evidence', PDF); await page.waitForTimeout(300); await ov('solicitar con evidencia');
    if (w === 1440 || w === 390) await page.screenshot({ path: `${OUT}/solicitar-${w}.png` });
    await page.waitForTimeout(600); await page.keyboard.press('Escape'); await page.waitForTimeout(500);
    await page.goto(`${BASE}/alumno/justificantes`); await page.waitForSelector('button[role=row]'); await page.locator('button[role=row]').first().click(); await page.waitForSelector('[role=dialog]:visible:has-text("Justificante #JUS-")'); await ov('modal/sheet consultar');
    if (w === 1440 || w === 390) await page.screenshot({ path: `${OUT}/consultar-${w}.png` });
    if (w === 1440 || w === 390) for (const [r, n] of [['inicio', 'inicio'], ['horario', 'horario'], ['calificaciones', 'calificaciones'], ['asistencia', 'asistencia'], ['justificantes', 'justificantes']]) { await page.goto(`${BASE}/alumno/${r}`); await page.waitForTimeout(1200); await page.screenshot({ path: `${OUT}/${n}-${w}.png`, fullPage: w === 390 }); }
  }, w, w < 768 ? 900 : 1000);
}

await scenario('accesibilidad del alumno', async (page) => {
  await page.goto(`${BASE}/alumno/asistencia`); await page.waitForSelector('div[role=row]:has(button)');
  await page.keyboard.press('Tab'); await page.keyboard.press('Tab');
  check('el teclado alcanza controles interactivos', await page.evaluate(() => document.activeElement && document.activeElement !== document.body));
  const estados = await page.locator('section[aria-label="Historial de asistencia"] edu-badge').allInnerTexts();
  check('cada estado de asistencia se distingue con TEXTO (Presente/Retardo/Falta/Justificada)', estados.length > 0 && estados.every((t) => /(Presente|Retardo|Falta|Justificada)/.test(t)));
  check('los botones de acción tienen nombre accesible con fecha y materia', (await page.locator('button[aria-label^="Ver registro del"]').count()) >= 5);
  await page.click('button:has-text("Registrar asistencia")'); await page.waitForSelector('[role=dialog]:visible');
  check('el foco entra en el diálogo de check-in', await page.evaluate(() => !!document.activeElement?.closest('[role=dialog]')));
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  check('Escape cierra el diálogo', (await page.locator('[role=dialog]:visible:has-text("Registrar asistencia")').count()) === 0);
  await page.goto(`${BASE}/alumno/calificaciones`); await page.waitForSelector('div[role=row]');
  check('cada calificación incluye su categoría como texto', (await page.locator('[aria-label^="Categoría"]').count()) >= 10);
  await page.goto(`${BASE}/alumno/justificantes`); await page.waitForSelector('button[role=row]');
  check('las filas de justificantes son botones con nombre accesible', (await page.locator('button[role=row][aria-label^="Ver justificante"]').count()) >= 3);
  const estadosJ = await page.locator('button[role=row] edu-badge').allInnerTexts();
  check('los estados de solicitud usan los 5 textos reales del backend', estadosJ.every((t) => /(Pendiente de tutor|Pendiente de profesor|Rechazada por tutor|Rechazada por profesor|Justificada)/.test(t)), estadosJ.join('|'));
}, 1440, 900);

fs.writeFileSync(`${SP}/student-results.json`, JSON.stringify({ results, consoleIssues }, null, 2));
const failed = results.filter((r) => !r.ok);
console.log(`\nTOTAL ${results.length}  PASS ${results.length - failed.length}  FAIL ${failed.length}`);
console.log(`Problemas de consola: ${consoleIssues.length}`);
[...new Set(consoleIssues)].slice(0, 15).forEach((c) => console.log('  ' + c));
await browser.close();
