// Escenario S — MFA TOTP, administración de sesiones y recuperación de contraseña, en navegador REAL contra la API Go real.
// Requiere el backend con DATA_ENCRYPTION_KEY y RECOVERY_DEV_CONSOLE=true (scripts/integration/env.sh del backend; los códigos de recuperación se
// leen del log de la API, que es el adaptador de desarrollo: ningún correo/SMS real). Cuenta FICTICIA de la semilla; al terminar se restauran la
// contraseña y el estado de MFA. Variables: API_LOG (ruta del log de la API, por defecto ../EDUTRAK BACK/tmp/api.log).
import crypto from 'node:crypto';
import fs from 'node:fs';
import nodePath from 'node:path';
import { createRequire } from 'node:module';
import { BASE, ACCOUNTS, PASSWORD, OUT, check, finish, launch, login, newUser, pathOf, shot } from './lib.mjs';
import { logoutViaUi } from './ui.mjs';
import { apiClient } from './api.mjs';
const require = createRequire(import.meta.url);
const { AxeBuilder } = require('@axe-core/playwright');

const NUMBER = ACCOUNTS.diego;
const EMAIL = `${NUMBER}@uttcampus.edu.mx`;
const TEMP = 'temporal-e2e-passphrase-1';
const API_LOG = process.env.API_LOG ?? nodePath.resolve(import.meta.dirname, '../../../EDUTRAK BACK/tmp/api.log');

/** TOTP RFC 6238 (HMAC-SHA1, 6 dígitos, paso de 30 s) calculado aquí de forma independiente de la implementación Go. */
function totp(secretB32, stepOffset = 0) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const c of secretB32.replace(/=+$/, '').toUpperCase()) bits += alphabet.indexOf(c).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000) + stepOffset));
  const h = crypto.createHmac('sha1', key).update(counter).digest();
  const o = h[19] & 0xf;
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000)).padStart(6, '0');
}

/** Último código de recuperación que el adaptador de desarrollo imprimió para un destino. */
async function deliveredCode(to) {
  for (let i = 0; i < 40; i++) {
    const lines = fs.existsSync(API_LOG) ? fs.readFileSync(API_LOG, 'utf8').split('\n') : [];
    for (const line of lines.reverse()) {
      if (line.includes(`to=${to}`) || line.includes(`"to":"${to}"`)) {
        const m = /code=(\d{8})|"code":"(\d{8})"/.exec(line);
        if (m) return m[1] ?? m[2];
      }
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  return null;
}

async function a11y(page, label) {
  // El puntero del clic anterior puede quedar sobre un botón primario: su estado :hover (opacity-90) mide 4.42:1 (hallazgo previo, ver REGISTRO_DE_DEFECTOS). Se mide el estado en reposo.
  await page.mouse.move(0, 0);
  await page.waitForTimeout(250);
  const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const serious = res.violations.filter((v) => ['serious', 'critical'].includes(v.impact));
  check(`S: axe sin violaciones serias/críticas en ${label}`, serious.length === 0, serious.map((v) => `${v.id}×${v.nodes.length} ${v.nodes[0]?.html.slice(0, 100)}`).join(' | '));
}

const fillLogin = async (page, password = PASSWORD) => {
  await page.goto(`${BASE}/login`);
  await page.waitForSelector('#institutional_number');
  await page.fill('#institutional_number', NUMBER);
  await page.fill('#password', password);
  await page.click('button[type=submit]');
};

const browser = await launch();
let secret = '';
let backup = [];

// 1. Seguridad: pantalla, estado inicial y enrolamiento con QR.
const main = await newUser(browser, 'sec-main');
await login(main.page, NUMBER);
check('S: alumno inicia sesión', pathOf(main.page) === '/alumno/inicio', pathOf(main.page));
await main.page.getByRole('link', { name: 'Seguridad' }).first().click();
await main.page.waitForSelector('[data-testid=sessions-list]');
check('S: «Seguridad» está en el menú y abre /alumno/seguridad', pathOf(main.page) === '/alumno/seguridad', pathOf(main.page));
check('S: MFA aparece como no activada', /No activada/.test(await main.page.innerText('body')));
await shot(main.page, 'sec-01-seguridad');
await a11y(main.page, '/alumno/seguridad');

// Un segundo dispositivo (otro contexto de navegador) con sesión abierta.
const second = await newUser(browser, 'sec-second');
await login(second.page, NUMBER);
await main.page.reload();
await main.page.waitForSelector('[data-testid=sessions-list] li');
check('S: la lista muestra 2 dispositivos y marca el actual', (await main.page.locator('[data-testid=sessions-list] li').count()) >= 2 && (await main.page.locator('[data-testid=sessions-list] li[data-current=true]').count()) === 1);
const sessionsText = await main.page.locator('[data-testid=sessions-list]').innerText();
check('S: la lista no muestra IP completa (solo red /24)', /\/24/.test(sessionsText) && !/\b\d+\.\d+\.\d+\.\d+\b(?!\/)/.test(sessionsText), sessionsText.slice(0, 120));

await main.page.click('[data-testid=mfa-enable]');
await main.page.fill('#mfa_password', 'contraseña-incorrecta-1');
await main.page.press('#mfa_password', 'Enter');
await main.page.waitForSelector('[role=dialog] [role=alert]');
check('S: contraseña incorrecta al activar → error, sin QR', /no es correcta/.test(await main.page.innerText('[role=dialog]')) && (await main.page.locator('edu-qr-code').count()) === 0);
await main.page.fill('#mfa_password', PASSWORD);
await main.page.press('#mfa_password', 'Enter');
await main.page.waitForSelector('edu-qr-code svg');
secret = (await main.page.innerText('[data-testid=mfa-secret]')).replace(/\s+/g, '');
check('S: se muestra el QR y la clave manual Base32', /^[A-Z2-7]{16,}$/.test(secret), secret.length + ' caracteres');
await shot(main.page, 'sec-02-enrolar-qr');
await a11y(main.page, 'diálogo de activación (QR)');
await main.page.fill('#mfa_confirm_code', '000000');
await main.page.press('#mfa_confirm_code', 'Enter');
await main.page.waitForSelector('[role=dialog] [role=alert]');
check('S: código incorrecto al confirmar → error y sigue pendiente', /no es válido/.test(await main.page.innerText('[role=dialog]')));
await main.page.fill('#mfa_confirm_code', totp(secret));
await main.page.press('#mfa_confirm_code', 'Enter');
await main.page.waitForSelector('[data-testid=backup-codes] li');
backup = await main.page.locator('[data-testid=backup-codes] li').allInnerTexts();
check('S: se entregan 10 códigos de respaldo con formato xxxx-xxxx-xxxx-xxxx', backup.length === 10 && backup.every((c) => /^[a-z0-9]{4}(-[a-z0-9]{4}){3}$/.test(c.trim())), backup[0]);
await shot(main.page, 'sec-03-codigos-respaldo');
check('S: «Listo» está bloqueado hasta confirmar que se guardaron los códigos', await main.page.locator('[data-testid=codes-done]').isDisabled());
await main.page.check('[data-testid=codes-saved]');
await main.page.click('[data-testid=codes-done]');
await main.page.waitForSelector('[data-testid=backup-remaining]');
check('S: tras activar, el estado es «Activada» con 10 códigos', /Activada/.test(await main.page.innerText('body')) && /10/.test(await main.page.innerText('[data-testid=backup-remaining]')));
const dump = await main.page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }) + location.href);
check('S: ni el secreto ni los códigos quedan en el almacenamiento ni en la URL', !dump.includes(secret) && !backup.some((c) => dump.includes(c.trim())));
await second.page.reload();
await second.page.waitForTimeout(1500);
check('S: activar el MFA cerró el otro dispositivo (sesión abierta sin segundo factor)', pathOf(second.page) === '/login', pathOf(second.page));
await second.ctx.close();

// 2. Login con segundo factor.
await logoutViaUi(main.page);
await main.page.waitForURL('**/login');
await fillLogin(main.page);
await main.page.waitForSelector('#mfa_code');
check('S: con MFA el login se detiene en el segundo paso (sin entrar a la app)', pathOf(main.page) === '/login' && !!(await main.page.$('#mfa_code')));
check('S: ninguna cookie de refresh antes del segundo factor', !(await main.ctx.cookies()).some((c) => c.name === '__Secure-edutrak_refresh'));
await shot(main.page, 'sec-04-login-segundo-paso');
await a11y(main.page, 'login (segundo paso)');
await main.page.fill('#mfa_code', '111111');
await main.page.press('#mfa_code', 'Enter');
await main.page.waitForSelector('[role=alert]');
check('S: código incorrecto → mensaje y se puede reintentar', /no es válido/.test(await main.page.innerText('[role=alert]')) && !!(await main.page.$('#mfa_code')));
await main.page.fill('#mfa_code', totp(secret, 1)); // el paso actual ya se usó al activar (anti-repetición): se usa el siguiente, dentro de la ventana ±1
await main.page.press('#mfa_code', 'Enter');
await main.page.waitForURL('**/alumno/inicio', { timeout: 10_000 });
check('S: código TOTP válido → entra a su inicio', pathOf(main.page) === '/alumno/inicio');
check('S: el segundo factor deja la cookie de refresh HttpOnly', (await main.ctx.cookies()).some((c) => c.name === '__Secure-edutrak_refresh' && c.httpOnly));

// 3. Código de respaldo (un solo uso).
await logoutViaUi(main.page);
await main.page.waitForURL('**/login');
await fillLogin(main.page);
await main.page.waitForSelector('#mfa_code');
await main.page.getByRole('button', { name: /código de respaldo/ }).click();
await main.page.fill('#mfa_code', backup[0].trim().toUpperCase());
await main.page.press('#mfa_code', 'Enter');
await main.page.waitForURL('**/alumno/inicio', { timeout: 10_000 });
check('S: un código de respaldo permite entrar', pathOf(main.page) === '/alumno/inicio');
await logoutViaUi(main.page);
await main.page.waitForURL('**/login');
await fillLogin(main.page);
await main.page.waitForSelector('#mfa_code');
await main.page.getByRole('button', { name: /código de respaldo/ }).click();
await main.page.fill('#mfa_code', backup[0].trim());
await main.page.press('#mfa_code', 'Enter');
await main.page.waitForSelector('[role=alert]');
check('S: el mismo código de respaldo no sirve dos veces', pathOf(main.page) === '/login' && /no es válido/.test(await main.page.innerText('[role=alert]')));

// 4. Sesiones: cerrar un dispositivo remoto desde la interfaz.
await main.page.getByRole('button', { name: 'Volver' }).click();
await main.page.fill('#institutional_number', NUMBER);
await main.page.fill('#password', PASSWORD);
await main.page.press('#password', 'Enter');
await main.page.waitForSelector('#mfa_code');
await main.page.fill('#mfa_code', totp(secret, 1));
await main.page.press('#mfa_code', 'Enter').catch(() => {});
await main.page.waitForTimeout(1500);
let usedStep1 = pathOf(main.page) === '/alumno/inicio';
if (!usedStep1) { // el paso +1 ya se consumió: se usa un código de respaldo
  await main.page.getByRole('button', { name: /código de respaldo/ }).click().catch(() => {});
  await main.page.fill('#mfa_code', backup[1].trim());
  await main.page.press('#mfa_code', 'Enter');
  await main.page.waitForURL('**/alumno/inicio', { timeout: 10_000 });
}
check('S: sesión principal activa para probar el cierre remoto', pathOf(main.page) === '/alumno/inicio');
const phone = await newUser(browser, 'sec-phone', { width: 390, height: 844 });
await phone.page.goto(`${BASE}/login`);
await phone.page.fill('#institutional_number', NUMBER);
await phone.page.fill('#password', PASSWORD);
await phone.page.press('#password', 'Enter');
await phone.page.waitForSelector('#mfa_code');
await phone.page.getByRole('button', { name: /código de respaldo/ }).click();
await phone.page.fill('#mfa_code', backup[2].trim());
await phone.page.press('#mfa_code', 'Enter');
await phone.page.waitForURL('**/alumno/inicio', { timeout: 10_000 });
await main.page.goto(`${BASE}/alumno/seguridad`);
await main.page.waitForSelector('[data-testid=sessions-list] li');
const before = await main.page.locator('[data-testid=sessions-list] li').count();
await main.page.locator('[data-testid=sessions-list] li[data-current=false] button').first().click();
await main.page.waitForSelector('[role=dialog]');
check('S: cerrar otra sesión pide confirmación', /Cerrar sesión en ese dispositivo/.test(await main.page.innerText('[role=dialog]')));
await shot(main.page, 'sec-05-confirmar-cierre');
await main.page.locator('[role=dialog] button[data-autofocus]').click();
await main.page.waitForTimeout(1500);
const after = await main.page.locator('[data-testid=sessions-list] li').count();
check('S: la lista se actualiza tras cerrar el dispositivo', after === before - 1, `${before} → ${after}`);
await phone.page.reload();
await phone.page.waitForTimeout(1500);
check('S: el dispositivo cerrado remotamente pierde la sesión', pathOf(phone.page) === '/login', pathOf(phone.page));
await phone.ctx.close();

// 5. Desactivar MFA con contraseña + código de respaldo (deja la cuenta como estaba).
await main.page.getByRole('button', { name: 'Desactivar', exact: true }).click();
await main.page.fill('#mfa_action_password', 'contraseña-incorrecta-1');
await main.page.fill('#mfa_action_code', backup[3].trim());
await main.page.press('#mfa_action_code', 'Enter');
await main.page.waitForSelector('[role=dialog] [role=alert]');
check('S: desactivar con contraseña incorrecta falla', /no es correcta/.test(await main.page.innerText('[role=dialog]')));
await main.page.fill('#mfa_action_password', PASSWORD);
await main.page.press('#mfa_action_password', 'Enter');
await main.page.waitForSelector('[data-testid=mfa-enable]', { timeout: 10_000 });
check('S: MFA desactivada vuelve a «No activada»', /No activada/.test(await main.page.innerText('body')));
await main.ctx.close();

// 6. Recuperación de contraseña por correo (adaptador de desarrollo: el código sale del log de la API).
{
  const u = await newUser(browser, 'sec-recovery');
  const recover = async (identifier, newPassword) => {
    await u.page.goto(`${BASE}/recuperar-contrasena`);
    await u.page.waitForSelector('#identifier');
    await u.page.fill('#identifier', identifier);
    await u.page.click('button[type=submit]');
    await u.page.waitForSelector('#recovery_code');
  };
  await u.page.goto(`${BASE}/login`);
  await u.page.getByRole('link', { name: /Olvidaste tu contraseña/ }).click();
  await u.page.waitForSelector('#identifier');
  check('S: el login enlaza a la recuperación', pathOf(u.page) === '/recuperar-contrasena');
  await u.page.waitForSelector('fieldset label');
  await u.page.waitForTimeout(400); // fin de la animación de entrada: axe mide el contraste con el color final
  await shot(u.page, 'sec-06-recuperar');
  await a11y(u.page, '/recuperar-contrasena');
  // Anti-enumeración: cuenta inexistente → misma pantalla y mismo texto.
  await recover('99999999');
  const ghostText = (await u.page.innerText('[data-testid=recovery-step-help]')).trim();
  await recover(NUMBER);
  const realText = (await u.page.innerText('[data-testid=recovery-step-help]')).trim();
  check('S: la respuesta no revela si la cuenta existe (misma pantalla para cuenta real e inexistente)', ghostText === realText && /Si los datos son correctos/.test(await u.page.innerText('body')));
  await u.page.fill('#recovery_code', '00000000');
  await u.page.press('#recovery_code', 'Enter');
  await u.page.waitForSelector('[role=alert]');
  check('S: código de recuperación incorrecto → error genérico', /no es válido o ya expiró/.test(await u.page.innerText('[role=alert]')));
  const code = await deliveredCode(EMAIL);
  check('S: el adaptador de desarrollo entregó el código (log de la API)', !!code);
  await u.page.fill('#recovery_code', code ?? '');
  await u.page.press('#recovery_code', 'Enter');
  await u.page.waitForSelector('#recovery_new_password');
  await u.page.fill('#recovery_new_password', TEMP);
  await u.page.fill('#recovery_confirm_password', TEMP);
  await u.page.press('#recovery_confirm_password', 'Enter');
  await u.page.waitForURL('**/login');
  check('S: reset correcto lleva al login', pathOf(u.page) === '/login');
  await fillLogin(u.page, PASSWORD);
  await u.page.waitForSelector('[role=alert]');
  check('S: la contraseña anterior ya no sirve', /incorrectos/.test(await u.page.innerText('[role=alert]')));
  await fillLogin(u.page, TEMP);
  await u.page.waitForURL('**/alumno/inicio', { timeout: 10_000 });
  check('S: la contraseña nueva funciona', pathOf(u.page) === '/alumno/inicio');
  await u.ctx.close();
}
// Restaura la contraseña de demostración con el cambio de contraseña autenticado (no gasta otra solicitud de recuperación: el backend limita 5/hora por cuenta).
{
  const api = await apiClient(NUMBER, TEMP);
  const r = await api.call('PATCH', '/api/auth/password', { current_password: TEMP, new_password: PASSWORD });
  check('S: contraseña de demostración restaurada por cambio autenticado', r.status === 204, String(r.status));
  await api.close();
  const u = await newUser(browser, 'sec-restore');
  await login(u.page, NUMBER);
  check('S: la cuenta vuelve a iniciar sesión con la contraseña de demostración', pathOf(u.page) === '/alumno/inicio', pathOf(u.page));
  await u.ctx.close();
}

await browser.close();
finish();
