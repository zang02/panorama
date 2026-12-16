// Тесты контракта 1.6 стека S3: node --test test/ (сервер на ZHK_BASE_URL, по умолчанию http://127.0.0.1:8303/api/v1)
import test from 'node:test';
import assert from 'node:assert/strict';
const base = process.env.ZHK_BASE_URL ?? 'http://127.0.0.1:8303/api/v1';
const call = async (m, p, body, h = {}) => { const r = await fetch(base + p, { method: m, headers: { 'content-type': 'application/json', ...h }, body: body ? JSON.stringify(body) : undefined }); return { s: r.status, j: r.status === 204 ? null : await r.json() }; };
const login = async () => ({ authorization: 'Bearer ' + (await call('POST', '/auth/login', { email: 'admin@example.com', password: 'admin12345' })).j.token });

test('корпус Arena: finishMix, groundMaterial, floorY, ceiling, коммерция второй линии', async () => {
  const h = await login();
  const c = (await call('POST', '/complexes', { name: 'v16-test' }, h)).j;
  try {
    const body = { name: 'К', code: 'A', kind: 'residential', floors: 6, layout: 'arena-biz-5', sections: 2, material: 'acp', groundMaterial: 'granite', finishMix: 1 / 3 };
    const r = await call('POST', `/complexes/${c.id}/buildings`, body, h);
    assert.equal(r.s, 201); const b = r.j;
    assert.equal(b.material, 'acp'); assert.equal(b.groundMaterial, 'granite'); assert.ok(Math.abs(b.finishMix - 1 / 3) < 1e-9);
    const s = b.geometry.sections[0];
    assert.deepEqual(s.floorY, [0, 4.5, 8.1, 11.4, 14.7, 18, 21.6]); assert.equal(s.height, 21.6);
    const us = (await call('GET', `/complexes/${c.id}/units?limit=500`)).j.items;
    const com = us.filter((u) => u.category === 'commercial');
    assert.deepEqual([...new Set(com.map((u) => `${u.side}:${u.ceiling}`))].sort(), ['back:3.9', 'front:4.2']);
    assert.ok(com.filter((u) => u.side === 'back').every((u) => u.view === 'во двор'));
    const apts = us.filter((u) => u.category === 'apartment');
    assert.ok(apts.every((u) => Object.keys(u.finishPrices).length === 1 && Object.values(u.finishPrices)[0] === u.price));
    assert.deepEqual([...new Set(apts.map((u) => u.ceiling))].sort(), [3, 3.3]);
    const lastFloor = apts.filter((u) => u.floor === 6); assert.ok(lastFloor.every((u) => u.ceiling === 3.3));
  } finally { await call('DELETE', `/complexes/${c.id}`, null, h); }
});

test('валидация material, groundMaterial, finishMix, EnvType', async () => {
  const h = await login();
  const c = (await call('POST', '/complexes', { name: 'v16-val' }, h)).j;
  try {
    const mk = (extra) => call('POST', `/complexes/${c.id}/buildings`, { name: 'К', code: 'B', kind: 'residential', floors: 3, perFloor: 4, ...extra }, h);
    assert.equal((await mk({ material: 'plaster' })).s, 201);
    assert.equal((await mk({ material: 'wood' })).s, 422);
    assert.equal((await mk({ groundMaterial: 'wood' })).s, 422);
    assert.equal((await mk({ finishMix: 1.5 })).s, 422);
    for (const type of ['ev_charger', 'amphitheater', 'bbq', 'lounge']) assert.equal((await call('POST', `/complexes/${c.id}/env`, { type, name: type, x: 0, z: 0 }, h)).s, 201);
    const cat = (await call('GET', '/env-catalog')).j.types;
    assert.ok(['ev_charger', 'amphitheater', 'bbq', 'lounge'].every((t) => t in cat));
  } finally { await call('DELETE', `/complexes/${c.id}`, null, h); }
});
