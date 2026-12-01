// Recorrido de TODAS las pantallas de cada rol contra el backend real: detecta respuestas /api con error y errores de consola.
import { check, finish, launch, loginAs, pathOf, shot, issues } from './lib.mjs';

const ROUTES = {
  director: ['/director/inicio', '/director/periodos', '/director/grupos', '/director/horarios'],
  teacher1: ['/profesor/inicio', '/profesor/grupos', '/profesor/asistencia', '/profesor/horario', '/profesor/calificaciones', '/profesor/justificantes'],
  tutor1: ['/tutor/inicio', '/tutor/alumnos', '/tutor/seguimientos', '/tutor/alertas', '/tutor/estadisticas', '/tutor/justificantes'],
  beto: ['/alumno/inicio', '/alumno/horario', '/alumno/calificaciones', '/alumno/asistencia', '/alumno/justificantes'],
};
const NUMBERS = { director: '90000001', teacher1: '92000001', tutor1: '91000001', beto: '93000002' };

const browser = await launch();
for (const [who, routes] of Object.entries(ROUTES)) {
  const u = await loginAs(browser, who, NUMBERS[who]);
  check(`${who}: inicio de sesión real y redirección al rol`, !pathOf(u.page).startsWith('/login'), pathOf(u.page));
  for (const r of routes) {
    const before = u.api.length;
    await u.page.goto(`https://localhost:4200${r}`);
    await u.page.waitForTimeout(1800);
    const calls = u.api.slice(before).filter((c) => c.path.startsWith('/api/') && !c.path.startsWith('/api/auth/'));
    const bad = calls.filter((c) => c.status >= 400);
    check(`${who}: ${r} (${calls.length} llamadas API)`, bad.length === 0 && !pathOf(u.page).startsWith('/login'), bad.map((b) => `${b.method} ${b.path} ${b.status}`).join('; ') || pathOf(u.page));
    await shot(u.page, `smoke-${who}-${r.replaceAll('/', '_')}`);
  }
  await u.ctx.close();
}
await browser.close();
finish();
