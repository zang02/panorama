// Тесты контракта 1.7 стека S3: district и storageBays (node --test test/)
import test from 'node:test';
import assert from 'node:assert/strict';
const base = process.env.ZHK_BASE_URL ?? 'http://127.0.0.1:8303/api/v1';
const call = async (m, p, body, h = {}) => { const r = await fetch(base + p, { method: m, headers: { 'content-type': 'application/json', ...h }, body: body ? JSON.stringify(body) : undefined }); return { s: r.status, j: r.status === 204 ? null : await r.json() }; };
const login = async () => ({ authorization: 'Bearer ' + (await call('POST', '/auth/login', { email: 'admin@example.com', password: 'admin12345' })).j.token });

test('district: создание, список, PUT, валидация, экспорт/импорт', async () => {
  const h = await login();
  let r = await call('POST', '/complexes', { name: 'v17-d', district: 'test-district' }, h);
  assert.equal(r.s, 201); assert.equal(r.j.district, 'test-district');
  const id = r.j.id; const ids = [id];
  try {
    assert.equal((await call('GET', '/complexes')).j.find((c) => c.id === id).district, 'test-district');
    r = await call('PUT', `/complexes/${id}`, { name: 'v17-d', district: 'Плохой район' }, h); assert.equal(r.s, 422);
    r = await call('PUT', `/complexes/${id}`, { name: 'v17-d', district: 'x'.repeat(41) }, h); assert.equal(r.s, 422);
    const exp = (await call('GET', `/complexes/${id}/export`, null, h)).j;
    assert.equal(exp.complexes[0].district, 'test-district');
    r = await call('POST', '/complexes/import', exp, h); assert.equal(r.s, 201); ids.push(r.j.id); assert.equal(r.j.district, 'test-district');
    r = await call('PUT', `/complexes/${id}`, { name: 'v17-d', district: null }, h); assert.equal(r.j.district, null);
  } finally { for (const i of ids) await call('DELETE', `/complexes/${i}`, null, h); }
});

test('storageBays: валидация, пересборка паркинга, null для не-underground', async () => {
  const h = await login();
  const c = (await call('POST', '/complexes', { name: 'v17-s' }, h)).j;
  try {
    const mk = (o) => ({ name: 'П', code: 'P', kind: 'parking', floors: 1, ptype: 'underground', w: 90, d: 90, ...o });
    let r = await call('POST', `/complexes/${c.id}/buildings`, mk({ storageBays: 18 }), h);
    assert.equal(r.s, 201); const b = r.j;
    assert.equal(b.storageBays, 18);
    const u = (await call('GET', `/complexes/${c.id}/units?category=storage&limit=500`)).j;
    assert.equal(u.total, b.geometry.levels[0].storages); assert.ok(u.total > 12);
    assert.equal(u.items[0].number, 'P1-К01');
    r = await call('PUT', `/buildings/${b.id}`, mk({ storageBays: 2 }), h);
    assert.equal(r.j.storageBays, 2); assert.ok(r.j.geometry.levels[0].storages < u.total);
    r = await call('PUT', `/buildings/${b.id}`, mk({}), h); assert.equal(r.j.storageBays, null);
    for (const v of [-1, 61]) assert.equal((await call('POST', `/complexes/${c.id}/buildings`, mk({ storageBays: v }), h)).s, 422);
    r = await call('POST', `/complexes/${c.id}/buildings`, { name: 'Ж', code: 'A', kind: 'residential', floors: 3, perFloor: 4, storageBays: 5 }, h);
    assert.equal(r.s, 201); assert.equal(r.j.storageBays, null);
  } finally { await call('DELETE', `/complexes/${c.id}`, null, h); }
});
