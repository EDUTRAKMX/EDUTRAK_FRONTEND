// Escenario M — cierre de los destinos del Director con datos reales: Asignaciones de tutores, Analytics, Alertas y Auditoría (no disponible).
import { BASE, ACCOUNTS, check, finish, launch, loginAs, pathOf } from './lib.mjs';
import { apiClient } from './api.mjs';
import { bodyText } from './ui.mjs';

const browser = await launch();
const dir = await apiClient(ACCOUNTS.director);
const tu1 = await apiClient(ACCOUNTS.tutor1);
const tu2 = await apiClient(ACCOUNTS.tutor2);
/** Elige en un <select> nativo (edu-select) la opción cuyo texto contiene `text`. */
async function pick(page, ariaLabel, text) {
  const sel = page.locator(`select[aria-label="${ariaLabel}"]`).first();
  const opts = await sel.locator('option').allTextContents();
  const idx = opts.findIndex((o) => o.includes(text));
  if (idx < 0) throw new Error(`opción «${text}» no encontrada en ${ariaLabel}: ${opts.join('|').slice(0, 80)}`);
  await sel.selectOption({ index: idx });
}
const person = async (n) => (await dir.get(`/api/users?q=${n}&status=all`)).json.data.find((p) => p.institutional_number === n);

// ───────────── Asignaciones de tutores ─────────────
const demo = (await dir.get('/api/academic/terms')).json.data.find((t) => t.name === 'DEMO-2026-1');
const career = (await dir.get('/api/academic/careers')).json.data.find((c) => c.code === 'DEMO-TIC');
const code = `P${String(Date.now()).slice(-4)}`;
const group = (await dir.post('/api/academic/groups', { academic_term_id: demo.id, career_id: career.id, code, level: 2 })).json;
const elena = await person(ACCOUNTS.elena);
await dir.post(`/api/academic/groups/${group.id}/enrollments`, { student_id: elena.id });
const t1 = await person(ACCOUNTS.tutor1);
const t2 = await person(ACCOUNTS.tutor2);
const inTutoring = async (api) => ((await api.get(`/api/tutoring/students?group_id=${group.id}`)).json?.data ?? []).length;
check('M: el grupo nuevo nace SIN tutor y ningún tutor lo ve', !group.tutor_id && (await inTutoring(tu1)) === 0 && (await inTutoring(tu2)) === 0);

const u = await loginAs(browser, 'M-director', ACCOUNTS.director);
await u.page.goto(`${BASE}/director/asignaciones-tutores`);
await u.page.waitForTimeout(2000);
const searchBox = u.page.locator('input[type=search]').first();
await searchBox.fill(code);
await u.page.waitForTimeout(600);
let text = await bodyText(u.page);
check('M: la pantalla identifica el grupo SIN tutor', text.includes(code) && /Sin tutor/.test(text));
check('M: el filtro «Sin tutor» muestra el contador real', /Sin tutor · \d+/.test(text));

async function assignViaUi(label, tutor) {
  await u.page.getByRole('button', { name: `${label} ${code}` }).click({ timeout: 8000 });
  await u.page.locator('#assign-tutor').selectOption({ label: new RegExp(tutor.last_name) }).catch(async () => {
    await u.page.locator('#assign-tutor').selectOption({ index: 1 });
  });
  const opts = await u.page.locator('#assign-tutor option').allTextContents();
  const idx = opts.findIndex((o) => o.includes(tutor.last_name) || o.includes(tutor.institutional_number));
  if (idx >= 0) await u.page.locator('#assign-tutor').selectOption({ index: idx });
  await u.page.locator('[role=dialog] button:has-text("Asignar tutor")').last().click({ timeout: 8000 });
  await u.page.waitForTimeout(1500);
}
await assignViaUi('Asignar tutor al grupo', t2).catch((e) => check('M: asignar tutor desde la UI', false, String(e).slice(0, 150)));
let g = (await dir.get(`/api/academic/groups/${group.id}`)).json;
check('M [UI]: el Director asigna el tutor 2 desde «Asignaciones de tutores»', g.tutor_id === t2.id, String(g.tutor_id));
check('M: el cambio se refleja en la lista (nombre del tutor, «Cambiar tutor»)', /Cambiar tutor del grupo|Cambiar tutor/.test(await bodyText(u.page)) || (await u.page.getByRole('button', { name: `Cambiar tutor del grupo ${code}` }).count()) > 0);
check('M: el Tutor 2 ahora tiene acceso académico al grupo (GET /tutoring/students)', (await inTutoring(tu2)) === 1);
check('M: el Tutor 1 sigue SIN acceso a ese grupo', (await inTutoring(tu1)) === 0);

await assignViaUi('Cambiar tutor del grupo', t1).catch((e) => check('M: cambiar tutor desde la UI', false, String(e).slice(0, 150)));
g = (await dir.get(`/api/academic/groups/${group.id}`)).json;
check('M [UI]: el Director cambia el tutor al Tutor 1', g.tutor_id === t1.id, String(g.tutor_id));
check('M: el tutor anterior PIERDE el acceso de inmediato y el nuevo lo gana', (await inTutoring(tu2)) === 0 && (await inTutoring(tu1)) === 1);
const detail = (await dir.get(`/api/academic/groups/${group.id}`)).json;
check('M: el detalle del grupo refleja al nuevo tutor', detail.tutor_id === t1.id);

// Periodos cerrados no admiten cambios (409 term_closed); la UI no ofrece el botón.
// `GET /api/academic/terms` no filtra por `status` (solo `terms/relevant` lo hace): se filtra aquí.
const closed = (await dir.get('/api/academic/terms')).json.data.find((t) => t.status === 'closed');
if (closed) {
  const cg = (await dir.get(`/api/academic/groups?academic_term_id=${closed.id}`)).json.data[0];
  if (cg) {
    const other = cg.tutor_id === t1.id ? t2.id : t1.id; // distinto del actual (poner el mismo valor podría ser un no-op)
    const r = await dir.put(`/api/academic/groups/${cg.id}/tutor`, { tutor_id: other });
    check('M: el backend rechaza cambiar el tutor de un grupo de un periodo cerrado (409 term_closed)', r.status === 409 && r.json.error.code === 'term_closed', `${r.status} ${r.json?.error?.code}`);
  }
}
const other = await tu1.put(`/api/academic/groups/${group.id}/tutor`, { tutor_id: t2.id });
check('M: un Tutor NO puede cambiar asignaciones (403)', other.status === 403, String(other.status));

// ───────────── Analytics ─────────────
await u.page.goto(`${BASE}/director/analytics`);
await u.page.waitForTimeout(2500);
await pick(u.page, 'Periodo', 'DEMO-2026-1');
await u.page.waitForTimeout(2000);
text = await bodyText(u.page);
const overview = (await dir.get(`/api/analytics/overview?academic_term_id=${demo.id}`)).json.data;
check('M: Analytics lista los grupos reales del periodo con sus indicadores', overview.every((o) => text.includes(o.group.code)) && /Comparación por grupo/.test(text), `${overview.length} grupos`);
check('M: Analytics usa UNA consulta de overview por periodo (sin N+1)', u.api.filter((c) => c.path.startsWith('/api/analytics/overview') && c.path.includes(demo.id)).length <= 3, String(u.api.filter((c) => c.path.startsWith('/api/analytics/overview')).length));
check('M: Analytics no muestra promedios ni severidades inventadas', !/Promedio|Severidad|Alta\b|Media\b/.test(text.replace(/Atención|Mediante/g, '')));
const g2A = overview.find((o) => o.group.code === '2A');
await pick(u.page, 'Grupo', '2A');
await u.page.waitForTimeout(2500);
text = await bodyText(u.page);
check('M: el detalle del grupo 2A muestra materias y alumnos reales', /Por materia/.test(text) && /Por alumno/.test(text) && /Ana/.test(text), '');
check('M: se pidió GET /analytics/groups/{id} una vez para el grupo elegido', u.api.some((c) => c.path === `/api/analytics/groups/${g2A.group.id}` && c.status === 200));

// ───────────── Alertas ─────────────
await u.page.goto(`${BASE}/director/alertas`);
await u.page.waitForTimeout(3000);
const apiAlerts = (await dir.get('/api/analytics/alerts?limit=200')).json;
text = await bodyText(u.page);
check('M: Alertas lista alertas persistidas reales (regla, estado, fecha de evaluación)', apiAlerts.total > 0 && /Abierta|En atención/.test(text) && /Ver detalle/.test(text), `${apiAlerts.total} en la API`);
await u.page.getByRole('button', { name: /Ver el detalle de la alerta/ }).first().click({ timeout: 8000 });
await u.page.waitForTimeout(600);
text = await bodyText(u.page);
check('M: el detalle explica el riesgo (regla, por qué, evidencia, estado y fechas)', /por qué se generó/i.test(text) && /evidencia/i.test(text) && /evaluada/i.test(text));
check('M: no hay resolución manual ni edición de umbrales en la interfaz', (await u.page.getByRole('button', { name: /resolver|marcar como resuelta|editar umbral/i }).count()) === 0);
await u.page.keyboard.press('Escape');
await pick(u.page, 'Grupo', '2A');
await u.page.waitForTimeout(1500);
const before = u.api.length;
await u.page.getByRole('button', { name: /Recalcular alertas del grupo/ }).click({ timeout: 8000 }).catch(() => {});
await u.page.waitForTimeout(2500);
check('M [UI]: el Director recalcula las alertas del grupo 2A (POST /analytics/alerts/recalculate 200)', u.api.slice(before).some((c) => c.method === 'POST' && c.path === '/api/analytics/alerts/recalculate' && c.status === 200));
const noGroupBtn = await (async () => { await pick(u.page, 'Grupo', 'Todos los grupos'); await u.page.waitForTimeout(800); return u.page.getByRole('button', { name: /Recalcular alertas del grupo/ }).isDisabled(); })();
check('M: sin grupo elegido el recálculo está deshabilitado', noGroupBtn);

// ───────────── Auditoría: no disponible (sin contrato ni política) ─────────────
await u.page.goto(`${BASE}/director/auditoria`);
await u.page.waitForTimeout(1200);
check('M: Auditoría permanece «Aún no disponible» (sin endpoint de lectura ni política aprobada)', /Aún no disponible/.test(await bodyText(u.page)));
const audit = await dir.get('/api/audit');
check('M: el backend no expone lectura de auditoría (404/405, nada inventado)', [404, 405].includes(audit.status), String(audit.status));
check('M: la sesión del Director siguió activa', !pathOf(u.page).includes('login'));

await u.ctx.close();
for (const a of [dir, tu1, tu2]) await a.close();
await browser.close();
finish();
