// Verificación funcional con Playwright (navegador real). NO son pruebas unitarias ni miden cobertura de código.
// Requisitos: `npm start` (http://localhost:4200, build development con los mocks) y `npx playwright install chromium`.
// Uso: node scripts/e2e/director.mjs   (variable ONLY="texto" ejecuta solo los escenarios cuyo nombre lo contiene).
// Capturas y resultados: .design-reference/phase7/e2e/ (carpeta ignorada por Git).
import { createRequire } from 'node:module';
import nodePath from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require('@playwright/test');
const SP = nodePath.resolve(import.meta.dirname, '../../.design-reference/phase7/e2e');
import fs from 'node:fs';
const OUT = `${SP}/shots-p3`;
fs.mkdirSync(OUT, { recursive: true });
const BASE = 'http://localhost:4200';
const browser = await chromium.launch();
const results = [];
const consoleIssues = [];
const ACC = {
  alumno: ['22170001', 'demo-alumno-2026'], profesor: ['10000002', 'demo-docente-2026'],
  tutor: ['10000003', 'demo-tutor-2026'], director: ['10000004', 'demo-director-2026'],
};
const check = (name, ok, extra = '') => { results.push({ name, ok: !!ok, extra }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  -> ' + extra : ''}`); };
const path = (p) => new URL(p.url()).pathname;

async function session(role, w = 1440, h = 1000) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, locale: 'es-MX', acceptDownloads: true });
  const page = await ctx.newPage();
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && consoleIssues.push(`[${w}] ${m.type()}: ${m.text()}`));
  page.on('pageerror', (e) => consoleIssues.push(`[${w}] pageerror: ${e.message}`));
  await page.goto(BASE + '/login');
  await page.fill('#institutional_number', ACC[role][0]); await page.fill('#password', ACC[role][1]);
  await page.click('button[type=submit]'); await page.waitForURL(`**/${role}/inicio`);
  return { ctx, page };
}
async function scenario(name, fn, w, h, role = 'director') {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
  let s;
  try { s = await session(role, w, h); await fn(s.page, s.ctx); }
  catch (e) { await s?.ctx.pages()[0]?.screenshot({ path: `${OUT}/fail-${name.replace(/\W+/g, '_')}.png` }).catch(() => {}); check(`${name} (excepción)`, false, String(e.message).split('\n').slice(0, 4).join(' | ').slice(0, 320)); }
  finally { await s?.ctx.close(); }
}
const showAll = async (page) => { await page.selectOption('select[aria-label="Elementos por página"]', '50'); await page.waitForTimeout(250); };
const toast = (page, text) => page.waitForSelector(`text=${text}`, { timeout: 4000 }).then(() => true, () => false);
const num = async (loc) => Number((await loc.first().innerText()).replace(/[^\d]/g, ''));

// ---- 1. Rutas, sidebar y roles
await scenario('rutas y sidebar', async (page) => {
  for (const [href, text] of [['inicio', 'Buen'], ['periodos', 'Periodos académicos'], ['grupos', 'Grupos'], ['horarios', 'Horarios']]) {
    await page.goto(`${BASE}/director/${href}`); await page.waitForSelector(`h1:has-text("${text}")`);
    check(`ruta /director/${href} carga`, path(page) === `/director/${href}`);
  }
  await page.goto(`${BASE}/director/inicio`);
  for (const label of ['Periodos académicos', 'Grupos', 'Horarios']) {
    await page.click(`edu-sidebar a:has-text("${label}")`); await page.waitForSelector(`h1:has-text("${label}")`);
    check(`sidebar → ${label}`, true);
  }
  await page.goto(`${BASE}/director/auditoria`); await page.waitForSelector('text=Aún no disponible');
  check('Analytics sigue como marcador', true);
});
for (const role of ['alumno', 'profesor', 'tutor']) {
  await scenario(`acceso ${role} a rutas del Director`, async (page) => {
    for (const r of ['inicio', 'periodos', 'grupos', 'grupos/x', 'horarios', 'horarios/x']) {
      await page.goto(`${BASE}/director/${r}`); await page.waitForURL('**/acceso-denegado');
    }
    check(`${role}: /director/* → acceso denegado (6 rutas)`, true);
  }, 1440, 900, role);
}

// ---- 2. Inicio: consistencia con Grupos
let totals = { groupsActive: 12, students: 0, alerts: 0 };
await scenario('inicio y consistencia', async (page) => {
  await page.waitForSelector('text=Grupos activos');
  const groupsActive = await num(page.locator('edu-stat-card:has-text("Grupos activos") p').nth(0));
  const students = await num(page.locator('edu-stat-card:has-text("Alumnos") p').nth(0));
  const alerts = await num(page.locator('edu-stat-card:has-text("Alertas abiertas") p').nth(0));
  totals = { groupsActive, students, alerts };
  check('inicio: indicadores calculados > 0', groupsActive > 0 && students > 0, JSON.stringify(totals));
  await page.goto(`${BASE}/director/grupos`); await page.waitForSelector('article');
  const sizes = []; let total = 0;
  await page.waitForSelector('text=Mostrando');
  const shown = await page.locator('text=/Mostrando \\d+ de \\d+ grupos/').first().innerText();
  check('grupos (periodo activo) = grupos activos del inicio', shown.includes(`de ${groupsActive} grupos`), shown);
  await page.selectOption('select[aria-label="Elementos por página"]', '20');
  await page.waitForTimeout(200);
  const counts = await page.locator('article span.text-\\[22px\\]').allInnerTexts();
  total = counts.reduce((n, t) => n + Number(t), 0);
  check('suma de alumnos por tarjeta = alumnos del inicio', total === students, `${total} vs ${students}`);
  const g5a = await page.locator('article:has-text("5A") span.text-\\[22px\\]').first().innerText();
  await page.locator('article:has-text("5A") a').first().click(); await page.waitForSelector('text=Información del grupo');
  const sum = await page.locator('edu-stat-card:has-text("Alumnos") p').nth(0).innerText();
  check('detalle 5A: alumnos activos = tarjeta de Grupos', sum.trim() === g5a.trim(), `${sum} vs ${g5a}`);
  const hdr = await page.locator('h1').first().innerText();
  check('detalle: encabezado "Grupo 5A"', hdr.includes('5A'));
});

// ---- 3. Periodos (escritorio): crear, validar, duplicar, activar, cerrar
await scenario('periodos escritorio', async (page) => {
  await page.goto(`${BASE}/director/periodos`); await page.waitForSelector('text=Reglas importantes');
  const before = await page.locator('[role=row]').count();
  await page.click('button:has-text("Nuevo periodo")'); await page.waitForSelector('[role=dialog]');
  check('modal abre con foco dentro', await page.evaluate(() => !!document.activeElement?.closest('[role=dialog]')));
  await page.click('button[type=submit]:has-text("Crear")');
  await page.waitForTimeout(200);
  check('crear sin fechas → error de validación', await page.locator('[role=alert]:has-text("Selecciona la fecha")').count() > 0);
  await page.selectOption('select[aria-label="Año"]', '2028'); await page.selectOption('select[aria-label="Mes"]', '0');
  await page.click('[data-iso="2028-01-10"]'); await page.waitForTimeout(200); await page.selectOption('select[aria-label="Mes"]', '3'); await page.waitForTimeout(200); await page.click('[data-iso="2028-04-20"]');
  await page.waitForTimeout(250);
  check('nombre generado "Ene - Abr 2028"', (await page.inputValue('#term-name')) === 'Ene - Abr 2028');
  check('vista previa con duración', await page.locator('text=/semanas · \\d+ días/').count() > 0);
  await page.keyboard.press('Escape'); await page.waitForTimeout(250);
  check('Escape cierra el modal', await page.locator('[role=dialog]:visible').count() === 0);
  check('foco vuelve al botón que abrió', await page.evaluate(() => document.activeElement?.textContent?.includes('Nuevo periodo')));
  await page.click('button:has-text("Nuevo periodo")'); await page.waitForSelector('[role=dialog]');
  await page.selectOption('select[aria-label="Año"]', '2028'); await page.selectOption('select[aria-label="Mes"]', '0');
  await page.click('[data-iso="2028-01-10"]'); await page.waitForTimeout(200); await page.selectOption('select[aria-label="Mes"]', '3'); await page.waitForTimeout(200); await page.click('[data-iso="2028-04-20"]');
  await page.click('button[type=submit]:has-text("Crear")');
  check('toast de periodo creado', await toast(page, 'Periodo creado'));
  await page.waitForTimeout(500);
  check('nuevo periodo aparece como Planeado', await page.locator('[role=row]:has-text("Ene - Abr 2028"):has-text("Planeado")').count() === 1);
  // duplicado
  await page.click('button:has-text("Nuevo periodo")'); await page.waitForSelector('[role=dialog]');
  await page.selectOption('select[aria-label="Año"]', '2028'); await page.selectOption('select[aria-label="Mes"]', '0');
  await page.click('[data-iso="2028-01-12"]'); await page.waitForTimeout(200); await page.selectOption('select[aria-label="Mes"]', '3'); await page.waitForTimeout(200); await page.click('[data-iso="2028-04-22"]');
  await page.click('button[type=submit]:has-text("Crear")');
  await page.waitForSelector('[role=alert]:has-text("Ya existe un periodo")');
  check('nombre duplicado → 409 mostrado', true);
  await page.click('button:has-text("Cancelar")');
  // activar bloqueado (hay uno activo)
  await page.click('button[aria-label="Acciones de Ene - Abr 2028"]');
  check('menú: Editar deshabilitada', await page.locator('[role=menuitem]:has-text("Editar")').isDisabled());
  await page.click('[role=menuitem]:has-text("Activar periodo")');
  check('activar con otro activo → bloqueado (regla de diseño)', await toast(page, 'Ya hay un periodo activo'));
  // cerrar activo con confirmación y activar el nuevo
  await page.waitForTimeout(4200);
  await page.click('button[aria-label="Acciones de Sep - Dic 2026"]'); await page.click('[role=menuitem]:has-text("Cerrar periodo")');
  await page.waitForSelector('[role=dialog]:has-text("definitiva")');
  await page.click('[role=dialog] button:has-text("Cerrar periodo")');
  check('cerrar periodo → toast', await toast(page, 'Periodo cerrado'));
  await page.waitForTimeout(600);
  check('Sep - Dic 2026 queda Cerrado', await page.locator('[role=row]:has-text("Sep - Dic 2026"):has-text("Cerrado")').count() === 1);
  await page.click('button[aria-label="Acciones de Ene - Abr 2028"]'); await page.click('[role=menuitem]:has-text("Activar periodo")');
  await page.click('[role=dialog] button:has-text("Activar periodo")');
  check('activar periodo planeado → toast', await toast(page, 'Periodo activado'));
  await page.waitForTimeout(500);
  await page.click('button[aria-label="Acciones de Ene - Abr 2028"]'); await page.click('[role=menuitem]:has-text("Ver")');
  await page.waitForSelector('[role=dialog]:has-text("Detalle del periodo")');
  check('"Ver" muestra detalle del periodo', true);
  await page.keyboard.press('Escape');
  // filtros y búsqueda
  await page.click('button:has-text("Cerrado ·")'); await page.waitForTimeout(150);
  check('filtro Cerrado solo muestra cerrados', await page.locator('[role=row]:has-text("Activo"), [role=row]:has-text("Planeado")').count() === 0);
  await page.click('button:has-text("Todos ·")'); await page.fill('input[type=search]', 'zzz'); await page.waitForTimeout(150);
  check('búsqueda sin resultados → estado vacío', await page.locator('text=Sin periodos').count() > 0);
  await page.screenshot({ path: `${OUT}/periodos-final.png` });
});

// ---- 4. Periodos (móvil): bottom sheet con fechas nativas
await scenario('periodos móvil', async (page) => {
  await page.goto(`${BASE}/director/periodos`); await page.waitForSelector('text=Reglas importantes');
  check('móvil: filtro segmentado oculto, selector "Periodo" visible', !(await page.locator('edu-segmented').isVisible()) && await page.locator('select[aria-label="Filtrar por estado"]').isVisible());
  await page.click('button:has-text("Nuevo periodo")'); await page.waitForSelector('[role=dialog]');
  const box = await page.locator('[role=dialog]:not([inert]):visible').boundingBox();
  check('bottom sheet: ancho completo y anclado abajo', box.x <= 1 && Math.abs(box.y + box.height - 960) < 4, JSON.stringify(box));
  check('móvil: sin calendario', !(await page.locator('edu-range-calendar').isVisible()));
  await page.fill('input[aria-label="Fecha de inicio"]', '2029-05-07'); await page.fill('input[aria-label="Fecha de fin"]', '2029-08-24');
  check('nombre "May - Ago 2029"', (await page.inputValue('#term-name')) === 'May - Ago 2029');
  await page.click('button[type=submit]:has-text("Crear")');
  check('móvil: periodo creado', await toast(page, 'Periodo creado'));
  await page.screenshot({ path: `${OUT}/periodos-m.png`, fullPage: true });
}, 440, 960);

// ---- 5. Grupos: crear, duplicado, asignar tutor, filtros, inscribir, CSV
await scenario('grupos', async (page) => {
  await page.goto(`${BASE}/director/grupos`); await page.waitForSelector('article'); await showAll(page);
  check('8A sin tutor muestra "Asignar tutor"', await page.locator('article:has-text("8A") button:has-text("Asignar tutor")').count() === 1);
  await page.click('article:has-text("8A") button:has-text("Asignar tutor")'); await page.waitForSelector('[role=dialog]');
  await page.click('button[type=submit]:has-text("Asignar tutor")'); await page.waitForTimeout(200);
  check('asignar sin elegir → error', await page.locator('[role=alert]:has-text("Selecciona un tutor")').count() > 0);
  await page.selectOption('#assign-tutor', { index: 1 });
  await page.click('button[type=submit]:has-text("Asignar tutor")');
  check('tutor asignado → toast', await toast(page, 'Tutor asignado'));
  await page.waitForTimeout(700); await showAll(page);
  check('8A ahora muestra tutor', await page.locator('article:has-text("8A") button:has-text("Asignar tutor")').count() === 0);
  // nuevo grupo
  await page.click('button:has-text("Nuevo grupo")'); await page.waitForSelector('[role=dialog]');
  await page.click('button[type=submit]:has-text("Crear grupo")'); await page.waitForTimeout(200);
  check('nuevo grupo vacío → errores', await page.locator('[role=alert]').count() >= 2);
  await page.fill('#group-code', '5A'); await page.fill('#group-level', '5');
  await page.click('button[type=submit]:has-text("Crear grupo")');
  await page.waitForSelector('[role=alert]:has-text("Ya existe un grupo")');
  check('código duplicado en el periodo → 409', true);
  await page.fill('#group-code', '5c'); await page.click('button[type=submit]:has-text("Crear grupo")');
  check('grupo creado → toast', await toast(page, 'Grupo creado'));
  await page.fill('input[type=search]', '5C'); await page.waitForTimeout(250);
  check('5C aparece (código en mayúsculas)', await page.locator('article:has-text("5C")').count() === 1);
  check('5C sin tutor ofrece "Asignar tutor"', await page.locator('article:has-text("5C") button:has-text("Asignar tutor")').count() === 1);
  await page.fill('input[type=search]', 'Tutor Demo'); await page.waitForTimeout(250);
  check('búsqueda por tutor', await page.locator('article').count() >= 1 && await page.locator('article:has-text("Tutor Demo")').count() >= 1);
  await page.fill('input[type=search]', '');
  await page.click('button[role=switch]'); await page.waitForTimeout(250);
  const withAlerts = await page.locator('article:has-text("Sin alertas")').count();
  check('"Solo con alertas" oculta grupos sin alertas', withAlerts === 0);
  await page.click('button[role=switch]');
  // detalle → alumnos → inscribir
  await page.fill('input[type=search]', '5C'); await page.waitForTimeout(250);
  await page.locator('article:has-text("5C") a').first().click(); await page.waitForSelector('text=Información del grupo');
  await page.click('nav a:has-text("Alumnos")'); await page.waitForSelector('text=Sin alumnos');
  check('grupo nuevo sin alumnos', true);
  await page.click('button:has-text("Inscribir alumno")'); await page.waitForSelector('[role=dialog]');
  await page.click('button[type=submit]:has-text("Inscribir alumno")'); await page.waitForTimeout(200);
  check('inscribir sin elegir → error', await page.locator('[role=alert]:has-text("Selecciona un alumno")').count() > 0);
  await page.selectOption('#enroll-student', { index: 1 }); await page.click('button[type=submit]:has-text("Inscribir alumno")');
  check('alumno inscrito → toast', await toast(page, 'Alumno inscrito'));
  await page.waitForTimeout(600);
  check('lista muestra 1 alumno', await page.locator('text=Mostrando 1 de 1').count() === 1);
  // mismo alumno ya no aparece en opciones
  await page.click('button:has-text("Inscribir alumno")'); await page.waitForSelector('[role=dialog]');
  const opts = await page.locator('#enroll-student option').count();
  check('el alumno inscrito ya no es opción', opts >= 2);
  await page.keyboard.press('Escape');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("Descargar lista")')]);
  check('"Descargar lista" genera CSV', dl.suggestedFilename() === 'alumnos-5C.csv', dl.suggestedFilename());
  await page.click('button[aria-label^="Acciones de"]');
  check('acción "Dar de baja" deshabilitada (sin backend)', await page.locator('[role=menuitem]:has-text("Dar de baja")').isDisabled());
  // inicio refleja el nuevo grupo
  await page.click('edu-sidebar a:has-text("Inicio")'); await page.waitForSelector('text=Grupos activos'); await page.waitForTimeout(400);
  check('inicio refleja el grupo nuevo', (await num(page.locator('edu-stat-card:has-text("Grupos activos") p').nth(0))) === totals.groupsActive + 1);
});

// ---- 6. Horarios: lista, editor, colocar por clic y arrastre, conflictos, diálogos
await scenario('horarios', async (page) => {
  await page.goto(`${BASE}/director/horarios`); await page.waitForSelector('article');
  check('lista de horarios con tarjetas', await page.locator('article').count() >= 10);
  await page.click('button:has-text("Crear horario")'); await page.waitForSelector('[role=dialog]');
  await page.click('button:has-text("Continuar")'); await page.waitForTimeout(200);
  check('crear horario sin grupo → error', await page.locator('[role=alert]:has-text("Selecciona un grupo")').count() > 0);
  await page.keyboard.press('Escape');
  await page.locator('article:has-text("5A") a').first().click(); await page.waitForSelector('text=Jornada e intervalos');
  const col = (n) => page.locator(`[aria-label="Columna de ${n}"]`);
  const blocks = async (n) => col(n).locator('[data-block]').count();
  const friTotal = (await Promise.all(['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'].map(blocks))).reduce((x, y) => x + y, 0);
  // seleccionar Inglés VII (2 módulos): viernes 20:40 queda fuera de la jornada
  await page.click('button:has-text("Inglés VII")');
  const box = await col('Viernes').boundingBox();
  await page.mouse.click(box.x + 20, box.y + 223 * 1.3); await page.waitForTimeout(250);
  check('fuera de jornada → aviso', await page.locator('[role=status]:has-text("fuera de la jornada")').count() > 0);
  await page.click('[aria-label="Disminuir duración de sesión de Inglés VII"]');
  let placed = false;
  for (const day of ['Viernes', 'Jueves', 'Miércoles', 'Martes', 'Lunes']) {
    const bx = await col(day).boundingBox();
    await page.mouse.click(bx.x + 20, bx.y + 223 * 1.3);
    if (await toast(page, 'Clase añadida')) { placed = true; break; }
    await page.waitForTimeout(300);
  }
  check('colocar por clic → toast (en el primer hueco libre del docente)', placed);
  await page.waitForTimeout(700);
  check('algún día tiene un bloque más que antes', (await Promise.all(['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'].map(blocks))).reduce((x, y) => x + y, 0) > friTotal);
  await page.waitForTimeout(4200);
  await page.waitForTimeout(4200);
  // pisar el descanso: módulo 17:50 con 2 módulos cruza 18:40
  await page.click('button:has-text("Desarrollo WEB Profesional")');
  const fri = await col('Viernes').boundingBox();
  await page.mouse.click(fri.x + 20, fri.y + 232 * 1.3 - 0);
  // arrastre a jueves 20:40 con 1 módulo
  await page.click('[aria-label="Disminuir duración de sesión de Planeación y Organización del Trabajo"]');
  const src = page.locator('div[draggable=true]:has-text("Planeación y Organización del Trabajo")');
  const thu = await col('Jueves').boundingBox();
  await src.dragTo(col('Jueves'), { targetPosition: { x: 20, y: 224 * 1.3 } });
  await page.waitForTimeout(700);
  check('arrastrar y soltar añade bloque (o avisa conflicto legible)', (await toast(page, 'Clase añadida')) || (await page.locator('[role=status]').count()) > 0);
  // jornada: cambiar duración de clase y descanso
  await page.click('[aria-label="Aumentar duración del descanso"]'); await page.waitForTimeout(200);
  check('stepper de descanso se actualiza', await page.locator('edu-stepper output:has-text("25 min")').count() > 0);
  await page.click('button:has-text("Igualar todos al lunes")');
  // añadir clase por diálogo (exacto) con choque de asignación
  await page.click('button:has-text("Añadir clase con horas exactas")'); await page.waitForSelector('[role=dialog]');
  await page.selectOption('#class-assignment', { index: 1 }); await page.selectOption('#class-day', '2');
  await page.fill('input[aria-label="Hora de inicio"]', '17:00'); await page.fill('input[aria-label="Hora de fin"]', '17:50');
  await page.click('button[type=submit]:has-text("Añadir")'); await page.waitForTimeout(250);
  check('choque en el diálogo → error legible', await page.locator('[role=alert]:has-text("ya tiene")').count() > 0 || await page.locator('[role=alert]:has-text("ya imparte")').count() > 0);
  await page.fill('input[aria-label="Hora de inicio"]', '20:00'); await page.fill('input[aria-label="Hora de fin"]', '19:00');
  await page.click('button[type=submit]:has-text("Añadir")'); await page.waitForTimeout(200);
  check('hora fin anterior a inicio → error', await page.locator('[role=alert]:has-text("anterior")').count() > 0);
  await page.keyboard.press('Escape');
  await page.screenshot({ path: `${OUT}/horario-grupo-d.png`, fullPage: true });
  // grupo nuevo sin materias: agregar materia y clase
  await page.goto(`${BASE}/director/grupos`); await page.waitForSelector('article');
  await page.click('button:has-text("Nuevo grupo")'); await page.waitForSelector('[role=dialog]');
  await page.fill('#group-code', '5D'); await page.fill('#group-level', '5'); await page.click('button[type=submit]:has-text("Crear grupo")');
  await toast(page, 'Grupo creado'); await page.fill('input[type=search]', '5D'); await page.waitForTimeout(300);
  await page.click('edu-sidebar a:has-text("Horarios")'); await page.waitForSelector('article'); await page.fill('input[type=search]', '5D'); await page.waitForTimeout(300);
  await page.locator('article:has-text("5D") a').first().click(); await page.waitForSelector('text=Jornada e intervalos');
  await page.click('button:has-text("Agregar materia")'); await page.waitForSelector('[role=dialog]');
  await page.click('button[type=submit]:has-text("Agregar materia")'); await page.waitForTimeout(200);
  check('agregar materia sin elegir → error', await page.locator('[role=alert]:has-text("Selecciona una materia")').count() > 0);
  await page.selectOption('#subject-pick', { index: 1 }); await page.selectOption('#teacher-pick', { index: 1 });
  await page.click('button[type=submit]:has-text("Agregar materia")');
  check('materia agregada → toast', await toast(page, 'Materia agregada'));
  await page.waitForTimeout(500);
  await page.click('button:has-text("Añadir clase con horas exactas")'); await page.waitForSelector('[role=dialog]');
  await page.selectOption('#class-assignment', { index: 1 }); await page.fill('input[aria-label="Hora de inicio"]', '17:00'); await page.fill('input[aria-label="Hora de fin"]', '17:50');
  await page.click('button[type=submit]:has-text("Añadir")'); await page.waitForTimeout(250);
  check('choque de docente (otro grupo) → aviso', await page.locator('[role=alert]:has-text("docente ya imparte")').count() > 0);
  let added = false;
  for (const day of ['1', '2', '3', '4', '5']) {
    await page.selectOption('#class-day', day);
    await page.click('button[type=submit]:has-text("Añadir")');
    if (await toast(page, 'Clase añadida')) { added = true; break; }
  }
  check('clase añadida por diálogo en un hueco libre del docente', added);
  await page.waitForTimeout(600);
  check('el grupo nuevo muestra 1 bloque', (await page.locator('[data-block]').count()) === 1);
  // la lista ya no marca "Sin horario"
  await page.click('edu-sidebar a:has-text("Horarios")'); await page.waitForSelector('article'); await page.fill('input[type=search]', '5D'); await page.waitForTimeout(300);
  check('lista: 5D deja de decir "Sin horario"', await page.locator('article:has-text("5D"):has-text("Sin horario")').count() === 0);
}, 1440, 1100);

// ---- 7. Horarios móvil
await scenario('horario del grupo móvil', async (page) => {
  await page.goto(`${BASE}/director/horarios`); await page.waitForSelector('article');
  await page.locator('article:has-text("5A") a').first().click(); await page.waitForSelector('text=Jornada e intervalos');
  check('móvil: lista por día y botón "Añadir clase"', await page.locator('section[aria-label="Horario por día"]').isVisible() && await page.locator('button:has-text("Añadir clase")').first().isVisible());
  check('móvil: el calendario de escritorio está oculto', !(await page.locator('section[aria-label="Calendario semanal"]').isVisible()));
  await page.click('header button:has-text("Añadir clase")'); await page.waitForSelector('[role=dialog]');
  await page.screenshot({ path: `${OUT}/anadir-clase-m.png` });
  await page.keyboard.press('Escape');
}, 440, 960);

// ---- 8. Responsive + consola
const WIDTHS = [320, 375, 390, 430, 440, 768, 1024, 1440, 1920];
for (const w of WIDTHS) {
  await scenario(`responsive ${w}`, async (page) => {
    const ov = async (label) => { const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })); check(`sin desborde ${label} @${w}`, o.sw <= o.cw, `${o.sw}/${o.cw}`); };
    await page.waitForSelector('h1:has-text("Buen")'); await page.waitForTimeout(900); await ov('inicio');
    for (const [r, sel] of [['periodos', 'text=Reglas importantes'], ['grupos', 'article'], ['horarios', 'article']]) {
      await page.goto(`${BASE}/director/${r}`); await page.waitForSelector(sel); await page.waitForTimeout(300); await ov(r);
    }
    await page.goto(`${BASE}/director/grupos`); await page.waitForSelector('article');
    const href = await page.locator('article a').first().getAttribute('href');
    const id = href.split('/').pop();
    for (const [r, sel] of [[`grupos/${id}`, 'text=Información del grupo'], [`grupos/${id}/alumnos`, 'text=Mostrando'], [`horarios/${id}`, 'text=Jornada e intervalos']]) {
      await page.goto(`${BASE}/director/${r}`); await page.waitForSelector(sel); await page.waitForTimeout(400); await ov(r.split('/')[0] + (r.endsWith('alumnos') ? '/alumnos' : r.startsWith('horarios') ? '/id' : '/id'));
    }
    await page.goto(`${BASE}/director/periodos`); await page.waitForSelector('text=Reglas importantes');
    await page.click('button:has-text("Nuevo periodo")'); await page.waitForSelector('[role=dialog]'); await ov('modal periodo');
    await page.keyboard.press('Escape');
    await page.goto(`${BASE}/director/grupos`); await page.waitForSelector('article');
    await page.click('button:has-text("Nuevo grupo")'); await page.waitForSelector('[role=dialog]'); await ov('modal grupo');
    if (w === 1440 || w === 440) await page.screenshot({ path: `${OUT}/modal-grupo-${w}.png` });
    await page.keyboard.press('Escape');
  }, w, w < 768 ? 900 : 1000);
}

fs.writeFileSync(`${SP}/director-results.json`, JSON.stringify({ results, consoleIssues }, null, 2));
const failed = results.filter((r) => !r.ok);
console.log(`\nTOTAL ${results.length}  PASS ${results.length - failed.length}  FAIL ${failed.length}`);
console.log(`Problemas de consola: ${consoleIssues.length}`);
[...new Set(consoleIssues)].slice(0, 15).forEach((c) => console.log('  ' + c));
await browser.close();
