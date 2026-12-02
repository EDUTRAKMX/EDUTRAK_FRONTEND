// Captura las imágenes REALES del manual de usuario (docs/assets/unidad3/manual/ del repositorio de la organización) desde la aplicación
// Angular corriendo contra la API Go y PostgreSQL con datos FICTICIOS de `seed demo`. No usa mocks.
// Requisitos: igual que scenario-security.mjs. Salida: MANUAL_OUT (por defecto ../.github/docs/assets/unidad3/manual).
// Las capturas con secreto TOTP, QR de enrolamiento o códigos de respaldo (64, 65, 67) se generan localmente pero NO se publican;
// el manual las describe con texto. La cuenta usada para enrolar MFA queda como estaba (MFA desactivada) al terminar.
import crypto from 'node:crypto';
import fs from 'node:fs';
import nodePath from 'node:path';
import { BASE, ACCOUNTS, PASSWORD, check, finish, launch, login, newUser, pathOf } from './lib.mjs';
import { apiClient } from './api.mjs';

const OUT_DIR = process.env.MANUAL_OUT ?? nodePath.resolve(import.meta.dirname, '../../../.github/docs/assets/unidad3/manual');
const API_LOG = process.env.API_LOG ?? nodePath.resolve(import.meta.dirname, '../../../EDUTRAK BACK/tmp/api.log');
fs.mkdirSync(OUT_DIR, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function totp(secretB32, stepOffset = 0) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const c of secretB32.toUpperCase()) bits += alphabet.indexOf(c).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000) + stepOffset));
  const h = crypto.createHmac('sha1', key).update(counter).digest();
  const o = h[19] & 0xf;
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000)).padStart(6, '0');
}
const deliveries = (to) => (fs.existsSync(API_LOG) ? fs.readFileSync(API_LOG, 'utf8').split(/\r?\n/).filter((l) => l.includes(`to=${to}`)) : []);
/** Espera una entrega NUEVA (el envío es asíncrono) y devuelve su código. */
async function deliveredCode(to, before) {
  for (let i = 0; i < 40; i++) {
    const lines = deliveries(to);
    if (lines.length > before) { const m = /code=(\d{8})/.exec(lines[lines.length - 1]); if (m) return m[1]; }
    await sleep(250);
  }
  return null;
}

let count = 0;
async function shot(page, name, { full = false } = {}) {
  await page.mouse.move(0, 0);
  await sleep(500);
  await page.screenshot({ path: nodePath.join(OUT_DIR, `${name}.png`), fullPage: full });
  count++;
  check(`captura ${name}`, fs.statSync(nodePath.join(OUT_DIR, `${name}.png`)).size > 5_000);
}
async function visit(page, path, name, opts) {
  await page.goto(`${BASE}${path}`);
  await page.waitForLoadState('networkidle');
  await sleep(800);
  await shot(page, name, opts);
}

const browser = await launch();

// Pantallas públicas.
{
  const u = await newUser(browser, 'm-public');
  await u.page.goto(`${BASE}/login`);
  await u.page.waitForSelector('#institutional_number');
  await shot(u.page, '01-login');
  await u.page.fill('#institutional_number', ACCOUNTS.ana);
  await u.page.fill('#password', 'contraseña-incorrecta-1');
  await u.page.press('#password', 'Enter');
  await u.page.waitForSelector('[role=alert]');
  await shot(u.page, '02-login-error');
  await u.ctx.close();
}

// Un recorrido por rol (escritorio).
const roles = [
  ['alumno', ACCOUNTS.ana, [['/alumno/inicio', '10-alumno-inicio'], ['/alumno/horario', '11-alumno-horario'], ['/alumno/calificaciones', '12-alumno-calificaciones'], ['/alumno/asistencia', '13-alumno-asistencia'], ['/alumno/justificantes', '14-alumno-justificantes']]],
  ['profesor', ACCOUNTS.teacher1, [['/profesor/inicio', '20-profesor-inicio'], ['/profesor/grupos', '21-profesor-grupos'], ['/profesor/asistencia', '22-profesor-asistencia'], ['/profesor/calificaciones', '23-profesor-calificaciones'], ['/profesor/justificantes', '24-profesor-justificantes']]],
  ['tutor', ACCOUNTS.tutor1, [['/tutor/inicio', '30-tutor-inicio'], ['/tutor/estudiantes', '31-tutor-estudiantes'], ['/tutor/seguimientos', '32-tutor-seguimientos'], ['/tutor/alertas', '33-tutor-alertas'], ['/tutor/justificantes', '34-tutor-justificantes']]],
  ['director', ACCOUNTS.director, [['/director/inicio', '40-director-inicio'], ['/director/periodos', '41-director-periodos'], ['/director/grupos', '42-director-grupos'], ['/director/analytics', '43-director-analytics'], ['/director/alertas', '44-director-alertas']]],
];
for (const [label, number, pages] of roles) {
  const u = await newUser(browser, `m-${label}`);
  await login(u.page, number);
  for (const [path, name] of pages) await visit(u.page, path, name);
  await u.ctx.close();
}

// Móvil.
{
  const u = await newUser(browser, 'm-mobile', { width: 390, height: 844 });
  await login(u.page, ACCOUNTS.ana);
  await visit(u.page, '/alumno/inicio', '50-movil-alumno-inicio');
  await visit(u.page, '/alumno/seguridad', '51-movil-seguridad');
  await u.ctx.close();
}

// Seguridad de la cuenta con la cuenta ficticia `diego` (MFA se activa y se deja desactivada).
{
  const u = await newUser(browser, 'm-security');
  await login(u.page, ACCOUNTS.diego);
  await visit(u.page, '/alumno/seguridad', '60-seguridad');
  const second = await newUser(browser, 'm-second', { width: 390, height: 844 });
  await login(second.page, ACCOUNTS.diego);
  await visit(u.page, '/alumno/seguridad', '61-seguridad-dispositivos');
  await u.page.locator('[data-testid=sessions-list] li[data-current=false] button').first().click();
  await u.page.waitForSelector('[role=dialog]');
  await shot(u.page, '62-cerrar-sesion-remota');
  await u.page.keyboard.press('Escape');
  await u.page.click('[data-testid=mfa-enable]');
  await u.page.fill('#mfa_password', PASSWORD);
  await shot(u.page, '63-mfa-contrasena');
  await u.page.press('#mfa_password', 'Enter');
  await u.page.waitForSelector('edu-qr-code svg');
  const secret = (await u.page.innerText('[data-testid=mfa-secret]')).replace(/\s+/g, '');
  await shot(u.page, '64-mfa-qr');
  await u.page.fill('#mfa_confirm_code', totp(secret));
  await u.page.press('#mfa_confirm_code', 'Enter');
  await u.page.waitForSelector('[data-testid=backup-codes] li');
  const codes = (await u.page.locator('[data-testid=backup-codes] li').allInnerTexts()).map((c) => c.trim());
  await shot(u.page, '65-mfa-codigos-respaldo');
  await u.page.check('[data-testid=codes-saved]');
  await u.page.click('[data-testid=codes-done]');
  await u.page.waitForSelector('[data-testid=backup-remaining]');
  await sleep(500);
  await shot(u.page, '66-mfa-activada');
  await second.ctx.close();
  // Login con segundo factor.
  const login2 = await newUser(browser, 'm-login2');
  await login2.page.goto(`${BASE}/login`);
  await login2.page.fill('#institutional_number', ACCOUNTS.diego);
  await login2.page.fill('#password', PASSWORD);
  await login2.page.press('#password', 'Enter');
  await login2.page.waitForSelector('#mfa_code');
  await shot(login2.page, '03-login-segundo-paso');
  await login2.ctx.close();
  // Se deja la cuenta como estaba: MFA desactivada con un código de respaldo.
  await u.page.getByRole('button', { name: 'Desactivar', exact: true }).click();
  await u.page.fill('#mfa_action_password', PASSWORD);
  await u.page.fill('#mfa_action_code', codes[0]);
  await shot(u.page, '67-mfa-desactivar');
  await u.page.press('#mfa_action_code', 'Enter');
  await u.page.waitForSelector('[data-testid=mfa-enable]', { timeout: 10_000 });
  check('la cuenta de captura quedó sin MFA', /No activada/.test(await u.page.innerText('body')));
  await u.ctx.close();
}

// Recuperación de contraseña (cuenta `fabian`; NO se completa el reset: la contraseña no cambia).
{
  const u = await newUser(browser, 'm-recovery');
  await u.page.goto(`${BASE}/recuperar-contrasena`);
  await u.page.waitForSelector('fieldset label');
  await u.page.fill('#identifier', ACCOUNTS.fabian);
  await shot(u.page, '70-recuperar-identificar');
  const target = `${ACCOUNTS.fabian}@uttcampus.edu.mx`;
  const before = deliveries(target).length;
  await u.page.click('button[type=submit]');
  await u.page.waitForSelector('#recovery_code');
  await shot(u.page, '71-recuperar-codigo');
  const code = await deliveredCode(target, before);
  await u.page.fill('#recovery_code', code ?? '');
  await u.page.press('#recovery_code', 'Enter');
  await u.page.waitForSelector('#recovery_new_password');
  await shot(u.page, '72-recuperar-nueva-contrasena');
  await u.ctx.close();
}

await browser.close();
console.log(`${count} capturas en ${OUT_DIR}`);
finish();
