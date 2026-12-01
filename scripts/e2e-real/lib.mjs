// Utilidades de la suite de integración REAL (Angular + API Go + PostgreSQL). Sin mocks ni autenticación simulada.
// Requisitos: backend arriba (scripts/integration/*.sh del repositorio EDUTRAK BACK) y `npm run start:local` (https://localhost:4200).
// NO son pruebas unitarias ni miden cobertura: son verificaciones funcionales con navegador real (Chromium).
import { createRequire } from 'node:module';
import nodePath from 'node:path';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
export const { chromium } = require('@playwright/test');

export const BASE = process.env.BASE_URL ?? 'https://localhost:4200';
export const PASSWORD = process.env.DEMO_PASSWORD ?? 'demo-passphrase-2026';
export const OUT = nodePath.resolve(import.meta.dirname, '../../.design-reference/full-integration');
fs.mkdirSync(OUT, { recursive: true });

// Cuentas FICTICIAS de la semilla `seed demo` (ver docs/LOCAL_SETUP.md).
export const ACCOUNTS = {
  director: '90000001', tutor1: '91000001', tutor2: '91000002', teacher1: '92000001', teacher2: '92000002',
  ana: '93000001', beto: '93000002', carla: '93000003', diego: '93000004', elena: '93000005', fabian: '93000006',
};

export const results = [];
export const issues = [];
export function check(name, ok, extra = '') {
  results.push({ name, ok: !!ok, extra });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  -> ' + extra : ''}`);
}

export async function launch() {
  return chromium.launch();
}

/** Contexto de navegador AISLADO (sus propias cookies). Registra errores de consola y respuestas /api con error inesperado. */
export async function newUser(browser, label, { width = 1440, height = 900, ...opts } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, locale: 'es-MX', ignoreHTTPSErrors: true, ...opts });
  const page = await ctx.newPage();
  const api = [];
  page.on('console', (m) => { if (m.type() === 'error') issues.push(`[${label}] console.error: ${m.text()}`); });
  page.on('pageerror', (e) => issues.push(`[${label}] pageerror: ${e.message}`));
  page.on('response', (r) => {
    const u = new URL(r.url());
    if (u.pathname.startsWith('/api/')) api.push({ method: r.request().method(), path: u.pathname + u.search, status: r.status() });
  });
  return { ctx, page, api, label };
}

export const pathOf = (page) => new URL(page.url()).pathname;

export async function login(page, number, password = PASSWORD) {
  await page.goto(`${BASE}/login`);
  await page.waitForSelector('#institutional_number');
  await page.fill('#institutional_number', number);
  await page.fill('#password', password);
  await Promise.all([page.waitForResponse((r) => r.url().includes('/api/auth/login')), page.click('button[type=submit]')]);
  await page.waitForTimeout(600);
}

export async function loginAs(browser, label, number, opts) {
  const u = await newUser(browser, label, opts);
  await login(u.page, number);
  return u;
}

/** Llama a la API con las credenciales del navegador (cookie + Bearer en memoria no accesible): útil para comprobaciones negativas directas. */
export async function apiLogin(request, number, password = PASSWORD) {
  const res = await request.post(`${BASE}/api/auth/login`, {
    headers: { Origin: BASE, 'X-EduTrak-Client': 'web', 'Content-Type': 'application/json' },
    data: { institutional_number: number, password },
    ignoreHTTPSErrors: true,
  });
  return res;
}

export async function shot(page, name) {
  await page.screenshot({ path: `${OUT}/${name}.png` }).catch(() => {});
}

export function finish() {
  const failed = results.filter((r) => !r.ok);
  fs.writeFileSync(`${OUT}/last-run.json`, JSON.stringify({ results, issues }, null, 2));
  console.log(`\n${results.length - failed.length}/${results.length} comprobaciones aprobadas; ${issues.length} incidencias de consola.`);
  if (issues.length) console.log(issues.slice(0, 25).join('\n'));
  process.exitCode = failed.length ? 1 : 0;
}
