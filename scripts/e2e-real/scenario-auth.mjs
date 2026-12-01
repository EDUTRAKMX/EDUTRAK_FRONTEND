// Escenario I — autenticación real en navegador (cookies HttpOnly, restauración, logout, pestañas, CSRF, rate limit, cambio obligatorio).
import { BASE, ACCOUNTS, PASSWORD, check, finish, launch, login, loginAs, newUser, pathOf } from './lib.mjs';
import { apiClient } from './api.mjs';
import { logoutViaUi } from './ui.mjs';

const browser = await launch();

// 1–5. Login real, cookie, restauración, rol, pestañas y logout.
{
  const u = await loginAs(browser, 'auth-ana', ACCOUNTS.ana);
  check('I: login real de alumno redirige a /alumno/inicio', pathOf(u.page) === '/alumno/inicio', pathOf(u.page));
  const cookies = await u.ctx.cookies();
  const rt = cookies.find((c) => c.name === '__Secure-edutrak_refresh');
  check('I: cookie de refresh HttpOnly/Secure/SameSite=Strict, Path=/api/auth, host-only', !!rt && rt.httpOnly && rt.secure && rt.sameSite === 'Strict' && rt.path === '/api/auth', JSON.stringify(rt && { httpOnly: rt.httpOnly, secure: rt.secure, sameSite: rt.sameSite, path: rt.path, domain: rt.domain }));
  const dump = await u.page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }) + document.cookie);
  check('I: sin tokens ni contraseñas en localStorage/sessionStorage/document.cookie', !/eyJ|refresh|access|passphrase/i.test(dump), dump.slice(0, 80));
  const idb = await u.page.evaluate(async () => (indexedDB.databases ? (await indexedDB.databases()).length : 0));
  check('I: sin bases IndexedDB', idb === 0, String(idb));

  await u.page.goto(`${BASE}/alumno/calificaciones`);
  await u.page.waitForTimeout(1500);
  check('I: recargar mantiene la sesión (restauración por cookie)', pathOf(u.page) === '/alumno/calificaciones', pathOf(u.page));
  check('I: la restauración usó POST /api/auth/refresh', u.api.some((c) => c.path === '/api/auth/refresh' && c.status === 200));

  await u.page.goto(`${BASE}/director/inicio`);
  await u.page.waitForTimeout(1200);
  check('I: alumno en /director/inicio → acceso denegado', pathOf(u.page).includes('acceso-denegado'), pathOf(u.page));

  const tab2 = await u.ctx.newPage();
  await tab2.goto(`${BASE}/alumno/inicio`);
  await tab2.waitForTimeout(1500);
  check('I: segunda pestaña restaura la sesión sin pedir login', new URL(tab2.url()).pathname === '/alumno/inicio', new URL(tab2.url()).pathname);

  await u.page.goto(`${BASE}/alumno/inicio`);
  await u.page.waitForTimeout(1000);
  await logoutViaUi(u.page);
  await u.page.waitForTimeout(1500);
  check('I: logout lleva al login', pathOf(u.page) === '/login', pathOf(u.page));
  const after = (await u.ctx.cookies()).find((c) => c.name === '__Secure-edutrak_refresh');
  check('I: logout borra la cookie de refresh', !after);
  await tab2.waitForTimeout(800);
  check('I: la otra pestaña también cerró sesión (BroadcastChannel, sin tokens)', new URL(tab2.url()).pathname === '/login', new URL(tab2.url()).pathname);
  await u.page.goto(`${BASE}/alumno/inicio`);
  await u.page.waitForTimeout(1200);
  check('I: tras logout, recargar NO restaura la sesión', pathOf(u.page) === '/login', pathOf(u.page));
  await u.ctx.close();
}

// 6. Credenciales incorrectas y rate limit.
{
  const u = await newUser(browser, 'auth-bad');
  await u.page.goto(`${BASE}/login`);
  await u.page.fill('#institutional_number', ACCOUNTS.elena);
  await u.page.fill('#password', 'contraseña-incorrecta-1');
  await u.page.click('button[type=submit]');
  await u.page.waitForSelector('[role=alert]');
  const msg = (await u.page.textContent('[role=alert]')) ?? '';
  check('I: credenciales incorrectas → mensaje genérico', /incorrectos/.test(msg), msg.trim().slice(0, 80));
  for (let i = 0; i < 5; i++) {
    await u.page.fill('#password', `otra-incorrecta-${i}x`);
    await u.page.click('button[type=submit]');
    await u.page.waitForTimeout(400);
  }
  const msg2 = (await u.page.textContent('[role=alert]')) ?? '';
  check('I: rate limiting de login → mensaje de demasiados intentos', /Demasiados intentos/.test(msg2), msg2.trim().slice(0, 90));
  await u.ctx.close();
}

// 7. CSRF sobre el backend real.
{
  const api = await apiClient(ACCOUNTS.diego);
  const raw = api.ctx;
  const body = { institutional_number: ACCOUNTS.diego, password: PASSWORD };
  const r1 = await raw.post('/api/auth/login', { data: body, failOnStatusCode: false });
  const r2 = await raw.post('/api/auth/login', { data: body, headers: { Origin: 'https://evil.example.com', 'X-EduTrak-Client': 'web' }, failOnStatusCode: false });
  const r3 = await raw.post('/api/auth/refresh', { headers: { Origin: BASE }, failOnStatusCode: false });
  check('I: login sin Origin ni cabecera → 403', r1.status() === 403, String(r1.status()));
  check('I: login con Origin ajeno → 403', r2.status() === 403, String(r2.status()));
  check('I: refresh sin X-EduTrak-Client → 403', r3.status() === 403, String(r3.status()));
  await api.close();
}

// 8. Cambio de contraseña obligatorio (reset por ADMIN) en el navegador.
{
  const admin = await apiClient('10000001', 'admin-local-passphrase-2026');
  const dir = await apiClient(ACCOUNTS.director);
  const list = await dir.get('/api/users?role=STUDENT&q=Fabi');
  const fabian = list.json.data.find((p) => p.institutional_number === ACCOUNTS.fabian);
  const temp = 'temporal-local-2026-xyz';
  const reset = await admin.put(`/api/admin/users/${fabian.id}/password`, { temporary_password: temp });
  check('I: ADMIN restablece la contraseña (204)', reset.status === 204, String(reset.status));
  const u = await newUser(browser, 'auth-must');
  await login(u.page, ACCOUNTS.fabian, temp);
  check('I: contraseña temporal → cambio obligatorio', pathOf(u.page) === '/cambiar-contrasena', pathOf(u.page));
  await u.page.goto(`${BASE}/alumno/inicio`);
  await u.page.waitForTimeout(1200);
  check('I: con cambio pendiente no se entra al resto de la app (tras recargar y refresh)', pathOf(u.page) === '/cambiar-contrasena', pathOf(u.page));
  const inputs = await u.page.$$('input[type=password]');
  if (inputs.length >= 3) {
    await inputs[0].fill(temp);
    await inputs[1].fill(PASSWORD);
    await inputs[2].fill(PASSWORD);
    await u.page.click('button[type=submit]');
    await u.page.waitForTimeout(2000);
    check('I: tras cambiar la contraseña entra a su inicio', pathOf(u.page) === '/alumno/inicio', pathOf(u.page));
  } else check('I: formulario de cambio con 3 campos', false, String(inputs.length));
  await u.ctx.close();
  await admin.close();
  await dir.close();
}

await browser.close();
finish();
