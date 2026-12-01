// Regresión de los defectos corregidos en la Fase 7 (hardening). Playwright; NO son pruebas unitarias.
// Requisitos: `npm start` (http://localhost:4200, build development) y, para la comprobación del artefacto, `npm run build` previo.
// Uso: node scripts/e2e/hardening.mjs
import { createRequire } from 'node:module';
import nodePath from 'node:path';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('@playwright/test');
const ROOT = nodePath.resolve(import.meta.dirname, '../..');
const OUT = nodePath.join(ROOT, '.design-reference/phase7/e2e');
fs.mkdirSync(OUT, { recursive: true });
const BASE = 'http://localhost:4200';
const MONDAY = new Date('2026-11-23T16:40:00');
const ACC = { alumno: ['22170001', 'demo-alumno-2026'], profesor: ['10000002', 'demo-docente-2026'], tutor: ['10000003', 'demo-tutor-2026'], director: ['10000004', 'demo-director-2026'] };
const browser = await chromium.launch();
const results = [];
const consoleIssues = [];
const check = (name, ok, extra = '') => { results.push({ name, ok: !!ok, extra }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  -> ' + String(extra).slice(0, 200) : ''}`); };
const norm = (t) => String(t).replace(/\s+/g, ' ').trim().toLowerCase();
const num = (t) => Number((String(t).match(/-?\d+(\.\d+)?/) ?? ['NaN'])[0]);

async function session(role, w = 1440, h = 1000) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, locale: 'es-MX' });
  const page = await ctx.newPage();
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && consoleIssues.push(`${m.type()}: ${m.text()}`));
  page.on('pageerror', (e) => consoleIssues.push(`pageerror: ${e.message}`));
  await page.clock.setFixedTime(MONDAY);
  await page.goto(BASE + '/login');
  if (role) await login(page, role);
  return { ctx, page };
}
async function login(page, role) {
  await page.fill('#institutional_number', ACC[role][0]); await page.fill('#password', ACC[role][1]);
  await page.click('button[type=submit]'); await page.waitForURL(`**/${role}/inicio`);
}
async function logout(page) {
  await page.click('edu-topbar button[aria-controls="user-menu"]'); await page.click('#user-menu >> text=Cerrar sesión'); await page.waitForURL('**/login');
}
const storage = (page) => page.evaluate(() => ({ local: Object.fromEntries(Object.entries(localStorage)), session: Object.fromEntries(Object.entries(sessionStorage)) }));
async function scenario(name, fn, role) {
  let s;
  try { s = await session(role); await fn(s.page); } catch (e) { check(`${name} (excepción)`, false, String(e.message).split('\n')[0]); } finally { await s?.ctx.close(); }
}

// 1. Almacenamiento y cierre de sesión
for (const role of ['alumno', 'profesor', 'tutor', 'director']) {
  await scenario(`almacenamiento ${role}`, async (page) => {
    const st = await storage(page);
    const dump = JSON.stringify(st).toLowerCase();
    check(`${role}: localStorage vacío tras iniciar sesión`, Object.keys(st.local).length === 0);
    check(`${role}: sessionStorage solo guarda la pista demo`, Object.keys(st.session).every((k) => k === 'edutrak.demo.session-hint'));
    check(`${role}: ni contraseñas ni tokens en el almacenamiento`, !/demo-\w+-2026|"password"|access_?token|refresh_?token|bearer|eyj/.test(dump), dump.slice(0, 120));
    await logout(page);
    const after = await storage(page);
    check(`${role}: el cierre de sesión borra el almacenamiento`, Object.keys(after.local).length === 0 && Object.keys(after.session).length === 0);
    await page.goto(`${BASE}/${role}/inicio`); await page.waitForURL('**/login**');
    check(`${role}: tras cerrar sesión, la URL protegida redirige a login`, true);
  }, role);
}

// 2. returnUrl: sin redirecciones externas ni a otros roles
await scenario('returnUrl externo', async (page) => {
  for (const ret of ['https://evil.example/x', '//evil.example', 'javascript:alert(1)', '/director/inicio']) {
    await page.goto(`${BASE}/login?returnUrl=${encodeURIComponent(ret)}`);
    await page.fill('#institutional_number', ACC.alumno[0]); await page.fill('#password', ACC.alumno[1]); await page.click('button[type=submit]');
    await page.waitForURL('**/alumno/inicio', { timeout: 8000 }).catch(() => {});
    check(`returnUrl «${ret.slice(0, 28)}» → inicio propio, sin salir del origen`, new URL(page.url()).origin === BASE && new URL(page.url()).pathname === '/alumno/inicio', page.url());
    await logout(page);
  }
});

// 3. Marcadores del Director: «Pronto» y aviso honesto
await scenario('marcadores del Director', async (page) => {
  const pronto = await page.locator('edu-sidebar span:has-text("Pronto")').count();
  // Cierre de la integración: Asignaciones de tutores, Analytics y Alertas ya tienen pantalla; solo Auditoría sigue sin contrato.
  check('el sidebar marca solo 1 destino sin pantalla (Auditoría) como «Pronto»', pronto === 1, String(pronto));
  for (const r of ['auditoria']) {
    await page.goto(`${BASE}/director/${r}`); await page.waitForSelector('edu-placeholder-page');
    const t = norm(await page.locator('edu-placeholder-page').innerText());
    check(`/director/${r}: aviso «Aún no disponible» (sin referirse a «fases»)`, t.includes('aún no disponible') && !t.includes('fase 1'));
  }
}, 'director');

// 4. Iconos: ningún svg de icono queda vacío (los datos Lucide se extraen con scripts/generate-icons.mjs)
for (const [role, routes] of Object.entries({ director: ['inicio', 'periodos', 'grupos', 'horarios'], profesor: ['inicio', 'grupos', 'asistencia', 'horario', 'calificaciones', 'justificantes'], tutor: ['inicio', 'alumnos', 'alertas', 'estadisticas', 'justificantes', 'seguimientos'], alumno: ['inicio', 'horario', 'calificaciones', 'asistencia', 'justificantes'] })) {
  await scenario(`iconos ${role}`, async (page) => {
    let empty = 0; let total = 0;
    for (const r of routes) {
      await page.goto(`${BASE}/${role}/${r}`); await page.waitForTimeout(1500);
      const c = await page.evaluate(() => { const svgs = [...document.querySelectorAll('edu-icon svg')]; return { total: svgs.length, empty: svgs.filter((s) => s.children.length === 0).length }; });
      total += c.total; empty += c.empty;
    }
    check(`${role}: los iconos de ${routes.length} pantallas se dibujan (ninguno vacío)`, total > 20 && empty === 0, `${total} iconos, ${empty} vacíos`);
  }, role);
}

// 5. Consistencia de la asistencia entre el Director y el historial al crecer (ya no hay ventana de 16 sesiones)
await scenario('asistencia sin ventana de 16 sesiones', async (page) => {
  const overview = async () => {
    await page.click('edu-sidebar a:has-text("Inicio")'); await page.waitForSelector('edu-director-home-page'); await page.waitForTimeout(600);
    const r = await page.evaluate(() => new Promise((resolve) => window.ng.getComponent(document.querySelector('edu-director-home-page')).service.analytics.overview({}).subscribe((v) => resolve(v))));
    const g = r.find((x) => x.group.code === '5A' && x.academic_term.status === 'active');
    return g.attendance;
  };
  const before = await overview();
  await logout(page); await login(page, 'profesor');
  await page.click('edu-sidebar a:has-text("Asistencia")'); await page.waitForSelector('button:has-text("Iniciar")');
  await page.locator('button:has-text("Iniciar")').first().click(); await page.waitForSelector('[role=dialog]:visible'); await page.click('button[type=submit]:has-text("Iniciar asistencia")');
  await page.waitForURL('**/profesor/asistencia/*'); await page.waitForSelector('h1:has-text("Asistencia activa")'); await page.waitForTimeout(600);
  await page.click('[role=tab]:has-text("Manual") >> visible=true'); await page.locator('button[aria-label^="Marcar presente a "]').first().click(); await page.waitForTimeout(500);
  await page.click('header button:has-text("Finalizar asistencia")'); await page.click('[role=dialog]:visible button:has-text("Finalizar asistencia")'); await page.waitForTimeout(1200);
  await logout(page); await login(page, 'director');
  const after = await overview();
  check('una sesión nueva suma sus 27 registros a la analítica del Director (sin salir ventana alguna)', after.closed_session_records === before.closed_session_records + 27, `${before.closed_session_records} → ${after.closed_session_records}`);
}, 'director');

// 6. Artefacto de producción (análisis estático del build ya generado)
const dist = nodePath.join(ROOT, 'dist/edutrak/browser');
if (fs.existsSync(dist)) {
  const files = fs.readdirSync(dist).filter((f) => f.endsWith('.js'));
  const grep = (re) => files.filter((f) => re.test(fs.readFileSync(nodePath.join(dist, f), 'utf8')));
  const isProd = !fs.readdirSync(dist).some((f) => f.endsWith('.map'));
  check('artefacto: es un build sin mapas de código (producción)', isProd);
  check('artefacto: sin credenciales demo en ningún chunk', grep(/demo-(alumno|docente|tutor|director|temporal)-2026/).length === 0);
  check('artefacto: sin semilla ni MockDatabase en ningún chunk', grep(/MockDatabase|mulberry32|qrTokens/).length === 0);
  check('artefacto: sin repositorios mock en ningún chunk', grep(/Docente Demo|Aguilar/).length === 0);
} else check('artefacto: dist/ no existe (ejecuta `npm run build` antes)', false);

fs.writeFileSync(nodePath.join(OUT, 'hardening-results.json'), JSON.stringify({ results, consoleIssues }, null, 2));
const failed = results.filter((r) => !r.ok);
console.log(`\nTOTAL ${results.length}  PASS ${results.length - failed.length}  FAIL ${failed.length}`);
console.log(`Problemas de consola: ${consoleIssues.length}`);
[...new Set(consoleIssues)].slice(0, 10).forEach((c) => console.log('  ' + c));
await browser.close();
