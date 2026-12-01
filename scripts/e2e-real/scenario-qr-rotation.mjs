// Escenario N — rotación del QR del Profesor: sesión cerrada por otra vía, pérdida de conectividad, cambio de ruta.
import { BASE, ACCOUNTS, check, finish, launch, loginAs } from './lib.mjs';
import { apiClient } from './api.mjs';
import { bodyText } from './ui.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dir = await apiClient(ACCOUNTS.director);
const teacher = await apiClient(ACCOUNTS.teacher2);
const stamp = String(Date.now()).slice(-5);
const demo = (await dir.get('/api/academic/terms')).json.data.find((t) => t.name === 'DEMO-2026-1');
const career = (await dir.get('/api/academic/careers')).json.data.find((c) => c.code === 'DEMO-TIC');
const subject = (await dir.get('/api/academic/subjects')).json.data.find((c) => c.code === 'PRO1');
const idOf = async (n) => (await dir.get(`/api/users?q=${n}&status=all`)).json.data[0].id;
const dow = ((new Date().getDay() + 6) % 7) + 1;
const browser = await launch();

async function freshAssignment(suffix) {
  const g = (await dir.post('/api/academic/groups', { academic_term_id: demo.id, career_id: career.id, code: `R${suffix}${stamp.slice(-2)}`, level: 2 })).json;
  await dir.post(`/api/academic/groups/${g.id}/enrollments`, { student_id: await idOf(ACCOUNTS.diego) });
  const a = (await dir.post(`/api/academic/groups/${g.id}/teaching-assignments`, { subject_id: subject.id, teacher_id: await idOf(ACCOUNTS.teacher2) })).json;
  await dir.post(`/api/academic/teaching-assignments/${a.id}/subject-enrollments`);
  await dir.post(`/api/academic/teaching-assignments/${a.id}/schedules`, { day_of_week: dow, start_time: '00:00', end_time: '23:59', classroom: 'Aula N' });
  return a;
}
async function startSessionUi(page) {
  await page.goto(`${BASE}/profesor/asistencia`);
  await page.waitForTimeout(1800);
  await page.getByRole('button', { name: /Iniciar asistencia de Programación/ }).last().click({ timeout: 8000 });
  await page.locator('button[form="start-session-form"]').click({ timeout: 8000 });
  await page.waitForURL(/\/profesor\/asistencia\/.+/, { timeout: 8000 });
  await page.waitForTimeout(1500);
  return new URL(page.url()).pathname.split('/').pop();
}
const rotations = (u) => u.api.filter((c) => c.method === 'POST' && c.path.endsWith('/qr/rotate'));

// N1. Cierre por otra vía (API/otra pestaña): la rotación se detiene y la pantalla lo muestra.
{
  await freshAssignment('A');
  const u = await loginAs(browser, 'N1', ACCOUNTS.teacher2);
  const sessionId = await startSessionUi(u.page);
  check('N1: la sesión se inicia y el QR se rota', rotations(u).some((c) => c.status === 200));
  await teacher.post(`/api/attendance/sessions/${sessionId}/close`); // «otra vía»
  await sleep(36000); // el token vence a los 30 s: el siguiente intento de rotación recibe 409
  const after = rotations(u).length;
  const text = await bodyText(u.page);
  check('N1: el backend confirmó el cierre (409 session_closed) y la pantalla lo informa', rotations(u).some((c) => c.status === 409) && /ya fue cerrada|Cerrada/i.test(text));
  await sleep(6000);
  check('N1: la rotación SE DETUVO (ninguna petición más tras el 409)', rotations(u).length === after, `${after} → ${rotations(u).length}`);
  // cambio de ruta: ningún temporizador sigue vivo
  await u.page.goto(`${BASE}/profesor/inicio`);
  const n = rotations(u).length;
  await sleep(4000);
  check('N1: tras cambiar de ruta no se hacen más peticiones de rotación', rotations(u).length === n);
  await u.ctx.close();
}

// N2. Pérdida de conectividad: no se confunde con cierre; reintento con espera creciente; se recupera.
{
  await freshAssignment('B');
  const u = await loginAs(browser, 'N2', ACCOUNTS.teacher2);
  const sessionId = await startSessionUi(u.page);
  await u.page.route('**/qr/rotate', (r) => r.abort('failed'));
  await teacher.post(`/api/attendance/sessions/${sessionId}/qr/rotate`); // invalida el token de la UI: fuerza una rotación al vencer
  const before = u.api.length;
  await sleep(40000); // vence el token → intentos fallidos con espera creciente (2, 4, 8, 15 s…)
  const failedCalls = u.page.__x ?? 0;
  const text = await bodyText(u.page);
  check('N2: con la red caída se avisa «sin conexión» y NO se declara la sesión cerrada', /sin conexión|Reintentando/i.test(text) && !/ya fue cerrada/i.test(text));
  check('N2: la sesión sigue ABIERTA en el servidor (no se cerró por un fallo de red)', (await teacher.get(`/api/attendance/sessions/${sessionId}`)).json.session.status === 'OPEN');
  await u.page.unroute('**/qr/rotate');
  await sleep(18000);
  const recovered = u.api.slice(before).some((c) => c.path.endsWith('/qr/rotate') && c.status === 200);
  check('N2: al volver la conectividad el QR se vuelve a rotar solo', recovered);
  check('N2: el aviso desaparece tras recuperarse', !/Reintentando/i.test(await bodyText(u.page)));
  await teacher.post(`/api/attendance/sessions/${sessionId}/close`);
  void failedCalls;
  await u.ctx.close();
}

for (const a of [dir, teacher]) await a.close();
await browser.close();
finish();
