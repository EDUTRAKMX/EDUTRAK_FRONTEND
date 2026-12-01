// Cliente HTTP directo a la API Go (Playwright APIRequestContext) para sembrar datos de un escenario y para comprobaciones NEGATIVAS.
// Cada instancia tiene su propio contexto (sus propias cookies) y el Bearer de su usuario. No es la aplicación Angular.
import { createRequire } from 'node:module';
import { BASE, PASSWORD } from './lib.mjs';
const require = createRequire(import.meta.url);
const { request } = require('@playwright/test');

export async function apiClient(number, password = PASSWORD) {
  const ctx = await request.newContext({ ignoreHTTPSErrors: true, baseURL: BASE });
  const res = await ctx.post('/api/auth/login', {
    headers: { Origin: BASE, 'X-EduTrak-Client': 'web' },
    data: { institutional_number: number, password },
    failOnStatusCode: false,
  });
  if (res.status() !== 200) throw new Error(`login ${number}: ${res.status()}`);
  const body = await res.json();
  const auth = { Authorization: `Bearer ${body.access_token}` };
  const call = async (method, path, data, extra = {}) => {
    const r = await ctx.fetch(path, { method, headers: { ...auth, ...(extra.headers ?? {}) }, data, multipart: extra.multipart, failOnStatusCode: false });
    let json = null;
    try { json = await r.json(); } catch { /* sin cuerpo JSON */ }
    return { status: r.status(), json, headers: r.headers(), res: r };
  };
  return {
    user: body.user,
    number,
    ctx,
    token: body.access_token,
    get: (p) => call('GET', p),
    post: (p, d, e) => call('POST', p, d, e),
    put: (p, d) => call('PUT', p, d),
    patch: (p, d) => call('PATCH', p, d),
    call,
    async close() { await ctx.dispose(); },
  };
}
