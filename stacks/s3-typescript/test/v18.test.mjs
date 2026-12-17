// Тесты контракта 1.8 стека S3: Complex.geo, guest_parking (node --test test/)
import test from 'node:test';
import assert from 'node:assert/strict';
const base = process.env.ZHK_BASE_URL ?? 'http://127.0.0.1:8303/api/v1';
const call = async (m, p, body, h = {}) => { const r = await fetch(base + p, { method: m, headers: { 'content-type': 'application/json', ...h }, body: body ? JSON.stringify(body) : undefined }); return { s: r.status, j: r.status === 204 ? null : await r.json() }; };
const login = async () => ({ authorization: 'Bearer ' + (await call('POST', '/auth/login', { email: 'admin@example.com', password: 'admin12345' })).j.token });
const geo = { lat: 43.238, lon: 76.889, northDeg: 12.5, utcOffset: 5 };

test('geo: создание, PUT, валидация, экспорт/импорт', async () => {
  const h = await login();
  let r = await call('POST', '/complexes', { name: 'v18-g', geo }, h);
  assert.equal(r.s, 201); assert.deepEqual(r.j.geo, geo);
  const ids = [r.j.id]; const id = r.j.id;
  try {
    assert.deepEqual((await call('GET', `/complexes/${id}`)).j.geo, geo);
    for (const bad of [{ ...geo, lat: 91 }, { ...geo, northDeg: 360 }, { ...geo, utcOffset: 15 }, { lat: 1, lon: 1, northDeg: 0 }])
      assert.equal((await call('PUT', `/complexes/${id}`, { name: 'v18-g', geo: bad }, h)).s, 422);
    const exp = (await call('GET', `/complexes/${id}/export`, null, h)).j;
    assert.deepEqual(exp.complexes[0].geo, geo);
    r = await call('POST', '/complexes/import', exp, h); assert.equal(r.s, 201); ids.push(r.j.id); assert.deepEqual(r.j.geo, geo);
    r = await call('PUT', `/complexes/${id}`, { name: 'v18-g', geo: null }, h); assert.equal(r.j.geo, null);
  } finally { for (const i of ids) await call('DELETE', `/complexes/${i}`, null, h); }
});

test('guest_parking в каталоге и env', async () => {
  const h = await login();
  assert.ok((await call('GET', '/env-catalog')).j.types.guest_parking);
  const c = (await call('POST', '/complexes', { name: 'v18-e' }, h)).j;
  try {
    const r = await call('POST', `/complexes/${c.id}/env`, { type: 'guest_parking', name: 'Гостевая', x: 0, z: 0, rot: 0 }, h);
    assert.equal(r.s, 201); assert.equal(r.j.type, 'guest_parking');
  } finally { await call('DELETE', `/complexes/${c.id}`, null, h); }
});
