// Тесты контракта 1.9 стека S3: расчёт по всем фикстурам и 422 каталога (node --test test/)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const base = process.env.ZHK_BASE_URL ?? 'http://127.0.0.1:8303/api/v1';
const root = new URL('../../../contract/', import.meta.url);
const FIX = JSON.parse(readFileSync(new URL('finance-fixtures.json', root), 'utf8'));
const CAT = JSON.parse(readFileSync(new URL('finance-programs.json', root), 'utf8'));
const call = async (m, p, body, h = {}) => { const r = await fetch(base + p, { method: m, headers: { 'content-type': 'application/json', ...h }, body: body ? JSON.stringify(body) : undefined }); return { s: r.status, j: r.status === 204 ? null : await r.json() }; };
const login = async () => ({ authorization: 'Bearer ' + (await call('POST', '/auth/login', { email: 'admin@example.com', password: 'admin12345' })).j.token });

test('quote: все контрольные расчёты', async () => {
  for (const c of [...FIX.quotes, ...FIX.installment]) {
    const r = await call('POST', '/finance/quote', c.input);
    assert.equal(r.s, 200, c.name);
    for (const [k, v] of Object.entries(c.expect)) assert.deepEqual(r.j[k], v, `${c.name}: ${k}`);
  }
});

test('PUT /finance: 401, 403, 422 и возврат каталога', async () => {
  const h = await login();
  assert.equal((await call('PUT', '/finance', CAT)).s, 401);
  const ed = await call('POST', '/auth/login', { email: 'editor@example.com', password: 'editor12345' });
  assert.equal((await call('PUT', '/finance', CAT, { authorization: 'Bearer ' + ed.j.token })).s, 403);
  const mut = (f) => { const c = structuredClone(CAT); f(c); return c; };
  for (const bad of [
    mut((c) => c.programs[0].grids[0].rates.pop()),
    mut((c) => { c.programs[0].bank = 'nobank'; }),
    mut((c) => c.programs.push(structuredClone(c.programs[0]))),
    mut((c) => { c.programs[0].markup = 2; }),
    mut((c) => { c.programs[0].grids[0].dp = [0.5, 0.2]; }),
    mut((c) => { c.programs[0].quota = 'vip'; }),
    mut((c) => { c.programs[0].id = 'installment'; }),
    mut((c) => { delete c.payment; }),
  ]) assert.equal((await call('PUT', '/finance', bad, h)).s, 422);
  const r = await call('PUT', '/finance', CAT, h);
  assert.equal(r.s, 200); assert.deepEqual(r.j, CAT);
});
