import { db, newId, computeMortgage, isEnvModel, HttpError } from './lib.ts';
import { complexes, buildings, units, env } from './db/schema.ts';

const BKINDS = ['residential', 'parking'], FRAMES = ['tower', 'slab', 'terraced', 'lshape'], MATS = ['glass', 'clinker', 'stone', 'brick', 'concrete'];
const STATUS = ['free', 'reserved', 'sold'], CATS = ['apartment', 'commercial', 'parking'];
const ENVT = ['hospital', 'school', 'shop', 'house', 'stop', 'park', 'courtyard', 'guard', 'playground', 'installation'];
const bad = (m: string): never => { throw new HttpError(422, 'validation', m); };
const num = (v: unknown, d?: number) => (v === undefined && d !== undefined ? d : typeof v === 'number' && isFinite(v) ? v : bad('ожидалось число'));

/** Импорт формата ComplexExport v3. Идентификаторы заменяются; возвращает id созданных ЖК. */
export async function importExport(data: any): Promise<string[]> {
  if (!data || data.v !== 3 || !Array.isArray(data.complexes) || !data.complexes.length) bad('ожидается v=3 и непустой complexes');
  // проверка до записи
  for (const c of data.complexes) {
    if (typeof c.name !== 'string' || !c.name) bad('name');
    if (!Array.isArray(c.buildings) || !Array.isArray(c.units) || !Array.isArray(c.env)) bad('buildings/units/env');
    for (const b of c.buildings) {
      if (typeof b.name !== 'string' || typeof b.code !== 'string' || !BKINDS.includes(b.kind)) bad('building');
      if (!Number.isInteger(b.floors) || !Number.isInteger(b.perFloor) || b.floors < 1 || b.perFloor < 1) bad('building floors/perFloor');
      if (b.frame !== undefined && !FRAMES.includes(b.frame)) bad('frame');
      if (b.material !== undefined && !MATS.includes(b.material)) bad('material');
    }
    const ids = new Set(c.buildings.map((b: any) => b.id));
    for (const u of c.units) {
      if (!ids.has(u.buildingId) || !CATS.includes(u.category) || !STATUS.includes(u.status ?? 'free')) bad('unit');
      if (typeof u.number !== 'string') bad('unit.number');
    }
    for (const e of c.env) {
      if (!ENVT.includes(e.type) || typeof e.name !== 'string') bad('env');
      if (e.model != null && !isEnvModel(e.model)) bad('env.model: ключ «набор/модель» из каталога');
    }
  }
  const created: string[] = [];
  await db.transaction(async (tx) => {
    for (const c of data.complexes) {
      const cid = newId('c');
      await tx.insert(complexes).values({ id: cid, name: c.name });
      const bmap = new Map<string, string>();
      for (const b of c.buildings) {
        const id = newId('b'); bmap.set(b.id, id);
        await tx.insert(buildings).values({
          id, complexId: cid, name: b.name, code: b.code, kind: b.kind, frame: b.frame ?? 'slab', material: b.material ?? 'glass',
          color: b.color ?? null, floors: b.floors, perFloor: b.perFloor, x: num(b.x, 0), z: num(b.z, 0), rot: num(b.rot, 0),
          ptype: b.ptype ?? null, model: null,
        });
      }
      const rows = c.units.map((u: any) => {
        const row = {
          id: newId('u'), complexId: cid, buildingId: bmap.get(u.buildingId)!, category: u.category, number: u.number,
          floor: num(u.floor), idx: num(u.idx, 0), rooms: num(u.rooms, 0), area: num(u.area), price: num(u.price), status: u.status ?? 'free',
          view: u.view ?? null, purpose: u.purpose ?? null,
          mortgageOverride: Array.isArray(u.mortgageOverride) ? u.mortgageOverride : null,
        };
        return { ...row, mortgage: row.mortgageOverride ?? computeMortgage(row) };
      });
      for (let i = 0; i < rows.length; i += 500) await tx.insert(units).values(rows.slice(i, i + 500));
      if (c.env.length) await tx.insert(env).values(c.env.map((e: any) => ({
        id: newId('e'), complexId: cid, type: e.type, name: e.name, x: num(e.x, 0), z: num(e.z, 0), rot: num(e.rot, 0),
        css: e.css ?? null, customCss: e.customCss ?? null, model: e.model ?? null,
      })));
      created.push(cid);
    }
  });
  return created;
}
