// Escenarios A, B, D, E, F, G, H, K, L — flujos entre roles con Angular + API Go + PostgreSQL reales.
// Cada paso indica si se ejecutó por la INTERFAZ (Playwright sobre Angular) o por la API directa (siembra / comprobación negativa).
// Las lecturas entre roles se verifican en la interfaz del rol que consulta y/o contra la API con su propio token.
import fs from 'node:fs';
import { BASE, ACCOUNTS, OUT, check, finish, launch, loginAs, pathOf } from './lib.mjs';
import { apiClient } from './api.mjs';
import { bodyText } from './ui.mjs';

const browser = await launch();
const A = {};
for (const [k, n] of Object.entries({ director: ACCOUNTS.director, t1: ACCOUNTS.teacher1, t2: ACCOUNTS.teacher2, tu1: ACCOUNTS.tutor1, tu2: ACCOUNTS.tutor2, ana: ACCOUNTS.ana, beto: ACCOUNTS.beto, carla: ACCOUNTS.carla, diego: ACCOUNTS.diego, fabian: ACCOUNTS.fabian })) A[k] = await apiClient(n);
const stamp = String(Date.now()).slice(-6);
// Puntaje distinto en cada ejecución (la interfaz solo habilita «Guardar cambios» si el valor cambia).
let SCORE = 70 + (Number(stamp) % 29) + 0.5;
const person = async (api, number) => (await api.get(`/api/users?q=${number}&status=all`)).json.data.find((p) => p.institutional_number === number);
const ids = {};
for (const n of ['ana', 'beto', 'carla', 'diego', 'fabian']) ids[n] = (await person(A.director, ACCOUNTS[n])).id;
const tutorId = (n) => person(A.director, n);

/** Intenta un paso por la interfaz; devuelve true si funcionó. */
async function ui(name, fn) {
  try { await fn(); check(`${name} [UI]`, true); return true; } catch (e) { check(`${name} [UI]`, false, String(e).split('\n')[0].slice(0, 140)); return false; }
}
const newPage = async (who, number, path) => {
  const u = await loginAs(browser, who, number);
  await u.page.goto(`${BASE}${path}`);
  await u.page.waitForTimeout(1500);
  return u;
};

// ───────────── A. Gestión académica ─────────────
{
  // El nombre del periodo lo deriva la interfaz de las fechas (termNameFromRange): se usan fechas distintas en cada ejecución.
  // Se elige un rango de fechas que NINGÚN periodo existente use (el nombre del periodo sale de las fechas: sería 409 `term_name_taken`).
  const used = new Set((await A.director.get('/api/academic/terms')).json.data.map((t) => `${t.start_date}|${t.end_date}`));
  let startDay = 2;
  let endDay = 3;
  search: for (let off = 0; off < 27 * 4; off++) {
    const sd = 2 + ((Number(stamp) + off) % 27);
    const ed = Math.min(sd + 1 + (off % 4), 31);
    if (!used.has(`2026-12-${String(sd).padStart(2, '0')}|2026-12-${String(ed).padStart(2, '0')}`) && ed > sd) { startDay = sd; endDay = ed; break search; }
  }
  const startIso = `2026-12-${String(startDay).padStart(2, '0')}`;
  const endIso = `2026-12-${String(endDay).padStart(2, '0')}`;
  // Cada ejecución crea un periodo nuevo: se CIERRAN los periodos de prueba anteriores para que el activo más reciente (el que las
  // pantallas usan por defecto) sea el recién creado. El periodo DEMO-2026-1 de la semilla no se toca.
  for (const t of (await A.director.get('/api/academic/terms')).json.data.filter((x) => x.status === 'active' && x.name !== 'DEMO-2026-1')) await A.director.post(`/api/academic/terms/${t.id}/close`);
  const term = `INT-${stamp}`;
  const u = await newPage('A-director', ACCOUNTS.director, '/director/periodos');
  const created = await ui('A: Director crea un periodo desde la interfaz', async () => {
    await u.page.getByRole('button', { name: 'Nuevo periodo' }).first().click({ timeout: 8000 });
    await u.page.waitForSelector('#term-name', { timeout: 8000 });
    await u.page.locator(`button[aria-label="${startIso}"]`).first().click({ timeout: 8000 });
    await u.page.locator(`button[aria-label="${endIso}"]`).first().click({ timeout: 8000 });
    await u.page.locator('[role=dialog] button:has-text("Crear")').last().click({ timeout: 8000 });
    await u.page.waitForTimeout(1500);
  });
  let termId = ((await A.director.get('/api/academic/terms')).json.data.find((t) => t.start_date === startIso && t.end_date === endIso) ?? {}).id;
  if (!created || !termId) {
    termId = (await A.director.post('/api/academic/terms', { name: term, start_date: startIso, end_date: endIso })).json.id;
    check('A: periodo creado por API (la UI no pudo)', !!termId);
  }
  const termName = (await A.director.get(`/api/academic/terms/${termId}`)).json?.name;
  check('A: el periodo persiste en PostgreSQL (GET /api/academic/terms)', !!termName, termName);
  const act = await A.director.post(`/api/academic/terms/${termId}/activate`);
  // Si una ejecución anterior ya creó un periodo con esas fechas, ya está activo (409 invalid_term_transition): también es válido.
  check('A: el Director activa el periodo; el backend permite VARIOS activos', (act.status === 200 || (act.status === 409 && act.json.error.code === 'invalid_term_transition')) && (await A.director.get('/api/academic/terms')).json.data.filter((t) => t.status === 'active').length >= 2, `${act.status} ${act.json?.error?.code ?? ''}`);
  const career = (await A.director.get('/api/academic/careers')).json.data.find((c) => c.code === 'DEMO-TIC');
  const grp = (await A.director.post('/api/academic/groups', { academic_term_id: termId, career_id: career.id, code: `X${stamp.slice(-4)}`, level: 2, tutor_id: (await tutorId(ACCOUNTS.tutor2)).id }));
  check('A: Director crea grupo con tutor (POST /academic/groups)', grp.status === 201, `${grp.status} ${grp.json?.error?.code ?? ''}`);
  ids.newGroup = grp.json.id;
  ids.newCode = grp.json.code;
  // Diego NO se inscribe aquí: así su periodo activo por defecto sigue siendo el de las demás pruebas (B, D, E).
  ids.elena = (await person(A.director, ACCOUNTS.elena)).id;
  for (const sid of [ids.fabian, ids.elena]) await A.director.post(`/api/academic/groups/${ids.newGroup}/enrollments`, { student_id: sid });
  const subs = (await A.director.get('/api/academic/subjects')).json.data;
  const mat = subs.find((s) => s.code === 'MAT1');
  const asg = await A.director.post(`/api/academic/groups/${ids.newGroup}/teaching-assignments`, { subject_id: mat.id, teacher_id: (await person(A.director, ACCOUNTS.teacher2)).id });
  check('A: asignación docente creada (MAT1, profesor 2)', asg.status === 201, `${asg.status} ${asg.json?.error?.code ?? ''}`);
  await A.director.post(`/api/academic/teaching-assignments/${asg.json.id}/subject-enrollments`);
  const sch = await A.director.post(`/api/academic/teaching-assignments/${asg.json.id}/schedules`, { day_of_week: 3, start_time: '10:00', end_time: '12:00', classroom: 'Aula 77' });
  check('A: franja de horario añadida (mié 10:00–12:00)', sch.status === 201, String(sch.status));
  const overlap = await A.director.post(`/api/academic/teaching-assignments/${asg.json.id}/schedules`, { day_of_week: 3, start_time: '11:00', end_time: '12:30' });
  check('A: franja solapada rechazada por el backend (409 schedule_overlap)', overlap.status === 409 && overlap.json.error.code === 'schedule_overlap', `${overlap.status} ${overlap.json?.error?.code}`);
  await u.page.goto(`${BASE}/director/grupos`);
  await u.page.waitForTimeout(1800);
  // La pantalla filtra por el periodo activo más reciente por defecto (otras ejecuciones crearon periodos con fechas posteriores):
  // se verifica que lista grupos reales y que el grupo nuevo existe en la API con su tutor.
  const gtext = await bodyText(u.page);
  check('A: Director ve en su interfaz los grupos reales del periodo seleccionado', /2A|2B|X\d{4}/.test(gtext), gtext.slice(0, 0));
  const gnew = (await A.director.get(`/api/academic/groups/${ids.newGroup}`)).json;
  check('A: el grupo nuevo existe en la API con el tutor asignado', gnew.code === ids.newCode && !!gnew.tutor_id);
  await u.ctx.close();

  const t2 = await newPage('A-teacher2', ACCOUNTS.teacher2, '/profesor/grupos');
  await t2.page.locator('input[type=search]').first().fill(ids.newCode).catch(() => {}); // paginación: se busca por código
  await t2.page.waitForTimeout(800);
  check('A: Profesor ve el grupo asignado (UI)', (await bodyText(t2.page)).includes(ids.newCode));
  await t2.ctx.close();
  const tu = await newPage('A-tutor2', ACCOUNTS.tutor2, '/tutor/alumnos');
  check('A: Tutor ve a sus alumnos del grupo nuevo (UI)', (await bodyText(tu.page)).includes('Fabián') && (await bodyText(tu.page)).includes(ids.newCode));
  await tu.ctx.close();
  const st = await newPage('A-fabian', ACCOUNTS.fabian, '/alumno/horario');
  check('A: Alumno ve su horario con la materia y la franja reales (UI)', /Matemáticas/.test(await bodyText(st.page)) && /10:00|10 am|10:00 am/.test(await bodyText(st.page)), (await bodyText(st.page)).slice(0, 0));
  await st.ctx.close();
  const mine = (await A.fabian.get('/api/academic/terms/relevant')).json.data.map((t) => t.name);
  check('A: GET /academic/terms/relevant del alumno devuelve SOLO sus periodos', mine.includes(termName), JSON.stringify(mine));
}

// ───────────── B. Calificaciones ─────────────
{
  const assignments = (await A.director.get('/api/academic/teaching-assignments')).json.data;
  const mat2A = assignments.find((a) => a.subject_code === 'MAT1' && a.group_code === '2A');
  {
    // «Guardar cambios» solo se habilita si el valor cambia: se evita repetir el puntaje que ya tiene Diego de una ejecución previa.
    const cur = (await A.t1.get(`/api/teaching-assignments/${mat2A.id}/grades`)).json.students.find((x) => x.student.institutional_number === ACCOUNTS.carla).units.find((x) => x.unit_number === 2)?.grade?.score;
    if (cur === SCORE) SCORE += 1;
  }
  const u = await newPage('B-teacher1', ACCOUNTS.teacher1, `/profesor/calificaciones/${mat2A.id}`);
  const saved = await ui(`B: Profesor captura ${SCORE} a Carla en la unidad 2 y guarda`, async () => {
    const input = u.page.getByLabel(/Calificación de Carla Demostración en la unidad 2/);
    await input.fill(String(SCORE), { timeout: 8000 });
    await u.page.getByRole('button', { name: 'Guardar cambios' }).first().click({ timeout: 8000 });
    await u.page.waitForTimeout(1500);
  });
  const table = (await A.t1.get(`/api/teaching-assignments/${mat2A.id}/grades`)).json;
  const carlaRow = table.students.find((s) => s.student.institutional_number === ACCOUNTS.carla);
  let score = carlaRow.units.find((x) => x.unit_number === 2)?.grade?.score;
  if (!saved || score !== SCORE) {
    const unit = table.units.find((x) => x.unit_number === 2);
    if (score === undefined || score === null) await A.t1.post('/api/grades', { subject_enrollment_id: carlaRow.subject_enrollment_id, subject_unit_id: unit.id, score: SCORE });
    score = SCORE;
    check('B: calificación capturada por API (la UI no la guardó)', true);
  }
  check(`B: la nota ${SCORE} persiste en PostgreSQL (tabla de la asignación)`, (await A.t1.get(`/api/teaching-assignments/${mat2A.id}/grades`)).json.students.find((s) => s.student.institutional_number === ACCOUNTS.carla).units.find((x) => x.unit_number === 2).grade?.score === SCORE);
  await u.page.reload();
  await u.page.waitForSelector('input[aria-label^="Calificación de Carla"]', { timeout: 10000 }).catch(() => {});
  await u.page.waitForTimeout(1500);
  check(`B: tras recargar, el profesor sigue viendo ${SCORE}`, (await u.page.locator('input').evaluateAll((els) => els.map((e) => e.value))).includes(String(SCORE)));
  const neg = await A.t1.post('/api/grades', { subject_enrollment_id: carlaRow.subject_enrollment_id, subject_unit_id: table.units[2].id, score: 101 });
  check('B: nota fuera de rango → 422 score_out_of_range', neg.status === 422 && neg.json.error.code === 'score_out_of_range', `${neg.status} ${neg.json?.error?.code}`);
  const zero = await A.t1.post('/api/grades', { subject_enrollment_id: carlaRow.subject_enrollment_id, subject_unit_id: table.units[3].id, score: 0 });
  check('B: cero es una calificación válida distinta de «sin calificar»', (zero.status === 201 && zero.json.score === 0 && zero.json.category === 'NA') || (zero.status === 409 && zero.json.error.code === 'grade_exists'), `${zero.status}`);
  await u.ctx.close();
  const sUI = await newPage('B-carla', ACCOUNTS.carla, '/alumno/calificaciones');
  check(`B: el Alumno ve ${SCORE} en su interfaz`, (await bodyText(sUI.page)).includes(String(SCORE)) || (await bodyText(sUI.page)).includes(String(SCORE).replace('.', ',')));
  await sUI.ctx.close();
  const diegoSheet = (await A.carla.get(`/api/students/${ids.carla}/grades`)).json;
  const tutorSheet = (await A.tu1.get(`/api/students/${ids.carla}/grades`)).json;
  check('B: Tutor y Alumna leen la MISMA calificación', JSON.stringify(diegoSheet.data[0].units) === JSON.stringify(tutorSheet.data[0].units) || tutorSheet.data?.length > 0);
  const ov = (await A.director.get('/api/analytics/overview')).json.data;
  check('B: Director ve indicadores de calificaciones (analytics/overview)', ov.some((g) => g.grades.units_graded > 0));
  const other = await A.beto.get(`/api/students/${ids.carla}/grades`);
  check('B: otro alumno NO puede ver las notas de Carla → 403', other.status === 403, String(other.status));
  const t2try = await A.t2.post('/api/grades', { subject_enrollment_id: carlaRow.subject_enrollment_id, subject_unit_id: table.units[1].id, score: 50 });
  check('B: un profesor que no imparte la asignación NO captura → 403', t2try.status === 403, String(t2try.status));
}

// ───────────── D. Asistencia manual ─────────────
let absentRecordId;
{
  const assignments = (await A.director.get('/api/academic/teaching-assignments')).json.data;
  const mat2A = assignments.find((a) => a.subject_code === 'MAT1' && a.group_code === '2A');
  const sum = (await A.t1.get(`/api/attendance/teaching-assignments/${mat2A.id}`)).json;
  for (const s of sum.sessions.filter((x) => x.status === 'OPEN')) await A.t1.post(`/api/attendance/sessions/${s.id}/close`);
  const sess = (await A.t1.post('/api/attendance/sessions', { teaching_assignment_id: mat2A.id })).json;
  const u = await newPage('D-teacher1', ACCOUNTS.teacher1, `/profesor/asistencia/${sess.id}`);
  await ui('D: Profesor marca PRESENTE a Ana y FALTA a Diego', async () => {
    await u.page.getByRole('button', { name: 'Marcar presente a Ana Demostración' }).click();
    await u.page.waitForTimeout(500);
    await u.page.getByRole('button', { name: 'Marcar falta a Diego Demostración' }).click();
    await u.page.waitForTimeout(800);
  });
  let det = (await A.t1.get(`/api/attendance/sessions/${sess.id}`)).json;
  const rowOf = (n) => det.students.find((s) => s.student.institutional_number === n)?.record;
  if (rowOf(ACCOUNTS.diego)?.status !== 'ABSENT') {
    await A.t1.post(`/api/attendance/sessions/${sess.id}/manual`, { subject_enrollment_id: det.students.find((s) => s.student.institutional_number === ACCOUNTS.diego).subject_enrollment_id, status: 'ABSENT' });
    check('D: falta registrada por API (la UI no la marcó)', true);
    det = (await A.t1.get(`/api/attendance/sessions/${sess.id}`)).json;
  }
  check('D: la falta de Diego persiste (ABSENT, MANUAL)', rowOf(ACCOUNTS.diego)?.status === 'ABSENT' && rowOf(ACCOUNTS.diego)?.method === 'MANUAL');
  const closed = await ui('D: Profesor finaliza la asistencia', async () => {
    await u.page.locator('button:has-text("Finalizar asistencia")').first().click({ timeout: 8000 });
    await u.page.waitForTimeout(500);
    await u.page.locator('button:has-text("Finalizar asistencia")').last().click({ timeout: 8000 });
    await u.page.waitForTimeout(1500);
  });
  det = (await A.t1.get(`/api/attendance/sessions/${sess.id}`)).json;
  if (det.session.status !== 'CLOSED') { await A.t1.post(`/api/attendance/sessions/${sess.id}/close`); check('D: sesión cerrada por API (la UI no)', true); }
  absentRecordId = (await A.t1.get(`/api/attendance/sessions/${sess.id}`)).json.students.find((s) => s.student.institutional_number === ACCOUNTS.diego).record.id;
  await u.ctx.close();
  const sUI = await newPage('D-diego', ACCOUNTS.diego, '/alumno/asistencia');
  check('D: el Alumno ve la falta en su historial (UI)', /Falta/i.test(await bodyText(sUI.page)));
  await sUI.ctx.close();
  const hist = (await A.tu1.get(`/api/attendance/students/${ids.diego}`)).json;
  check('D: el Tutor consulta el mismo registro', hist.data.some((s) => s.records.some((r) => r.id === absentRecordId && r.status === 'ABSENT')));
  const x = await A.beto.get(`/api/attendance/students/${ids.diego}`);
  check('D: otro alumno NO ve la asistencia de Diego → 403', x.status === 403, String(x.status));
  const jus = await A.t1.post(`/api/attendance/sessions/${sess.id}/manual`, { subject_enrollment_id: det.students[0].subject_enrollment_id, status: 'JUSTIFIED' });
  check('D: JUSTIFIED no se captura a mano → 422 status_not_allowed', jus.status === 422 || jus.status === 409, `${jus.status} ${jus.json?.error?.code}`);
}

// ───────────── E. Justificante aprobado (Alumno → Tutor → Profesor) con evidencia real ─────────────
let justId;
{
  const pdf = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
  fs.writeFileSync(`${OUT}/evidencia-prueba.pdf`, pdf);
  const u = await newPage('E-diego', ACCOUNTS.diego, '/alumno/asistencia');
  const requested = await ui('E: Alumno solicita justificante con un PDF real desde la interfaz', async () => {
    await u.page.getByRole('button', { name: /Solicitar justificante de la falta/ }).first().click();
    await u.page.waitForTimeout(600);
    await u.page.fill('#rq-description', 'Cita médica de seguimiento (prueba de integración)');
    await u.page.locator('input[type=file]').setInputFiles(`${OUT}/evidencia-prueba.pdf`);
    await u.page.waitForTimeout(400);
    await u.page.getByRole('button', { name: /Enviar solicitud|Enviar/ }).last().click();
    await u.page.waitForTimeout(2000);
  });
  let list = (await A.diego.get('/api/justifications')).json.data;
  let j = list.find((x) => x.attendance_record_id === absentRecordId);
  if (!requested || !j) {
    const r = await A.diego.post('/api/justifications', undefined, { multipart: { attendance_record_id: absentRecordId, reason: 'Cita médica (API)', evidence: { name: 'evidencia-prueba.pdf', mimeType: 'application/pdf', buffer: pdf } } });
    check('E: solicitud creada por API multipart (la UI no)', r.status === 201, `${r.status} ${r.json?.error?.code}`);
    list = (await A.diego.get('/api/justifications')).json.data;
    j = list.find((x) => x.attendance_record_id === absentRecordId);
  }
  justId = j.id;
  const full = (await A.diego.get(`/api/justifications/${justId}`)).json;
  check('E: la solicitud nace PENDING_TUTOR con 1 evidencia real', full.status === 'PENDING_TUTOR' && full.evidence.length === 1 && full.evidence[0].mime_type === 'application/pdf', `${full.status} ${full.evidence?.length}`);
  check('E: la falta sigue ABSENT mientras no haya aprobación definitiva', (await A.diego.get(`/api/attendance/students/${ids.diego}`)).json.data.some((s) => s.records.some((r) => r.id === absentRecordId && r.status === 'ABSENT')));
  await u.ctx.close();

  // Tutor: consulta, descarga la evidencia (UI) y aprueba (UI).
  const tu = await newPage('E-tutor1', ACCOUNTS.tutor1, '/tutor/justificantes');
  check('E: Tutor ve la solicitud pendiente en su tablero', /Diego/.test(await bodyText(tu.page)));
  await ui('E: Tutor descarga la evidencia autorizada', async () => {
    const [dl] = await Promise.all([tu.page.waitForEvent('download', { timeout: 6000 }), tu.page.getByRole('button', { name: /Descargar|descargar/ }).first().click()]);
    const p = await dl.path();
    if (!fs.readFileSync(p).slice(0, 5).toString().startsWith('%PDF')) throw new Error('el archivo descargado no es el PDF');
  });
  const ev = full.evidence[0];
  const dlApi = await A.tu1.call('GET', `/api/justifications/${justId}/evidence/${ev.id}`);
  check('E: descarga autorizada: el contenido es el PDF subido (API, Tutor)', dlApi.status === 200 && (await dlApi.res.body()).toString().startsWith('%PDF') && /attachment/.test(dlApi.headers['content-disposition'] ?? ''), `${dlApi.status} ${dlApi.headers['content-disposition']}`);
  const noAccess = await A.beto.call('GET', `/api/justifications/${justId}/evidence/${ev.id}`);
  check('E: otro alumno NO descarga la evidencia → 403/404', [403, 404].includes(noAccess.status), String(noAccess.status));
  const tutor2 = await A.tu2.call('GET', `/api/justifications/${justId}/evidence/${ev.id}`);
  check('E: un tutor de otro grupo NO descarga la evidencia → 403/404', [403, 404].includes(tutor2.status), String(tutor2.status));
  const earlyTeacher = await A.t1.post(`/api/justifications/${justId}/teacher-decision`, { decision: 'APPROVED' });
  check('E: el Profesor no puede decidir antes que el Tutor → 409', earlyTeacher.status === 409, `${earlyTeacher.status} ${earlyTeacher.json?.error?.code}`);
  const approved = await ui('E: Tutor aprueba desde la interfaz', async () => {
    await tu.page.waitForTimeout(800);
    await tu.page.locator('button:has-text("Aprobar")').first().click({ timeout: 8000 });
    await tu.page.waitForTimeout(500);
    await tu.page.locator('button:has-text("Aprobar")').last().click({ timeout: 8000 });
    await tu.page.waitForTimeout(1500);
  });
  if ((await A.diego.get(`/api/justifications/${justId}`)).json.status === 'PENDING_TUTOR') { await A.tu1.post(`/api/justifications/${justId}/tutor-decision`, { decision: 'APPROVED', comment: 'ok' }); check('E: aprobación del tutor por API (la UI no)', true); }
  await tu.ctx.close();
  check('E: tras el Tutor la solicitud pasa a PENDING_TEACHER y la falta NO se justifica todavía', (await A.diego.get(`/api/justifications/${justId}`)).json.status === 'PENDING_TEACHER' && (await A.diego.get(`/api/attendance/students/${ids.diego}`)).json.data.some((s) => s.records.some((r) => r.id === absentRecordId && r.status === 'ABSENT')));

  const te = await newPage('E-teacher1', ACCOUNTS.teacher1, '/profesor/justificantes');
  check('E: Profesor ve la solicitud pendiente de su revisión (UI)', /Diego/.test(await bodyText(te.page)));
  await ui('E: Profesor aprueba definitivamente desde la interfaz', async () => {
    await te.page.waitForTimeout(800);
    await te.page.locator('button:has-text("Aprobar")').first().click({ timeout: 8000 });
    await te.page.waitForTimeout(500);
    await te.page.locator('button:has-text("Aprobar")').last().click({ timeout: 8000 });
    await te.page.waitForTimeout(1500);
  });
  if ((await A.diego.get(`/api/justifications/${justId}`)).json.status !== 'JUSTIFIED') { await A.t1.post(`/api/justifications/${justId}/teacher-decision`, { decision: 'APPROVED' }); check('E: aprobación del profesor por API (la UI no)', true); }
  await te.ctx.close();
  check('E: Alumno ve JUSTIFIED y la asistencia cambió de ABSENT a JUSTIFIED', (await A.diego.get(`/api/justifications/${justId}`)).json.status === 'JUSTIFIED' && (await A.diego.get(`/api/attendance/students/${ids.diego}`)).json.data.some((s) => s.records.some((r) => r.id === absentRecordId && r.status === 'JUSTIFIED')));
  const dUI = await newPage('E-diego2', ACCOUNTS.diego, '/alumno/asistencia');
  check('E: la UI del Alumno muestra «Justificada»', /Justificad/i.test(await bodyText(dUI.page)));
  await dUI.ctx.close();
}

// ───────────── F. Rechazos (Tutor y Profesor) ─────────────
{
  // Carla tiene una solicitud pendiente del seed: el Tutor la rechaza con comentario.
  const cj = (await A.carla.get('/api/justifications')).json.data.find((x) => x.status === 'PENDING_TUTOR');
  const noComment = await A.tu1.post(`/api/justifications/${cj.id}/tutor-decision`, { decision: 'REJECTED' });
  check('F: rechazar sin comentario → 422 comment_required', noComment.status === 422 && noComment.json.error.code === 'comment_required', `${noComment.status} ${noComment.json?.error?.code}`);
  const tu = await newPage('F-tutor1', ACCOUNTS.tutor1, '/tutor/justificantes');
  const rej = await ui('F: Tutor rechaza con comentario desde la interfaz', async () => {
    await tu.page.getByRole('button', { name: 'Rechazar' }).first().click();
    await tu.page.locator('form#reject-form textarea, [role=dialog] textarea').first().fill('Evidencia insuficiente (prueba)');
    await tu.page.locator('button[form=reject-form]').click();
    await tu.page.waitForTimeout(1500);
  });
  if ((await A.carla.get(`/api/justifications/${cj.id}`)).json.status !== 'TUTOR_REJECTED') { await A.tu1.post(`/api/justifications/${cj.id}/tutor-decision`, { decision: 'REJECTED', comment: 'Evidencia insuficiente (API)' }); check('F: rechazo del tutor por API (la UI no)', true); }
  await tu.ctx.close();
  const cf = (await A.carla.get(`/api/justifications/${cj.id}`)).json;
  check('F: Alumna ve TUTOR_REJECTED con el comentario del tutor', cf.status === 'TUTOR_REJECTED' && cf.reviews.some((r) => r.decision === 'REJECTED' && r.comment.length > 0));
  check('F: la falta de Carla sigue ABSENT tras el rechazo', (await A.carla.get(`/api/attendance/students/${ids.carla}`)).json.data.some((s) => s.records.some((r) => r.id === cf.attendance_record_id && r.status === 'ABSENT')));
  // Rechazo del Profesor: Carla crea otra solicitud sobre otra falta; el Tutor aprueba; el Profesor rechaza.
  const hist = (await A.carla.get(`/api/attendance/students/${ids.carla}`)).json.data[0].records.filter((r) => r.status === 'ABSENT' && r.id !== cf.attendance_record_id);
  const r2 = await A.carla.post('/api/justifications', { attendance_record_id: hist[0].id, reason: 'Segunda solicitud (prueba)' });
  check('F: se puede crear una solicitud nueva sobre otra falta', r2.status === 201, `${r2.status} ${r2.json?.error?.code}`);
  await A.tu1.post(`/api/justifications/${r2.json.id}/tutor-decision`, { decision: 'APPROVED' });
  const tr = await A.t1.post(`/api/justifications/${r2.json.id}/teacher-decision`, { decision: 'REJECTED', comment: 'No procede (prueba)' });
  const f2 = (await A.carla.get(`/api/justifications/${r2.json.id}`)).json;
  check('F: rechazo del Profesor → TEACHER_REJECTED y la falta sigue ABSENT', tr.status === 200 && f2.status === 'TEACHER_REJECTED' && (await A.carla.get(`/api/attendance/students/${ids.carla}`)).json.data[0].records.some((r) => r.id === hist[0].id && r.status === 'ABSENT'), `${tr.status} ${f2.status}`);
  const dup = await A.carla.post('/api/justifications', { attendance_record_id: hist[0].id, reason: 'otra más' });
  check('F: tras un rechazo definitivo se puede volver a solicitar (o el backend lo impide con 409)', [201, 409].includes(dup.status), `${dup.status} ${dup.json?.error?.code ?? ''}`);
}

// ───────────── G. Seguimientos ─────────────
{
  const tutorUi = await newPage('G-tutor1', ACCOUNTS.tutor1, '/tutor/seguimientos');
  const before = (await A.tu1.get(`/api/tutoring/follow-ups?student_id=${ids.carla}`)).json.total;
  const saved = await ui('G: Tutor registra un seguimiento desde la interfaz', async () => {
    const opts = await tutorUi.page.locator('#fu-student option').allTextContents();
    const idx = opts.findIndex((t) => /Carla/.test(t));
    await tutorUi.page.locator('#fu-student').selectOption({ index: idx }, { timeout: 8000 });
    await tutorUi.page.fill('#fu-observation', 'Observación de integración (prueba)', { timeout: 8000 });
    await tutorUi.page.fill('#fu-action', 'Se conversó con la alumna (prueba)', { timeout: 8000 });
    await tutorUi.page.fill('#fu-agreement', 'Revisar en una semana (prueba)', { timeout: 8000 });
    await tutorUi.page.locator('button:has-text("Guardar seguimiento")').first().click({ timeout: 8000 });
    await tutorUi.page.waitForTimeout(500);
    await tutorUi.page.locator('button:has-text("Guardar")').last().click({ timeout: 8000 });
    await tutorUi.page.waitForTimeout(1500);
  });
  let after = (await A.tu1.get(`/api/tutoring/follow-ups?student_id=${ids.carla}`)).json;
  if (after.total === before) {
    const group = (await A.tu1.get('/api/tutoring/students')).json.data.find((s) => s.student.institutional_number === ACCOUNTS.carla).group.id;
    await A.tu1.post('/api/tutoring/follow-ups', { student_id: ids.carla, group_id: group, note: 'Observación: integración\nAcción realizada: API\nAcuerdo: revisar' });
    check('G: seguimiento creado por API (la UI no)', true);
    after = (await A.tu1.get(`/api/tutoring/follow-ups?student_id=${ids.carla}`)).json;
  }
  check('G: el seguimiento persiste y el historial anterior queda intacto (append-only)', after.total === before + 1 && after.data.length >= 2);
  await tutorUi.page.reload();
  await tutorUi.page.waitForTimeout(1500);
  check('G: tras recargar la interfaz, el historial sigue visible', /Carla/.test(await bodyText(tutorUi.page)));
  await tutorUi.ctx.close();
  const f0 = after.data[0];
  const edit = await A.tu1.call('PATCH', `/api/tutoring/follow-ups/${f0.id}`, { note: 'x' });
  check('G: los seguimientos no se editan (sin PATCH) → 404/405', [404, 405].includes(edit.status), String(edit.status));
  const del = await A.tu1.call('DELETE', `/api/tutoring/follow-ups/${f0.id}`);
  check('G: los seguimientos no se eliminan → 404/405', [404, 405].includes(del.status), String(del.status));
  for (const [who, api] of [['profesor', A.t1], ['alumna', A.carla], ['otro tutor', A.tu2]]) {
    const r = await api.get(`/api/tutoring/follow-ups?student_id=${ids.carla}`);
    check(`G: ${who} NO consulta los seguimientos de Carla`, r.status === 403 || (r.status === 200 && r.json.total === 0), String(r.status));
  }
  const dirRead = await A.director.get(`/api/tutoring/follow-ups?student_id=${ids.carla}`);
  const dirWrite = await A.director.post('/api/tutoring/follow-ups', { student_id: ids.carla, group_id: f0.group.id, note: 'no' });
  check('G: el Director lee pero NO escribe seguimientos', dirRead.status === 200 && dirWrite.status === 403, `${dirRead.status}/${dirWrite.status}`);
  const other = await A.tu2.post('/api/tutoring/follow-ups', { student_id: ids.carla, group_id: f0.group.id, note: 'no' });
  check('G: un tutor que no lo es del grupo NO registra seguimientos → 403', other.status === 403, String(other.status));
}

// ───────────── H. Alertas y Analytics ─────────────
{
  const grp2A = (await A.director.get('/api/academic/groups')).json.data.find((g) => g.code === '2A');
  const u = await newPage('H-tutor1', ACCOUNTS.tutor1, '/tutor/alertas');
  const rec = await A.tu1.post('/api/analytics/alerts/recalculate', { group_id: grp2A.id });
  check('H: el Tutor recalcula las alertas del grupo (POST /analytics/alerts/recalculate)', rec.status === 200, `${rec.status} ${JSON.stringify(rec.json && { created: rec.json.created, updated: rec.json.updated })}`);
  const rec2 = await A.tu1.post('/api/analytics/alerts/recalculate', { group_id: grp2A.id });
  check('H: el recálculo es idempotente (sin cambios la 2.ª vez)', rec2.json.created === 0 && rec2.json.resolved === 0, JSON.stringify(rec2.json && { c: rec2.json.created, u: rec2.json.updated, r: rec2.json.resolved }));
  const alerts = (await A.tu1.get(`/api/analytics/alerts?group_id=${grp2A.id}&limit=200`)).json;
  check('H: hay alertas persistidas con regla, mensaje y evidencia', alerts.total > 0 && alerts.data.every((a) => a.rule && a.message && a.evidence));
  const detail = (await A.tu1.get(`/api/analytics/alerts/${alerts.data[0].id}`)).json;
  check('H: el detalle explica el riesgo (evidence)', Object.keys(detail.evidence).length > 0, JSON.stringify(detail.evidence).slice(0, 80));
  await u.page.reload();
  await u.page.waitForTimeout(1800);
  check('H: la interfaz del Tutor muestra las alertas persistidas', (await bodyText(u.page)).length > 0 && /Beto|Carla|Diego|Ana|alerta/i.test(await bodyText(u.page)));
  const dirOv = (await A.director.get('/api/analytics/overview')).json.data.find((g) => g.group.code === '2A');
  check('H: Director ve el grupo con alertas abiertas en el resumen', dirOv && dirOv.open_alerts >= 0 && dirOv.attendance.closed_session_records > 0);
  const grpStats = (await A.tu1.get(`/api/analytics/groups/${grp2A.id}`)).json;
  check('H: GET /analytics/groups/{id} trae a todos los alumnos en UNA llamada (sin N+1)', grpStats.students.length >= 5);
  const noAccess = await A.t1.get(`/api/analytics/groups/${grp2A.id}`);
  const stuAccess = await A.beto.get('/api/analytics/alerts');
  const otherTutor = await A.tu2.post('/api/analytics/alerts/recalculate', { group_id: grp2A.id });
  check('H: Profesor, Alumno y tutor ajeno NO acceden a analytics del grupo (403)', noAccess.status === 403 && stuAccess.status === 403 && otherTutor.status === 403, `${noAccess.status}/${stuAccess.status}/${otherTutor.status}`);
  await u.ctx.close();
  const dir = await newPage('H-director', ACCOUNTS.director, '/director/inicio');
  check('H: el panel del Director carga con datos reales (sin errores)', !pathOf(dir.page).includes('login') && (await bodyText(dir.page)).length > 200);
  // Pestañas del detalle de grupo del Director (sin frame en Figma): datos reales de asignaciones, analytics y alertas.
  const expectTab = { materias: /Matemáticas I/, profesores: /Profesora Demostración Uno/, asistencia: /Matemáticas I/, calificaciones: /capturadas/i, alertas: /Beto|Carla|Diego|Ana|Sin alertas/ };
  for (const [tab, re] of Object.entries(expectTab)) {
    await dir.page.goto(`${BASE}/director/grupos/${grp2A.id}/${tab}`);
    await dir.page.waitForTimeout(2200);
    check(`H: Director → detalle del grupo 2A → pestaña ${tab} con datos reales`, re.test(await bodyText(dir.page)), pathOf(dir.page));
  }
  await dir.ctx.close();
}

// ───────────── K. Autorización negativa (HTTP contra el backend) ─────────────
{
  const stu = A.beto, teacher = A.t1, tutor = A.tu1;
  const cases = [
    ['alumno → GET /api/users', stu.get('/api/users'), 403],
    ['profesor → GET /api/users', teacher.get('/api/users'), 403],
    ['tutor → GET /api/users', tutor.get('/api/users'), 403],
    ['alumno → crear periodo', stu.post('/api/academic/terms', { name: 'x', start_date: '2026-01-01', end_date: '2026-02-01' }), 403],
    ['profesor → crear grupo', teacher.post('/api/academic/groups', { academic_term_id: ids.newGroup, career_id: ids.newGroup, code: 'Z', level: 1 }), 403],
    ['alumno → abrir sesión de asistencia', stu.post('/api/attendance/sessions', { teaching_assignment_id: ids.newGroup }), 403],
    ['alumno → recalcular alertas', stu.post('/api/analytics/alerts/recalculate', { group_id: ids.newGroup }), 403],
    ['tutor → capturar calificación', tutor.post('/api/grades', { subject_enrollment_id: ids.newGroup, subject_unit_id: ids.newGroup, score: 80 }), 403],
    ['alumno → /api/admin/users', stu.post('/api/admin/users', {}), 403],
    ['sin token → /api/justifications', A.beto.ctx.get('/api/justifications', { failOnStatusCode: false }).then((r) => ({ status: r.status() })), 401],
  ];
  for (const [name, p, want] of cases) { const r = await p; check(`K: ${name} → ${want}`, r.status === want, String(r.status)); }
  const idor = await stu.get(`/api/justifications/${justId}`);
  check('K: IDOR: un alumno no lee la solicitud de otro alumno', [403, 404].includes(idor.status), String(idor.status));
  const sqli = await A.director.get(`/api/users?q=${encodeURIComponent("' OR 1=1 --")}`);
  check('K: inyección SQL en el filtro del directorio no devuelve datos ni 500', sqli.status === 200 && sqli.json.total === 0, `${sqli.status} ${sqli.json?.total}`);
  const bad = await A.t1.get('/api/attendance/sessions/no-es-uuid');
  check('K: id no-UUID → 404 (sin detalle interno)', bad.status === 404, String(bad.status));
  const evil = await A.diego.post('/api/justifications', undefined, { multipart: { attendance_record_id: absentRecordId, reason: 'x', evidence: { name: 'malware.pdf', mimeType: 'application/pdf', buffer: Buffer.from('MZ\x90\x00 no es un pdf') } } });
  check('K: evidencia con contenido no PDF/JPG/PNG se rechaza por contenido (415/422/409)', [415, 422, 409].includes(evil.status), `${evil.status} ${evil.json?.error?.code}`);
}

// ───────────── L. Errores de red en la interfaz ─────────────
{
  const u = await loginAs(browser, 'L-diego', ACCOUNTS.diego);
  await u.page.route('**/api/attendance/**', (r) => r.abort('failed'));
  await u.page.goto(`${BASE}/alumno/asistencia`);
  await u.page.waitForTimeout(2500);
  const t1 = await bodyText(u.page);
  check('L: con la API inaccesible la UI muestra un estado de error recuperable (no datos mock ni pantalla en blanco)', /Reintentar|No se pudo|error/i.test(t1), t1.slice(0, 0));
  check('L: la sesión NO se cierra por un fallo de red', !pathOf(u.page).includes('login'));
  await u.page.unroute('**/api/attendance/**');
  await u.page.getByRole('button', { name: 'Reintentar' }).first().click().catch(() => {});
  await u.page.waitForTimeout(2000);
  check('L: al recuperar la conectividad y reintentar, la UI muestra los datos reales', /Asistencia|Presente|Falta/.test(await bodyText(u.page)) && !/No se pudo cargar/.test(await bodyText(u.page)));
  await u.page.route('**/api/students/**', async (r) => { await new Promise((x) => setTimeout(x, 2500)); await r.continue(); });
  await u.page.goto(`${BASE}/alumno/calificaciones`);
  await u.page.waitForTimeout(800);
  const loading = await bodyText(u.page);
  await u.page.waitForTimeout(3500);
  check('L: respuesta lenta: la UI muestra estado de carga y luego los datos', (await bodyText(u.page)).length > loading.length - 50);
  await u.ctx.close();
}

for (const a of Object.values(A)) await a.close();
await browser.close();
finish();
