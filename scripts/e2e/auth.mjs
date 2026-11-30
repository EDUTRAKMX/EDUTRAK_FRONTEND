// Verificación funcional con Playwright (navegador real). NO son pruebas unitarias ni miden cobertura de código.
// Requisitos: `npm start` (http://localhost:4200, build development con los mocks) y `npx playwright install chromium`.
// Uso: node scripts/e2e/auth.mjs   (variable ONLY="texto" ejecuta solo los escenarios cuyo nombre lo contiene).
// Capturas y resultados: .design-reference/phase7/e2e/ (carpeta ignorada por Git).
import { createRequire } from 'node:module';
import nodePath from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require('@playwright/test');
const SP = nodePath.resolve(import.meta.dirname, '../../.design-reference/phase7/e2e');
import fs from 'node:fs';

const OUT = `${SP}/shots-auth`;
fs.mkdirSync(OUT, { recursive: true });
const BASE = 'http://localhost:4200';
const browser = await chromium.launch();
const results = [];
const consoleIssues = [];

function check(name, ok, extra = '') {
  results.push({ name, ok: !!ok, extra });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  -> ' + extra : ''}`);
}

async function ctxPage(width = 1440, height = 900, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, locale: 'es-MX', ...opts });
  const page = await ctx.newPage();
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) consoleIssues.push(`[${width}] ${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => consoleIssues.push(`[${width}] pageerror: ${e.message}`));
  return { ctx, page };
}

const path = (page) => new URL(page.url()).pathname;
const full = (page) => { const u = new URL(page.url()); return u.pathname + u.search; };

async function login(page, number, password) {
  await page.fill('#institutional_number', number);
  await page.fill('#password', password);
  await page.click('button[type=submit]');
}

const ACCOUNTS = {
  alumno: ['22170001', 'demo-alumno-2026', '/alumno/inicio', 'Alumno'],
  profesor: ['10000002', 'demo-docente-2026', '/profesor/inicio', 'Docente'],
  tutor: ['10000003', 'demo-tutor-2026', '/tutor/inicio', 'Tutor'],
  director: ['10000004', 'demo-director-2026', '/director/inicio', 'Director'],
};

// ---------- 1. Sin sesión ----------
{
  const { ctx, page } = await ctxPage();
  await page.goto(BASE + '/');
  await page.waitForURL('**/login');
  check('raíz sin sesión → /login', path(page) === '/login');
  await page.goto(BASE + '/director/inicio');
  await page.waitForURL('**/login**');
  check('ruta protegida sin sesión → /login con returnUrl', full(page) === '/login?returnUrl=%2Fdirector%2Finicio', full(page));
  await page.goto(BASE + '/ruta/inexistente');
  await page.waitForURL('**/login');
  check('ruta desconocida sin sesión → /login', path(page) === '/login');
  await page.goto(BASE + '/cambiar-contrasena');
  await page.waitForURL('**/login');
  check('/cambiar-contrasena sin sesión → /login', path(page) === '/login');
  await ctx.close();
}

// ---------- 2. Validaciones del login ----------
{
  const { ctx, page } = await ctxPage();
  await page.goto(BASE + '/login');
  await page.click('button[type=submit]');
  const numErr = await page.locator('#institutional_number-error').textContent();
  const pwErr = await page.locator('#password-error').textContent();
  check('campos vacíos muestran errores', /Ingresa tu número/.test(numErr) && /Ingresa tu contraseña/.test(pwErr), `${numErr} | ${pwErr}`);
  await page.waitForTimeout(100);
  check('foco en el primer campo inválido', await page.evaluate(() => document.activeElement?.id) === 'institutional_number');
  check('aria-invalid y aria-describedby', (await page.getAttribute('#institutional_number', 'aria-invalid')) === 'true' && (await page.getAttribute('#institutional_number', 'aria-describedby')) === 'institutional_number-error');
  await page.fill('#institutional_number', '123');
  await page.fill('#password', 'x');
  await page.click('button[type=submit]');
  check('número con formato inválido', /8 dígitos/.test(await page.locator('#institutional_number-error').textContent()));
  check('sin petición: sigue en login', path(page) === '/login');

  // mostrar / ocultar
  await page.fill('#password', 'secreto-123');
  check('contraseña oculta por defecto', (await page.getAttribute('#password', 'type')) === 'password');
  await page.click('button[aria-label="Mostrar contraseña"]');
  await page.waitForSelector('#password[type=text]');
  check('mostrar contraseña', true);
  check('aria-pressed + etiqueta cambian', (await page.getAttribute('button[aria-label="Ocultar contraseña"]', 'aria-pressed')) === 'true');
  await page.click('button[aria-label="Ocultar contraseña"]');
  await page.waitForSelector('#password[type=password]');
  check('ocultar contraseña', true);

  // credenciales incorrectas
  await login(page, '22170001', 'incorrecta-123');
  await page.waitForTimeout(700);
  await page.waitForSelector('[role=alert]:has-text("incorrectos")');
  check('credenciales incorrectas → mensaje genérico', true);
  check('contraseña se limpia y foco vuelve a ella', (await page.inputValue('#password')) === '' && (await page.evaluate(() => document.activeElement?.id)) === 'password');
  check('botón se rehabilita tras el error', !(await page.isDisabled('button[type=submit]')));
  // cuenta inexistente → mismo mensaje
  await login(page, '99999999', 'incorrecta-123');
  await page.waitForTimeout(700);
  await page.waitForSelector('[role=alert]:has-text("incorrectos")');
  check('cuenta inexistente → mismo mensaje', true);
  // límite de intentos (ya van 2 fallidos sobre 22170001 y 1 sobre 99999999 → completar 5 en 22170001)
  for (let i = 0; i < 4; i++) { await login(page, '22170001', 'incorrecta-123'); await page.waitForTimeout(700); }
  await login(page, '22170001', 'demo-alumno-2026');
  await page.waitForSelector('[role=alert]:has-text("Demasiados intentos")');
  check('5 fallos → 429 "Demasiados intentos" incluso con la contraseña correcta', true, await page.locator('[role=alert]:has-text("Demasiados")').first().textContent());
  await ctx.close();
}

// ---------- 3. Login por rol, perfil, logout (escritorio) ----------
for (const [role, [num, pw, home, first]] of Object.entries(ACCOUNTS)) {
  const { ctx, page } = await ctxPage();
  await page.goto(BASE + '/login');
  await login(page, num, pw);
  // estado de carga visible
  await page.waitForURL('**' + home);
  check(`login ${role} → ${home}`, path(page) === home);
  check(`${role}: saludo con nombre de la sesión`, (await page.locator('h1').first().textContent()).includes(first));
  const profileText = await page.locator('edu-topbar button[aria-controls="user-menu"]').innerText();
  check(`${role}: topbar muestra nombre y rol de la sesión`, profileText.includes(`${first} ${role === 'alumno' ? 'Demo' : 'Demo'}`), profileText.replace(/\n/g, ' | '));
  // recarga
  await page.reload();
  await page.waitForSelector('edu-topbar');
  check(`${role}: la sesión sobrevive a la recarga`, path(page) === home);
  // otro rol por URL
  const other = role === 'alumno' ? '/director/inicio' : '/alumno/inicio';
  await page.goto(BASE + other);
  await page.waitForURL('**/acceso-denegado');
  check(`${role}: ${other} → acceso denegado`, path(page) === '/acceso-denegado');
  check(`${role}: acceso denegado ofrece volver a su inicio`, (await page.locator(`a[href="${home}"]`).count()) === 1);
  await page.click(`a[href="${home}"]`);
  await page.waitForURL('**' + home);
  // login estando autenticado → redirige
  await page.goto(BASE + '/login');
  await page.waitForURL('**' + home);
  check(`${role}: /login con sesión → su inicio`, path(page) === home);
  // logout por menú de usuario
  await page.click('edu-topbar button[aria-controls="user-menu"]');
  await page.waitForSelector('#user-menu');
  check(`${role}: menú de usuario abre`, true);
  if (role === 'alumno') {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(250);
    check('Escape cierra el menú y devuelve el foco', !(await page.isVisible('#user-menu')) && (await page.evaluate(() => document.activeElement?.getAttribute('aria-controls'))) === 'user-menu');
    await page.click('edu-topbar button[aria-controls="user-menu"]');
  }
  await page.click('#user-menu >> text=Cerrar sesión');
  await page.waitForURL('**/login');
  check(`${role}: cerrar sesión → /login`, path(page) === '/login');
  await page.goto(BASE + home);
  await page.waitForURL('**/login**');
  check(`${role}: tras cerrar sesión la ruta vuelve a estar protegida`, path(page) === '/login');
  await page.reload();
  check(`${role}: recarga tras cerrar sesión sigue en login`, path(page) === '/login');
  await ctx.close();
}

// ---------- 4. returnUrl ----------
{
  const { ctx, page } = await ctxPage();
  await page.goto(BASE + '/tutor/alumnos');
  await page.waitForURL('**/login**');
  await login(page, ...ACCOUNTS.tutor.slice(0, 2));
  await page.waitForURL('**/tutor/alumnos');
  check('returnUrl del mismo rol se respeta', path(page) === '/tutor/alumnos');
  await ctx.close();
  const b = await ctxPage();
  await b.page.goto(BASE + '/director/horarios');
  await b.page.waitForURL('**/login**');
  await login(b.page, ...ACCOUNTS.alumno.slice(0, 2));
  await b.page.waitForURL('**/alumno/inicio');
  check('returnUrl de otro rol se ignora → inicio propio', path(b.page) === '/alumno/inicio');
  await b.ctx.close();
  const c = await ctxPage();
  await c.page.goto(BASE + '/login?returnUrl=//evil.example.com');
  await login(c.page, ...ACCOUNTS.alumno.slice(0, 2));
  await c.page.waitForURL('**/alumno/inicio');
  check('returnUrl externo (//host) se ignora', path(c.page) === '/alumno/inicio');
  await c.ctx.close();
}

// ---------- 5. Cambio obligatorio ----------
{
  const { ctx, page } = await ctxPage();
  await page.goto(BASE + '/login');
  await login(page, '22170099', 'demo-temporal-2026');
  await page.waitForURL('**/cambiar-contrasena');
  check('cuenta con cambio obligatorio → /cambiar-contrasena', path(page) === '/cambiar-contrasena');
  for (const p of ['/alumno/inicio', '/alumno/horario', '/director/inicio', '/']) {
    await page.goto(BASE + p);
    await page.waitForURL('**/cambiar-contrasena');
  }
  check('no accede a ninguna otra pantalla protegida', path(page) === '/cambiar-contrasena');
  await page.reload();
  await page.waitForSelector('#current_password');
  check('recarga durante el cambio obligatorio mantiene el flujo', path(page) === '/cambiar-contrasena');
  await page.click('button[type=submit]');
  await page.waitForTimeout(150);
  check('campos vacíos → 3 errores', (await page.locator('[role=alert]').count()) === 3);
  await page.fill('#current_password', 'demo-temporal-2026');
  await page.fill('#new_password', 'corta');
  await page.fill('#confirm_password', 'otra');
  await page.click('button[type=submit]');
  check('contraseña corta → mensaje de 10 caracteres', /al menos 10/.test(await page.locator('#new_password-error').textContent()));
  check('confirmación distinta → mensaje', /no coinciden/.test(await page.locator('#confirm_password-error').textContent()));
  await page.fill('#new_password', 'demo-temporal-2026');
  await page.fill('#confirm_password', 'demo-temporal-2026');
  await page.click('button[type=submit]');
  check('igual a la actual → mensaje same_password', /distinta de la actual/.test(await page.locator('#new_password-error').textContent()));
  await page.fill('#current_password', 'actual-equivocada');
  await page.fill('#new_password', 'nueva-contrasena-2026');
  await page.fill('#confirm_password', 'nueva-contrasena-2026');
  await page.click('button[type=submit]');
  await page.waitForSelector('[role=alert]:has-text("actual no es correcta")');
  check('contraseña actual incorrecta → 401 mapeado', true);
  await page.fill('#current_password', 'demo-temporal-2026');
  await page.click('button[type=submit]');
  await page.waitForURL('**/alumno/inicio');
  check('cambio exitoso → inicio del rol', path(page) === '/alumno/inicio');
  check('toast de confirmación', await page.isVisible('text=Contraseña actualizada'));
  await page.goto(BASE + '/cambiar-contrasena');
  await page.waitForURL('**/alumno/inicio');
  check('/cambiar-contrasena sin cambio pendiente → inicio', path(page) === '/alumno/inicio');
  await page.reload();
  await page.waitForSelector('edu-topbar');
  check('recarga tras el cambio no vuelve a exigirlo', path(page) === '/alumno/inicio');
  await ctx.close();
}

// ---------- 6. Expiración simulada ----------
{
  const { ctx, page } = await ctxPage();
  await page.clock.install({ time: new Date() });
  await page.goto(BASE + '/login');
  await login(page, ...ACCOUNTS.alumno.slice(0, 2));
  await page.clock.runFor('00:01'); // latencia del mock
  await page.waitForURL('**/alumno/inicio');
  await page.clock.runFor('20:00'); // pasa el access token (15 min): refresh silencioso
  check('a los 20 min la sesión sigue activa (renovación silenciosa)', path(page) === '/alumno/inicio');
  await page.clock.runFor('11:00'); // supera la vida máxima de 30 min
  await page.waitForURL('**/login**');
  check('al superar la vida máxima → /login?motivo=expirada', full(page) === '/login?motivo=expirada', full(page));
  check('aviso de sesión expirada visible', await page.isVisible('text=Tu sesión expiró'));
  await page.reload();
  check('tras expirar, la recarga no restaura la sesión', path(page) === '/login');
  await ctx.close();

  // expiración detectada por el guard (temporizadores detenidos, p. ej. equipo suspendido)
  const b = await ctxPage();
  await b.page.clock.install({ time: new Date() });
  await b.page.goto(BASE + '/login');
  await login(b.page, ...ACCOUNTS.tutor.slice(0, 2));
  await b.page.clock.runFor('00:01');
  await b.page.waitForURL('**/tutor/inicio');
  await b.page.clock.setSystemTime(new Date(Date.now() + 40 * 60_000));
  await b.page.click('edu-sidebar a:has-text("Mis alumnos")');
  await b.page.waitForURL('**/login**');
  check('guard detecta sesión vencida al navegar', full(b.page).includes('motivo=expirada') && full(b.page).includes('returnUrl'), full(b.page));
  await b.ctx.close();
}

// ---------- 7. Teclado ----------
{
  const { ctx, page } = await ctxPage();
  await page.goto(BASE + '/login');
  await page.waitForSelector('#institutional_number');
  const order = [];
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('Tab');
    order.push(await page.evaluate(() => document.activeElement?.id || document.activeElement?.getAttribute('aria-label') || document.activeElement?.tagName));
  }
  check('orden de tabulación: número → contraseña → mostrar → enviar', order[0] === 'institutional_number' && order[1] === 'password' && order[2] === 'Mostrar contraseña' && order[3] === 'BUTTON', order.join(' > '));
  await page.focus('button[aria-label="Mostrar contraseña"]');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#password[type=text]');
  check('el botón mostrar se activa con teclado', true);
  await page.fill('#institutional_number', '10000004');
  await page.fill('#password', 'demo-director-2026');
  await page.focus('#password');
  await page.keyboard.press('Enter');
  await page.waitForSelector('button[type=submit][disabled][aria-busy=true]', { timeout: 2000 });
  check('Enter envía el formulario y bloquea reenvíos (disabled + aria-busy)', true);
  await page.keyboard.press('Enter');
  await page.waitForURL('**/director/inicio');
  check('envío único → /director/inicio', path(page) === '/director/inicio');
  await ctx.close();
}

// ---------- 8. Móvil: menú y cierre de sesión ----------
{
  const { ctx, page } = await ctxPage(390, 844);
  await page.goto(BASE + '/login');
  await login(page, ...ACCOUNTS.profesor.slice(0, 2));
  await page.waitForURL('**/profesor/inicio');
  await page.click('button[aria-label="Abrir menú"]');
  check('móvil: menú con "Cerrar sesión"', await page.isVisible('edu-mobile-menu >> text=Cerrar sesión'));
  await page.screenshot({ path: `${OUT}/m-menu-logout-profesor.png` });
  await page.click('edu-mobile-menu >> text=Cerrar sesión');
  await page.waitForURL('**/login');
  check('móvil: cerrar sesión → /login', path(page) === '/login');
  await ctx.close();
}

// ---------- 9. Capturas, desbordes y consola por ancho ----------
const WIDTHS = [320, 375, 390, 430, 440, 768, 1024, 1440, 1920];
for (const w of WIDTHS) {
  const h = w < 768 ? 844 : 900;
  const { ctx, page } = await ctxPage(w, h);
  const overflow = async (label) => {
    const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    check(`sin desborde horizontal ${label} @${w}`, o.sw <= o.cw, `${o.sw}/${o.cw}`);
  };
  await page.goto(BASE + '/login');
  await page.waitForSelector('#institutional_number');
  await overflow('login');
  if (w === 390 || w === 1440 || w === 320 || w === 768) await page.screenshot({ path: `${OUT}/login-${w}.png`, fullPage: true });
  // con errores
  await page.click('button[type=submit]');
  await overflow('login con errores');
  await page.locator('details summary').click();
  await overflow('login con cuentas demo');
  if (w === 390 || w === 1440) await page.screenshot({ path: `${OUT}/login-demo-${w}.png`, fullPage: true });
  await page.locator('details button:has-text("Usar")').last().click(); // cuenta con cambio obligatorio
  await page.click('button[type=submit]');
  await page.waitForURL('**/cambiar-contrasena');
  await overflow('cambio de contraseña');
  await page.click('button[type=submit]');
  await overflow('cambio de contraseña con errores');
  if (w === 390 || w === 1440) await page.screenshot({ path: `${OUT}/cambiar-${w}.png`, fullPage: true });
  await page.click('button:has-text("Cerrar sesión")');
  await page.waitForURL('**/login');
  await page.goto(BASE + '/acceso-denegado');
  await overflow('acceso denegado (sin sesión)');
  if (w === 390 || w === 1440) await page.screenshot({ path: `${OUT}/denegado-${w}.png`, fullPage: true });
  // shells autenticados
  for (const [role, [num, pw, home]] of Object.entries(ACCOUNTS)) {
    await page.goto(BASE + '/login');
    await login(page, num, pw);
    await page.waitForURL('**' + home);
    await page.waitForTimeout(350);
    await overflow(`shell ${role}`);
    if (w >= 1024) {
      await page.click('edu-topbar button[aria-controls="user-menu"]');
      await overflow(`shell ${role} con menú de usuario`);
      if (role === 'director' && (w === 1440 || w === 1024)) await page.screenshot({ path: `${OUT}/shell-menu-${w}.png` });
      await page.keyboard.press('Escape');
    }
    await page.evaluate(() => sessionStorage.clear());
    await page.goto(BASE + '/login');
    await page.reload();
  }
  await ctx.close();
}

fs.writeFileSync(`${SP}/auth-results.json`, JSON.stringify({ results, consoleIssues }, null, 2));
const failed = results.filter((r) => !r.ok);
console.log(`\nTOTAL ${results.length}  PASS ${results.length - failed.length}  FAIL ${failed.length}`);
console.log(`Problemas de consola: ${consoleIssues.length}`);
consoleIssues.slice(0, 20).forEach((c) => console.log('  ' + c));
await browser.close();
