// Responsive (9 anchos) y accesibilidad automatizada (axe-core) con datos REALES. axe NO garantiza cumplimiento WCAG completo:
// solo detecta una parte de los problemas; se complementa con revisión manual (ver REAL_INTEGRATION_TEST_REPORT.md).
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { BASE, OUT, check, finish, launch, loginAs } from './lib.mjs';
const require = createRequire(import.meta.url);
const { AxeBuilder } = require('@axe-core/playwright');

const WIDTHS = [320, 375, 390, 430, 440, 768, 1024, 1440, 1920];
const PAGES = {
  '93000002': ['alumno/inicio', 'alumno/horario', 'alumno/calificaciones', 'alumno/asistencia', 'alumno/justificantes'],
  '92000001': ['profesor/inicio', 'profesor/grupos', 'profesor/asistencia', 'profesor/calificaciones', 'profesor/justificantes'],
  '91000001': ['tutor/inicio', 'tutor/alumnos', 'tutor/seguimientos', 'tutor/alertas', 'tutor/justificantes'],
  '90000001': ['director/inicio', 'director/periodos', 'director/grupos', 'director/horarios', 'director/asignaciones-tutores', 'director/analytics', 'director/alertas'],
};
const browser = await launch();
const axeSummary = {};
for (const [number, routes] of Object.entries(PAGES)) {
  const u = await loginAs(browser, `rwd-${number}`, number);
  for (const route of routes) {
    const overflowAt = [];
    for (const w of WIDTHS) {
      await u.page.setViewportSize({ width: w, height: 900 });
      await u.page.goto(`${BASE}/${route}`);
      await u.page.waitForTimeout(900);
      const over = await u.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (over > 1) overflowAt.push(`${w}px(+${over})`);
    }
    check(`RWD ${route}: sin desbordamiento horizontal en ${WIDTHS.length} anchos (320–1920)`, overflowAt.length === 0, overflowAt.join(' '));
    await u.page.setViewportSize({ width: 1440, height: 900 });
    await u.page.goto(`${BASE}/${route}`);
    await u.page.waitForTimeout(1200);
    const res = await new AxeBuilder({ page: u.page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    const serious = res.violations.filter((v) => ['serious', 'critical'].includes(v.impact));
    axeSummary[route] = res.violations.map((v) => `${v.id}(${v.impact},${v.nodes.length})`);
    check(`A11Y ${route}: axe sin violaciones serias/críticas`, serious.length === 0, serious.map((v) => `${v.id}×${v.nodes.length}`).join(' '));
  }
  await u.ctx.close();
}
fs.writeFileSync(`${OUT}/axe-summary.json`, JSON.stringify(axeSummary, null, 2));
await browser.close();
finish();
