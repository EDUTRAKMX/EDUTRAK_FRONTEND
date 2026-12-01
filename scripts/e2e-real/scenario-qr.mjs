// Escenario C — asistencia por QR con la API real. Profesor (UI) inicia la sesión; el Alumno (UI) escanea con una CÁMARA SIMULADA
// (fixture de vídeo, no un teléfono físico); el backend valida. Incluye los casos negativos exigidos (token inválido/anterior/vencido,
// sesión cerrada, alumno ajeno, duplicado, red no autorizada, dentro y después de la tolerancia).
import { chromium, BASE, ACCOUNTS, check, finish, launch, loginAs, newUser, login, pathOf } from './lib.mjs';
import { apiClient } from './api.mjs';
import { qrVideo, cameraArgs } from './qr-video.mjs';
import { bodyText } from './ui.mjs';

const teacher = await apiClient(ACCOUNTS.teacher2);
const director = await apiClient(ACCOUNTS.director);
const diego = await apiClient(ACCOUNTS.diego);
const fabian = await apiClient(ACCOUNTS.fabian);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// La interfaz solo ofrece «Iniciar» para una clase de hoy SIN sesión previa: cada ejecución crea su propio grupo y asignación con una
// franja que cubre todo el día (así la prueba es repetible). Alumnos inscritos: Diego, Ana y Beto; Fabián NO (caso de alumno ajeno).
const stamp = String(Date.now()).slice(-5);
const terms = (await director.get('/api/academic/terms')).json.data;
const demoTerm = terms.find((t) => t.name === 'DEMO-2026-1');
const career = (await director.get('/api/academic/careers')).json.data.find((c) => c.code === 'DEMO-TIC');
const subject = (await director.get('/api/academic/subjects')).json.data.find((c) => c.code === 'PRO1');
const users = async (q) => (await director.get(`/api/users?q=${q}&status=all`)).json.data[0].id;
const group = (await director.post('/api/academic/groups', { academic_term_id: demoTerm.id, career_id: career.id, code: `Q${stamp.slice(-3)}`, level: 2 })).json;
for (const n of [ACCOUNTS.diego, ACCOUNTS.ana, ACCOUNTS.beto]) await director.post(`/api/academic/groups/${group.id}/enrollments`, { student_id: await users(n) });
const pro = (await director.post(`/api/academic/groups/${group.id}/teaching-assignments`, { subject_id: subject.id, teacher_id: await users(ACCOUNTS.teacher2) })).json;
await director.post(`/api/academic/teaching-assignments/${pro.id}/subject-enrollments`);
const dow = ((new Date().getDay() + 6) % 7) + 1;
await director.post(`/api/academic/teaching-assignments/${pro.id}/schedules`, { day_of_week: dow, start_time: '00:00', end_time: '23:59', classroom: 'Aula QR' });
check('C: preparación: grupo, asignación y franja de hoy creados por el Director (API)', !!pro.id, `grupo ${group.code}`);

// 1. Profesor: inicia la sesión desde la interfaz real.
const browser = await launch();
const t = await loginAs(browser, 'qr-teacher', ACCOUNTS.teacher2);
await t.page.goto(`${BASE}/profesor/asistencia`);
// Con varias clases de hoy se elige la del grupo recién creado.
await t.page.waitForTimeout(1500);
let started = false;
try {
  await t.page.getByRole('button', { name: new RegExp(`Iniciar asistencia de Programación`) }).first().click({ timeout: 6000 });
  await t.page.locator('button[form="start-session-form"]').click({ timeout: 6000 });
  await t.page.waitForURL(/\/profesor\/asistencia\/.+/, { timeout: 8000 });
  started = true;
} catch (e) { console.log('start error', String(e).slice(0, 160)); }
check('C: el profesor inicia la sesión de asistencia desde la UI (POST /api/attendance/sessions)', started && t.api.some((c) => c.method === 'POST' && c.path === '/api/attendance/sessions' && c.status === 201), JSON.stringify(t.api.filter((c) => c.path.includes('attendance/sessions')).slice(-3)));
await t.page.waitForTimeout(2000);
check('C: la UI obtiene el token del backend (POST …/qr/rotate 200)', t.api.some((c) => c.path.endsWith('/qr/rotate') && c.status === 200));
const sessionId = new URL(t.page.url()).pathname.split('/').pop();
check('C: el QR se dibuja en la pantalla del profesor', (await t.page.locator('svg[role=img], edu-qr-code svg').count()) > 0);

// 2. Alumno (Diego) escanea con cámara virtual. Se rota el token por API justo antes (la UI del profesor rotaría cada ~30 s).
async function scan(label, number, payload, expectSuccess) {
  const file = qrVideo(payload, `qr-${label}`);
  const b = await chromium.launch({ args: cameraArgs(file) });
  const u = await newUser(b, `qr-${label}`, { width: 390, height: 800, permissions: ['camera'] });
  await login(u.page, number);
  await u.page.goto(`${BASE}/alumno/asistencia`);
  await u.page.waitForTimeout(1200);
  await u.page.getByRole('button', { name: /Registrar asistencia/ }).first().click();
  await u.page.waitForTimeout(3500);
  const text = await bodyText(u.page);
  const call = u.api.find((c) => c.path.includes('/check-in'));
  const cameraTracks = await u.page.evaluate(() => document.querySelector('video')?.srcObject?.getTracks?.().map((t) => t.readyState) ?? null);
  await u.ctx.close();
  await b.close();
  return { text, call, cameraTracks };
}

let tok = (await teacher.post(`/api/attendance/sessions/${sessionId}/qr/rotate`)).json;
const ok = await scan('ok', ACCOUNTS.diego, JSON.stringify({ s: tok.attendance_session_id, t: tok.token }), true);
check('C: el alumno escanea con la cámara y el check-in llega al backend (201)', ok.call?.status === 201, JSON.stringify(ok.call));
check('C: la UI confirma «Asistencia registrada»', /Asistencia registrada|Quedaste como/.test(ok.text), ok.text.slice(0, 0));
const detail = (await teacher.get(`/api/attendance/sessions/${sessionId}`)).json;
const rec = detail.students.find((s) => s.student.institutional_number === ACCOUNTS.diego)?.record;
check('C: el profesor ve el registro del alumno (PRESENT, método QR) persistido', rec?.status === 'PRESENT' && rec?.method === 'QR', JSON.stringify(rec && { status: rec.status, method: rec.method }));

// 3. Negativos contra el backend real (el backend decide).
const post = (api, id, token, extra) => api.post(`/api/attendance/sessions/${id}/check-in`, { token }, extra);
let r = await post(diego, sessionId, 'token-inventado');
check('C: token inválido → 403 invalid_qr_token (o duplicado 409 si ya registró)', [403, 409].includes(r.status), `${r.status} ${r.json?.error?.code}`);
r = await post(diego, sessionId, tok.token);
check('C: registro duplicado → 409 attendance_already_registered', r.status === 409 && r.json?.error?.code === 'attendance_already_registered', `${r.status} ${r.json?.error?.code}`);
const old = tok.token;
tok = (await teacher.post(`/api/attendance/sessions/${sessionId}/qr/rotate`)).json;
r = await post(fabian, sessionId, old);
check('C: token anterior (rotado) → 403 invalid_qr_token', r.status === 403 && r.json?.error?.code === 'invalid_qr_token', `${r.status} ${r.json?.error?.code}`);
r = await post(fabian, sessionId, tok.token);
check('C: alumno que NO está inscrito en la materia → 403 not_enrolled', r.status === 403 && /not_enrolled|subject_enrollment/.test(r.json?.error?.code ?? ''), `${r.status} ${r.json?.error?.code}`);
const elena = await apiClient(ACCOUNTS.beto).catch(() => null);
if (elena) {
  r = await post(elena, sessionId, tok.token, { headers: { 'X-Forwarded-For': '203.0.113.9' } });
  check('C: red NO autorizada (X-Forwarded-For de proxy de confianza fuera del CIDR) → 403 network_not_allowed', r.status === 403 && r.json?.error?.code === 'network_not_allowed', `${r.status} ${r.json?.error?.code}`);
  r = await post(elena, sessionId, tok.token);
  check('C: el mismo alumno desde la red autorizada SÍ registra (PRESENT)', r.status === 201 && r.json?.status === 'PRESENT', `${r.status} ${r.json?.status}`);
} else check('C: cuenta de la alumna Beto disponible', false);

// 4. Vigencia: el token vence a los 30 s.
const stale = tok.token;
await sleep(32000);
r = await post(await apiClient(ACCOUNTS.ana), sessionId, stale);
check('C: token vencido → 403 qr_expired', r.status === 403 && ['qr_expired', 'invalid_qr_token'].includes(r.json?.error?.code), `${r.status} ${r.json?.error?.code}`);

// 5. Cierre real y sesión cerrada.
const close = await teacher.post(`/api/attendance/sessions/${sessionId}/close`);
check('C: el profesor cierra la sesión (faltas automáticas)', close.status === 200 && close.json.absences_created >= 1, `${close.status} ${JSON.stringify(close.json && { absences: close.json.absences_created })}`);
r = await post(await apiClient(ACCOUNTS.ana), sessionId, stale);
check('C: sesión cerrada → 409 session_closed', r.status === 409 && r.json?.error?.code === 'session_closed', `${r.status} ${r.json?.error?.code}`);

// 6. Tolerancia: sesión con 1 minuto de tolerancia → después del minuto, LATE.
const s2 = (await teacher.post('/api/attendance/sessions', { teaching_assignment_id: pro.id, late_after_minutes: 1 })).json;
tok = (await teacher.post(`/api/attendance/sessions/${s2.id}/qr/rotate`)).json;
r = await post(diego, s2.id, tok.token);
check('C: dentro de la tolerancia → PRESENT', r.status === 201 && r.json?.status === 'PRESENT', `${r.status} ${r.json?.status}`);
await sleep(61000);
tok = (await teacher.post(`/api/attendance/sessions/${s2.id}/qr/rotate`)).json;
const ana = await apiClient(ACCOUNTS.ana);
r = await post(ana, s2.id, tok.token);
check('C: después de la tolerancia → LATE', r.status === 201 && r.json?.status === 'LATE', `${r.status} ${r.json?.status}`);
await teacher.post(`/api/attendance/sessions/${s2.id}/close`);

await t.ctx.close();
await browser.close();
finish();
