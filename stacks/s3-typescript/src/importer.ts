import { eq } from 'drizzle-orm';
import { db, newId, computeMortgage, isEnvModel, HttpError } from './lib.ts';
import { complexes, buildings, units, env, financeCatalog } from './db/schema.ts';
import { SALES_STAGES, HANDOVER_RE } from './finance.ts';
import { MATERIALS, normalizeBuilding, layoutUnitRows, type Keep } from './layouts.ts';
import { parkingUnitRows } from './parking.ts';
import { renumberComplex } from './numbering.ts';
import { FINISH_IDS, ENV_TYPES } from './finishes.ts';

const BKINDS = ['residential', 'parking'], FRAMES = ['tower', 'slab', 'terraced', 'lshape'], MATS = MATERIALS;
const STATUS = ['free', 'reserved', 'sold'], CATS = ['apartment', 'commercial', 'parking', 'storage'];
const ENVT = ENV_TYPES;
const bad = (m: string): never => { throw new HttpError(422, 'validation', m); };
const num = (v: unknown, d?: number) => (v === undefined && d !== undefined ? d : typeof v === 'number' && isFinite(v) ? v : bad('ожидалось число'));

/** Импорт формата ComplexExport v3. Идентификаторы заменяются; возвращает id созданных ЖК. */
export async function importExport(data: any): Promise<string[]> {
  if (!data || data.v !== 3 || !Array.isArray(data.complexes) || !data.complexes.length) bad('ожидается v=3 и непустой complexes');
  const [catRow] = await db.select().from(financeCatalog);
  const progIds = new Set<string>(((catRow?.data?.programs ?? []) as { id: string }[]).map((p) => p.id));
  // проверка до записи
  for (const c of data.complexes) {
    if (c.finance != null) {
      const f = c.finance;
      if (typeof f !== 'object' || (f.programs != null && !(Array.isArray(f.programs) && f.programs.every((x: unknown) => typeof x === 'string' && progIds.has(x))))) bad('finance.programs: неизвестная программа');
      if (f.variants != null && !(typeof f.variants === 'object' && Object.values(f.variants).every((v) => typeof v === 'string'))) bad('finance.variants');
    }
    if (typeof c.name !== 'string' || !c.name) bad('name');
    if (c.district != null && !(typeof c.district === 'string' && c.district.length <= 40 && /^[a-z0-9][a-z0-9-]*$/.test(c.district))) bad('district');
    if (c.geo != null) {
      const g = c.geo; const inR = (v: any, a: number, b: number, ex = false) => typeof v === 'number' && isFinite(v) && v >= a && (ex ? v < b : v <= b);
      if (!(typeof g === 'object' && inR(g.lat, -90, 90) && inR(g.lon, -180, 180) && inR(g.northDeg, 0, 360, true) && inR(g.utcOffset, -12, 14) && (g.mountainsDeg == null || inR(g.mountainsDeg, 0, 360, true)))) bad('geo');
    }
    if (!Array.isArray(c.buildings) || !Array.isArray(c.units) || !Array.isArray(c.env)) bad('buildings/units/env');
    for (const b of c.buildings) {
      if (typeof b.name !== 'string' || typeof b.code !== 'string' || !BKINDS.includes(b.kind)) bad('building');
      if (!Number.isInteger(b.floors) || b.floors < 1 || b.floors > 60) bad('building floors');
      normalizeBuilding(b);
      if (b.salesStage != null && !SALES_STAGES.includes(b.salesStage)) bad('salesStage: presale | ddu | ready');
      if (b.handover != null && !(typeof b.handover === 'string' && HANDOVER_RE.test(b.handover))) bad('handover: 20YY-Qn');
      if (b.frame !== undefined && !FRAMES.includes(b.frame)) bad('frame');
      if (b.material !== undefined && !MATS.includes(b.material)) bad('material');
    }
    const ids = new Set(c.buildings.map((b: any) => b.id));
    for (const u of c.units) {
      if (!ids.has(u.buildingId) || !CATS.includes(u.category) || !STATUS.includes(u.status ?? 'free')) bad('unit');
      if (typeof u.number !== 'string') bad('unit.number');
      if (u.quotas != null && !(Array.isArray(u.quotas) && u.quotas.every((x: unknown) => typeof x === 'string'))) bad('unit.quotas');
    }
    for (const e of c.env) {
      if (!ENVT.includes(e.type) || typeof e.name !== 'string') bad('env');
      if (e.model != null && !isEnvModel(e.model)) bad('env.model: ключ «набор/модель» из каталога');
      for (const k of ['w', 'd']) if (e[k] != null && !(typeof e[k] === 'number' && e[k] > 0 && e[k] <= 1000)) bad(`env.${k}: 0..1000`);
      if (e.floors != null && !(Number.isInteger(e.floors) && e.floors >= 1 && e.floors <= 40)) bad('env.floors: 1..40');
    }
  }
  const created: string[] = [];
  await db.transaction(async (tx) => {
    for (const c of data.complexes) {
      const cid = newId('c');
      await tx.insert(complexes).values({ id: cid, name: c.name, district: c.district ?? null, geo: c.geo ?? null, finance: c.finance ?? null });
      const bmap = new Map<string, string>();
      const layoutRows: any[] = [];
      const parkings: { brow: typeof buildings.$inferSelect; srcId: string }[] = [];
      const residentials: (typeof buildings.$inferSelect)[] = [];
      const layoutIds = new Set(c.buildings.filter((b: any) => b.layout || (b.kind === 'parking' && b.ptype === 'underground' && b.w != null && b.d != null)).map((b: any) => b.id));
      /** Правки квартир корпуса с шаблоном из файла по номеру: status, price, purpose, mortgageOverride. */
      const fileKeep = (bid: string) => new Map<string, Keep>(c.units.filter((u: any) => u.buildingId === bid).map((u: any) => [u.number, {
        status: u.status, price: typeof u.price === 'number' ? u.price : undefined, purpose: u.purpose ?? null,
        mortgageOverride: Array.isArray(u.mortgageOverride) ? u.mortgageOverride : null,
        quotas: Array.isArray(u.quotas) ? u.quotas : [],
      }]));
      for (const b of c.buildings) {
        const id = newId('b'); bmap.set(b.id, id);
        const { generated, ...nb } = normalizeBuilding(b);
        const [brow] = await tx.insert(buildings).values({
          id, complexId: cid, name: b.name, code: b.code, kind: b.kind, frame: b.frame ?? 'slab', material: b.material ?? 'glass',
          color: b.color ?? null, ...nb, x: num(b.x, 0), z: num(b.z, 0), rot: num(b.rot, 0),
          ptype: b.ptype ?? null, model: null, salesStage: b.salesStage ?? 'ddu', handover: b.handover ?? null,
        }).returning();
        if (b.kind === 'residential') residentials.push(brow);
        if (nb.layout) layoutRows.push(...layoutUnitRows(brow, fileKeep(b.id), (p) => newId(p), computeMortgage));
        if (generated) parkings.push({ brow, srcId: b.id });
      }
      // подземный паркинг: места и геометрия по жилым корпусам ЖК (лифты), правки по номеру из файла
      for (const { brow, srcId } of parkings) {
        const { geometry, rows } = parkingUnitRows(brow, residentials, fileKeep(srcId), (p) => newId(p), computeMortgage);
        await tx.update(buildings).set({ geometry, perFloor: geometry!.levels[0].spots }).where(eq(buildings.id, brow.id));
        layoutRows.push(...rows);
      }
      const rows = c.units.filter((u: any) => !layoutIds.has(u.buildingId)).map((u: any) => {
        const row = {
          id: newId('u'), complexId: cid, buildingId: bmap.get(u.buildingId)!, category: u.category, number: u.number,
          floor: num(u.floor), idx: num(u.idx, 0), rooms: num(u.rooms, 0), area: num(u.area), price: num(u.price), status: u.status ?? 'free',
          view: u.view ?? null, purpose: u.purpose ?? null,
          mortgageOverride: Array.isArray(u.mortgageOverride) ? u.mortgageOverride : null,
          quotas: Array.isArray(u.quotas) ? u.quotas : [],
        };
        return { ...row, mortgage: row.mortgageOverride ?? computeMortgage(row) };
      });
      rows.push(...layoutRows);
      for (let i = 0; i < rows.length; i += 500) await tx.insert(units).values(rows.slice(i, i + 500));
      if (c.env.length) await tx.insert(env).values(c.env.map((e: any) => ({
        id: newId('e'), complexId: cid, type: e.type, name: e.name, x: num(e.x, 0), z: num(e.z, 0), rot: num(e.rot, 0),
        css: e.css ?? null, customCss: e.customCss ?? null, model: e.model ?? null,
        w: e.w ?? null, d: e.d ?? null, floors: e.floors ?? null,
      })));
      await renumberComplex(tx, cid); // номера из файла игнорируются, считаются заново
      created.push(cid);
    }
  });
  return created;
}
