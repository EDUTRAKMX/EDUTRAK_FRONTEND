/**
 * Auditoría estática de imports (sin dependencias): ciclos entre módulos, archivos sin importadores y usos de `any`.
 * Uso: node scripts/audit-imports.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '../src');
const all = [];
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (p.endsWith('.ts') && !p.endsWith('.spec.ts')) all.push(p); } })(root);
const graph = new Map();
const re = /(?:import|export)\s[^;]*?from\s+'(\.[^']+)'|import\('(\.[^']+)'\)/g;
for (const f of all) {
  const deps = new Set();
  for (const m of fs.readFileSync(f, 'utf8').matchAll(re)) {
    const spec = m[1] ?? m[2];
    const base = path.resolve(path.dirname(f), spec);
    for (const c of [base + '.ts', path.join(base, 'index.ts')]) if (fs.existsSync(c)) deps.add(c);
  }
  graph.set(f, deps);
}
// ciclos (DFS)
const cycles = new Set();
const state = new Map();
const stack = [];
function dfs(n) {
  state.set(n, 1); stack.push(n);
  for (const d of graph.get(n) ?? []) {
    if (state.get(d) === 1) cycles.add(stack.slice(stack.indexOf(d)).concat(d).map((x) => path.relative(root, x)).join(' -> '));
    else if (!state.get(d)) dfs(d);
  }
  stack.pop(); state.set(n, 2);
}
for (const f of graph.keys()) if (!state.get(f)) dfs(f);
// huérfanos
const imported = new Set([...graph.values()].flatMap((s) => [...s]));
const entry = new Set(['main.ts', 'app/app.config.ts', 'app/app.ts', 'environments/environment.demo.ts', 'environments/environment.development.ts', 'app/core/mock/mock-wiring.enabled.ts'].map((x) => path.join(root, x)));
const orphans = all.filter((f) => !imported.has(f) && !entry.has(f)).map((f) => path.relative(root, f));
// any
const anyUse = [];
for (const f of all) fs.readFileSync(f, 'utf8').split('\n').forEach((l, i) => { if (/:\s*any\b|as any\b|<any>|\$any\(/.test(l) && !/^\s*(\/\/|\*)/.test(l)) anyUse.push(`${path.relative(root, f)}:${i + 1}`); });
console.log(`Archivos: ${all.length}`);
console.log(`Ciclos de import (${cycles.size}):`); [...cycles].forEach((c) => console.log('  ' + c));
console.log(`Archivos sin importadores (${orphans.length}):`); orphans.forEach((o) => console.log('  ' + o));
console.log(`Usos de any (${anyUse.length}):`); anyUse.forEach((o) => console.log('  ' + o));
