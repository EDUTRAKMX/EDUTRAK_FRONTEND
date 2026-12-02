// Ejecuta en orden los escenarios reales (requiere PostgreSQL + API + `npm run start:local`). Se detiene en el primer fallo.
import { spawnSync } from 'node:child_process';
const scenarios = ['smoke', 'scenario-auth', 'scenario-security', 'scenario-flows', 'scenario-qr', 'scenario-persistence'];
for (const s of scenarios) {
  console.log(`\n===== ${s} =====`);
  const r = spawnSync('node', [`${import.meta.dirname}/${s}.mjs`], { stdio: 'inherit' });
  if (r.status !== 0) { console.log(`FALLÓ ${s}`); process.exit(r.status ?? 1); }
}
console.log('\nTodos los escenarios reales pasaron.');
