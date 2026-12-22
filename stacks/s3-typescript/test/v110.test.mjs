// Тесты контракта 1.10 стека S3: нумерация Park по очередям и после перегенерации корпуса (node --test test/)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const base = process.env.ZHK_BASE_URL ?? 'http://127.0.0.1:8303/api/v1';
const root = new URL('../../../contract/', import.meta.url);
const SHOW = JSON.parse(readFileSync(new URL('seed/showcase.json', root), 'utf8'));
const PARK = SHOW.complexes.find((c) => c.id === 'cx_arena_park');
const call = async (m, p, body, h = {}) => { const r = await fetch(base + p, { method: m, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...h }, body: body ? JSON.stringify(body) : undefined }); return { s: r.status, j: r.status === 204 ? null : await r.json() }; };
const login = async () => ({ authorization: 'Bearer ' + (await call('POST', '/auth/login', { email: 'admin@example.com', password: 'admin12345' })).j.token });
const all = async (cid, q = '') => { const out = []; for (let o = 0; ; o += 500) { const j = (await call('GET', `/complexes/${cid}/units?limit=500&offset=${o}${q}`)).j; out.push(...j.items); if (o + 500 >= j.total) return out; } };
const NAME = { commercial: 'Коммерческое помещение', storage: 'Кладовая', parking: 'Машино-место' };

function check(us, phase) {
  for (const ph of new Set(Object.values(phase))) {
    const g = us.filter((u) => phase[u.buildingId] === ph);
    const a = g.filter((u) => u.category === 'apartment').map((u) => u.no).sort((x, y) => x - y);
    assert.deepEqual(a, a.map((_, i) => i + 1), `квартиры очереди ${ph}`);
    const np = g.filter((u) => u.category !== 'apartment').map((u) => u.npNo).sort((x, y) => x - y);
    assert.deepEqual(np, np.map((_, i) => i + 1), `нежилые очереди ${ph}`);
    for (const u of g) assert.equal(u.label, u.category === 'apartment' ? `кв. ${u.no}` : `${NAME[u.category]} № ${u.no} (${u.npNo})`);
    const order = g.filter((u) => u.category !== 'apartment').sort((x, y) => x.npNo - y.npNo).map((u) => ['commercial', 'storage', 'parking'].indexOf(u.category));
    assert.deepEqual(order, [...order].sort((x, y) => x - y), 'коммерция → кладовые → паркинг');
  }
}

test('Park: нумерация по очередям, фильтр no, после перегенерации корпуса', async () => {
  const h = await login();
  const r = await call('POST', '/complexes/import', { v: 3, complexes: [PARK] }, h);
  assert.equal(r.s, 201);
  const cid = r.j.id;
  try {
    const phase = Object.fromEntries(r.j.buildings.map((b) => [b.id, b.phase]));
    check(await all(cid), phase);
    assert.equal((await all(cid, '&category=apartment&no=1')).length, 5, 'по одной «кв. 1» в каждой из 5 очередей');
    const b = r.j.buildings.find((x) => x.code === 'A2');
    const before = Object.fromEntries((await all(cid, '&category=apartment')).filter((u) => u.number.startsWith('A3-')).map((u) => [u.number, u.no]));
    const { id, complexId, geometry, perFloor, ...body } = b;
    assert.equal((await call('PUT', `/buildings/${id}`, { ...body, floors: b.floors - 1 }, h)).s, 200);
    const us = await all(cid);
    check(us, phase);
    for (const u of us.filter((u) => u.number.startsWith('A3-') && u.category === 'apartment')) assert.ok(u.no < before[u.number], u.number);
    assert.equal((await call('DELETE', `/buildings/${id}`, null, h)).s, 204);
    check(await all(cid), phase);
  } finally { await call('DELETE', `/complexes/${cid}`, null, h); }
});
