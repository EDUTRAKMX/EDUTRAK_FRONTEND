// Escenario J — persistencia: se guardan datos, se REINICIAN la API Go y el contenedor PostgreSQL (sin borrar el volumen) y se
// comprueba que los datos siguen ahí y que la sesión del navegador se restaura (las sesiones viven en PostgreSQL).
// Requiere: backend en C:\Users\jaret\Documents\Escuela\EDUTRAK BACK (variable BACKEND_DIR), docker y bash (Git Bash).
import { spawn, execSync } from 'node:child_process';
import { BASE, ACCOUNTS, check, finish, launch, loginAs, pathOf } from './lib.mjs';
import { apiClient } from './api.mjs';
import { bodyText } from './ui.mjs';

const BACKEND = process.env.BACKEND_DIR ?? 'C:/Users/jaret/Documents/Escuela/EDUTRAK BACK';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const health = async () => { try { return (await fetch('http://127.0.0.1:8080/readyz')).status; } catch { return 0; } };

async function waitReady(label, tries = 120) {
  for (let i = 0; i < tries; i++) { if ((await health()) === 200) return true; await sleep(1000); }
  console.log(`${label}: la API no quedó lista`);
  return false;
}

function stopApi() {
  // Termina SOLO el proceso que escucha en el puerto 8080 (la API de integración).
  const out = execSync('netstat -ano -p tcp', { encoding: 'utf8' }).split('\n').find((l) => /:8080\s/.test(l) && /LISTENING/.test(l));
  const pid = out?.trim().split(/\s+/).pop();
  if (pid) execSync(`taskkill /PID ${pid} /F`, { stdio: 'ignore' });
}

function startApi() {
  const bash = process.env.GIT_BASH ?? 'C:/Program Files/Git/bin/bash.exe'; // bash de Git (no el de WSL)
  const child = spawn(bash, ['scripts/integration/api.sh'], { cwd: BACKEND, detached: true, stdio: 'ignore' });
  child.unref();
}

const browser = await launch();
const dir = await apiClient(ACCOUNTS.director);
const t1 = await apiClient(ACCOUNTS.teacher1);
const diego = await apiClient(ACCOUNTS.diego);
const before = {
  terms: (await dir.get('/api/academic/terms')).json.data.length,
  grades: JSON.stringify((await diego.get(`/api/students/${(await dir.get('/api/users?q=93000004')).json.data[0].id}/grades`)).json.data.map((s) => s.units.map((u) => u.grade?.score ?? null))),
  followups: (await (await apiClient(ACCOUNTS.tutor1)).get('/api/tutoring/follow-ups')).json.total,
  justifications: JSON.stringify((await diego.get('/api/justifications')).json.data.map((j) => [j.id, j.status])),
};

// Sesión de navegador abierta ANTES del reinicio.
const u = await loginAs(browser, 'J-diego', ACCOUNTS.diego);
await u.page.goto(`${BASE}/alumno/calificaciones`);
await u.page.waitForTimeout(1500);

// Reinicio de la API y de PostgreSQL (el volumen NO se toca).
stopApi();
check('J: la API se detuvo (readyz ≠ 200)', (await health()) !== 200);
execSync('docker restart edutrak-integration-pg', { stdio: 'ignore' });
await sleep(5000);
startApi();
check('J: la API volvió a arrancar tras el reinicio de PostgreSQL', await waitReady('restart'));

// Los datos siguen ahí.
const dir2 = await apiClient(ACCOUNTS.director);
const diego2 = await apiClient(ACCOUNTS.diego);
const after = {
  terms: (await dir2.get('/api/academic/terms')).json.data.length,
  grades: JSON.stringify((await diego2.get(`/api/students/${(await dir2.get('/api/users?q=93000004')).json.data[0].id}/grades`)).json.data.map((s) => s.units.map((x) => x.grade?.score ?? null))),
  followups: (await (await apiClient(ACCOUNTS.tutor1)).get('/api/tutoring/follow-ups')).json.total,
  justifications: JSON.stringify((await diego2.get('/api/justifications')).json.data.map((j) => [j.id, j.status])),
};
check('J: periodos persisten', before.terms === after.terms, `${before.terms}/${after.terms}`);
check('J: calificaciones persisten', before.grades === after.grades);
check('J: seguimientos persisten', before.followups === after.followups, `${before.followups}/${after.followups}`);
check('J: justificantes y sus estados persisten', before.justifications === after.justifications);

// La sesión del navegador sobrevive (las sesiones están en PostgreSQL): recargar restaura con la cookie.
await u.page.reload();
await u.page.waitForTimeout(2500);
check('J: tras reiniciar API y base, recargar el navegador restaura la sesión', pathOf(u.page) === '/alumno/calificaciones', pathOf(u.page));
check('J: la interfaz muestra los mismos datos académicos guardados', /Matemáticas|Programación/.test(await bodyText(u.page)));
await u.ctx.close();
await browser.close();
finish();
