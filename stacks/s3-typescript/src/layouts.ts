// Секционные шаблоны корпусов (контракт 1.2). Порт эталона contract/tools/layouts.py:
// размеры и площади берутся из contract/layouts.json, здесь только сборка геометрии и квартир.
import { readFileSync } from 'node:fs';
import { config, HttpError } from './lib.ts';
import { TERRACE_COEF, terraceFor, cleanTerraces, kindsOf, type Terrace, type TerraceIn } from './terraces.ts';
import { LINES, VIEW_KINDS, VIEW_SIDES, type LiquidityRule, type ViewIn } from './market.ts';
import { sectionPlan, orderSlots, cornerOf, jointsError, jointsOf, type Joints } from './sections.ts';
import { firstPrice, FINISH_IDS, defaultFinishes } from './finishes.ts';

export type Slot = { side: 'front' | 'back' | 'through' | 'start' | 'end'; x0: number; x1: number; z0: number; z1: number; rooms: number; corner: 'start' | 'end' | null; width: number; depth: number; area: number; kitchen?: 'studio' | 'separate' | null };
export type Ground = { side: 'front' | 'back'; x0: number; x1: number; z0: number; z1: number; area: number };
export type Layout = {
  id: string; title: string; class: string; sectionLength: number; depth: number; corridor: number; floorHeight: number;
  groundFloorHeight: number; ceiling: number; groundCommercial: boolean; groundApartments?: boolean; pricePerM2: number; pricePerM2ByRooms?: Record<string, number>; commercialPerM2?: number; commercialByLine?: Record<string, number>; perFloor: number;
  core: { x0: number; x1: number; z0: number; z1: number }; slots: Slot[]; ground: Ground[]; groundVariants?: Ground[][];
  cornerSection?: { slots: Slot[]; ground: Slot[]; lobby: { x0: number; x1: number }; core: { x0: number; x1: number; z0: number; z1: number } };
  edgeFloorHeight?: number; edgeCeiling?: number; groundCeilings?: { front: number; back: number };
};
export type Span = { side: string; from: number; to: number };
export type LayoutBuilding = { code: string; kind: string; layout?: string | null; sections?: number | null; sectionFloors?: number[] | null; floors: number; finishes?: string[] | null; finishMix?: number | null; terraces?: TerraceIn[] | null; line?: string | null; views?: ViewIn[] | null; joints?: { start?: string | null; end?: string | null } | null };
export type GenUnit = {
  category: 'apartment' | 'commercial'; number: string; floor: number; idx: number; rooms: number; area: number; section: number;
  side: string; corner: boolean; facade: Span[]; plan: number[][]; depth: number; view: string; purpose: null; price: number; ceiling: number | null; terrace: Terrace | null;
};

const catalog = JSON.parse(readFileSync(config.layoutsPath, 'utf8')) as { layouts: Layout[] } & Record<string, unknown>;
export const layoutsCatalog = catalog;
export const LIQUIDITY = catalog.liquidity as LiquidityRule;
export const LAYOUTS = new Map<string, Layout>(catalog.layouts.map((l) => [l.id, l]));

const r2 = (v: number) => Math.round((v + 1e-9) * 100) / 100;
const r1 = (v: number) => Math.round((v + 1e-9) * 10) / 10;

export function sectionFloors(b: LayoutBuilding): number[] {
  const n = Number(b.sections || 1);
  return b.sectionFloors?.length ? b.sectionFloors.map(Number) : Array(n).fill(Number(b.floors));
}

/** Высоты этажей секции из f этажей (контракт 1.6): этаж 1 — groundFloorHeight; 2-й и последний — edgeFloorHeight, если задан; остальные — floorHeight. */
export function floorHeights(lay: Layout, f: number): number[] {
  const hs = [lay.groundFloorHeight];
  for (let n = 2; n <= f; n++) hs.push(lay.edgeFloorHeight != null && (n === 2 || n === f) ? lay.edgeFloorHeight : lay.floorHeight);
  return hs.slice(0, f);
}
/** Отметки низа этажей секции, длина f + 1. */
export function floorY(lay: Layout, f: number): number[] {
  const ys = [0]; let y = 0;
  for (const h of floorHeights(lay, f)) { y += h; ys.push(r2(y)); }
  return ys;
}
/** Unit.ceiling: квартира — потолок типового или крайнего этажа секции, коммерция — по линии. */
export function unitCeiling(lay: Layout, category: string, floor: number, sectionFloorsN: number, side = 'front'): number | null {
  if (category === 'apartment' && floor === 1 && lay.groundCommercial) return lay.groundCeilings?.back ?? r2(lay.groundFloorHeight - 0.6); // v1.11
  if (category === 'apartment') return lay.edgeCeiling != null && (floor === 2 || floor === sectionFloorsN) ? lay.edgeCeiling : lay.ceiling;
  if (category === 'commercial') return lay.groundCeilings ? lay.groundCeilings[side === 'back' ? 'back' : 'front'] : null;
  return null;
}

export function buildingGeometry(b: LayoutBuilding) {
  const lay = b.layout ? LAYOUTS.get(b.layout) : undefined;
  if (b.kind !== 'residential' || !lay) return null;
  const floors = sectionFloors(b);
  const L = lay.sectionLength * floors.length;
  const h = lay.floorHeight, g = lay.groundFloorHeight;
  const sections: any[] = [], cores: any[] = [], entrances: any[] = [];
  floors.forEach((f, i) => {
    const x0 = -L / 2 + i * lay.sectionLength;
    const fy = floorY(lay, f);
    sections.push({ index: i + 1, x0: r2(x0), x1: r2(x0 + lay.sectionLength), floors: f, height: fy[fy.length - 1], floorY: fy });
    const sp = sectionPlan(lay, b, i, floors.length), c = sp.core; // v1.15: у угловой секции своя лестница и вход из вестибюля
    cores.push({ section: i + 1, x0: r2(x0 + c.x0), x1: r2(x0 + c.x1), z0: c.z0, z1: c.z1 });
    entrances.push({ section: i + 1, side: 'back', from: r2(x0 + sp.entrance.x0), to: r2(x0 + sp.entrance.x1) });
  });
  return {
    layout: lay.id, length: r2(L), depth: lay.depth, floorHeight: h, groundFloorHeight: g, ceiling: lay.ceiling,
    groundCommercial: lay.groundCommercial, corridor: lay.corridor,
    ...(lay.edgeFloorHeight != null ? { edgeFloorHeight: lay.edgeFloorHeight, edgeCeiling: lay.edgeCeiling } : {}),
    sections, cores, entrances,
  };
}

const view = (side: string, corner: boolean) => {
  const base = ({ front: 'на город', back: 'во двор', through: 'на две стороны', start: 'на боковую улицу', end: 'на боковую улицу' } as Record<string, string>)[side];
  return corner ? `угловая, ${base}` : base;
};

function price(lay: Layout, area: number, rooms: number, floor: number, side: string, corner: boolean, terrace = 0) {
  let k = 1 + 0.004 * Math.max(0, floor - 2);
  if (side === 'back' || side === 'through') k *= 1.02;
  if (corner) k *= 1.03;
  area += terrace; // v1.11: терраса — доля цены м² по виду (TERRACE_COEF)
  const by = lay.pricePerM2ByRooms;
  if (by) return r1(area * (by[String(Math.min(rooms, 4))] ?? lay.pricePerM2) * k); // v1.9: цена м² по комнатности
  if (rooms === 0) k *= 1.08;
  return r1(area * lay.pricePerM2 * k);
}

function commercialPrice(lay: Layout, area: number, back: boolean, line?: string | null) {
  if (lay.commercialByLine && line) return r1(area * lay.commercialByLine[back ? 'yard' : line]); // v1.12
  if (lay.commercialPerM2) return r1(area * lay.commercialPerM2 * (back ? 0.85 : 1.0));
  return r1(area * lay.pricePerM2 * (back ? 0.75 : 0.9));
}

/** Нарезка первого этажа секции si (v1.13): вариант — по коду корпуса и номеру секции. */
const groundOf = (lay: Layout, code: string, si: number): Ground[] =>
  lay.groundVariants?.length ? lay.groundVariants[([...code].reduce((s, c) => s + c.charCodeAt(0), 0) + si) % lay.groundVariants.length] : lay.ground;

/** Квартиры и помещения корпуса с шаблоном в порядке номеров (эталон: generate_units). */
export function generateUnits(b: LayoutBuilding): GenUnit[] {
  const lay = LAYOUTS.get(b.layout!)!;
  const geo = buildingGeometry(b)!;
  const floors = sectionFloors(b);
  const ns = floors.length, plans = floors.map((_, i) => sectionPlan(lay, b, i, ns));
  const out: GenUnit[] = [];
  const shift = (i: number) => geo.sections[i].x0;
  if (lay.groundCommercial) {
    let n = 0;
    for (let si = 0; si < floors.length; si++) for (const g of [...groundOf(lay, b.code, si)].sort((a, c) => (a.side === 'back' ? 1 : 0) - (c.side === 'back' ? 1 : 0))) {
      n++;
      const x0 = shift(si) + g.x0, x1 = shift(si) + g.x1;
      const back = g.side === 'back';
      out.push({
        category: 'commercial', number: `${b.code}-К${n}`, floor: 1, idx: n - 1, rooms: 0, area: g.area, section: si + 1, side: g.side, corner: false,
        facade: [{ side: g.side, from: r2(x0), to: r2(x1) }],
        plan: [[r2(x0), g.z0], [r2(x1), g.z0], [r2(x1), g.z1], [r2(x0), g.z1]],
        depth: r2(g.z1 - g.z0), view: back ? 'во двор' : 'на город', purpose: null, price: commercialPrice(lay, g.area, back, b.line),
        ceiling: unitCeiling(lay, 'commercial', 1, floors[si], g.side), terrace: null,
      });
    }
  }
  const top = Math.max(...floors);
  const kinds = kindsOf(b), groundApts = !!lay.groundApartments;
  for (let floor = groundApts || !lay.groundCommercial ? 1 : 2; floor <= top; floor++) {
    let n = 0;
    floors.forEach((f, si) => {
      if (floor > f) return;
      for (const sl of orderSlots(floor === 1 && groundApts ? plans[si].ground : plans[si].slots)) { // v1.11: на первом этаже со двора — квартиры, с улицы — коммерция
        n++;
        const x0 = shift(si) + sl.x0, x1 = shift(si) + sl.x1;
        const corner = cornerOf(sl, b, si, ns), toret = sl.side === 'start' || sl.side === 'end';
        const spans: Span[] = [];
        if (sl.side === 'front' || sl.side === 'through') spans.push({ side: 'front', from: r2(x0), to: r2(x1) });
        if (sl.side === 'back' || sl.side === 'through') spans.push({ side: 'back', from: r2(x0), to: r2(x1) });
        let { z0, z1, area, depth } = sl;
        if (toret) spans.push({ side: sl.side, from: z0, to: z1 }); // v1.15: квартира угловой секции, окна только на торец
        const key = `${floor}${String(n).padStart(2, '0')}`, kind = toret ? undefined : kinds.get(key);
        const ter = kind ? terraceFor(kind, sl.side, x0, x1, lay.depth) : null;
        if (kind === 'setback') {
          if (sl.side === 'back') z0 = z0 + ter!.depth; else z1 = z1 - ter!.depth;
          z0 = Math.round(z0 * 100) / 100; z1 = Math.round(z1 * 100) / 100;
          depth = r2(z1 - z0); area = r1((x1 - x0) * depth * 0.94);
        }
        if (corner) spans.push({ side: corner, from: z0, to: z1 });
        out.push({
          category: 'apartment', number: `${b.code}-${key}`, floor, idx: n - 1, rooms: sl.rooms, area,
          section: si + 1, side: sl.side, corner: !!corner, facade: spans,
          plan: [[r2(x0), z0], [r2(x1), z0], [r2(x1), z1], [r2(x0), z1]],
          depth, view: view(sl.side, !!corner), purpose: null, price: firstPrice(b, price(lay, area, sl.rooms, floor, sl.side, !!corner, ter ? TERRACE_COEF[ter.kind] * ter.area : 0), area, floor, n - 1),
          ceiling: unitCeiling(lay, 'apartment', floor, f, sl.side), terrace: ter,
        });
      }
    });
  }
  return out;
}

export const MATERIALS = ['glass', 'clinker', 'stone', 'brick', 'concrete', 'acp', 'granite', 'plaster'];
const bad = (m: string): never => { throw new HttpError(422, 'validation', m); };

function normalizeFinishes(b: any): string[] {
  const f = b.finishes;
  if (f == null) return defaultFinishes(b.kind);
  if (!Array.isArray(f) || f.some((x) => !FINISH_IDS.includes(x))) bad('finishes: известные id отделок');
  if (new Set(f).size !== f.length) bad('finishes: без повторов');
  if (b.kind === 'parking' && f.length) bad('У паркинга нет отделок');
  return f;
}

/** Building.terraces (v1.11): квартира есть, вид подходит этажу. strict = false — неподходящие отбрасываются. */
export function normalizeTerraces(b: any, strict = true): TerraceIn[] {
  const t = b.terraces ?? [];
  if (!Array.isArray(t) || t.some((x: any) => !x || typeof x.unit !== 'string' || typeof x.kind !== 'string')) bad('terraces: [{unit, kind}]');
  if (!t.length) return [];
  if (b.kind !== 'residential' || !b.layout) { if (strict) bad('terraces допустимы только у жилого корпуса с layout'); return []; }
  return cleanTerraces(t, generateUnits({ ...b, terraces: null }), sectionFloors(b), strict ? bad : null);
}

/** Проверка и нормализация полей корпуса (создание, изменение, импорт). generated — подземный паркинг с w и d (места и perFloor считает сервер). */
export function normalizeBuilding(b: any, strictTerraces = true) {
  const layout: string | null = b.layout ?? null;
  const finishes = normalizeFinishes(b);
  if (b.material != null && !MATERIALS.includes(b.material)) bad('material: из перечня контракта');
  if (b.groundMaterial != null && !MATERIALS.includes(b.groundMaterial)) bad('groundMaterial: из перечня контракта');
  if (b.finishMix != null && !(typeof b.finishMix === 'number' && b.finishMix >= 0 && b.finishMix <= 1)) bad('finishMix: 0..1');
  if (b.storageBays != null) {
    if (!(Number.isInteger(b.storageBays) && b.storageBays >= 0 && b.storageBays <= 60)) bad('storageBays: 0..60');
  }
  const sb = (b.kind === 'parking' && b.ptype === 'underground' ? (b.storageBays ?? null) : null) as number | null;
  if (b.phase != null && !(typeof b.phase === 'string' && b.phase.length <= 8 && /^[A-Z0-9]+$/.test(b.phase))) bad('phase: ^[A-Z0-9]+$, до 8 символов');
  if (b.line != null && (!LINES.includes(b.line) || b.kind !== 'residential')) bad('line: first | alley | inner у жилого корпуса');
  const vs = b.views ?? [];
  if (!Array.isArray(vs) || vs.length > 100 || vs.some((v: any) => !v || !VIEW_SIDES.includes(v.side) || !VIEW_KINDS.includes(v.kind) || !Number.isInteger(v.floorMin) || v.floorMin < 1 || (v.section != null && !(Number.isInteger(v.section) && v.section >= 1)))) bad('views: [{side, kind, floorMin, section}]');
  const views: ViewIn[] = b.kind === 'residential' && b.layout ? vs.map((v: any) => ({ side: v.side, kind: v.kind, floorMin: v.floorMin, section: v.section ?? null })) : [];
  const je = jointsError({ joints: b.joints, kind: b.kind }, layout ? LAYOUTS.get(layout) : undefined, b.sections ?? 1);
  if (je) bad(je);
  const jt = jointsOf(b), joints: Joints = jt.start || jt.end ? jt : null; // v1.15
  const gm = { views, joints, line: (b.line ?? null) as string | null, phase: (b.phase ?? null) as string | null, storageBays: sb, groundMaterial: (b.groundMaterial ?? null) as string | null, finishMix: (b.finishMix ?? null) as number | null };
  const hasW = b.w != null, hasD = b.d != null;
  if (hasW || hasD) {
    if (b.kind !== 'parking' || b.ptype !== 'underground') bad('w и d допустимы только для подземного паркинга');
    if (!hasW || !hasD) bad('w и d задаются вместе');
    for (const v of [b.w, b.d]) if (typeof v !== 'number' || !(v >= 20 && v <= 300)) bad('w и d: 20..300 м');
    if (layout) bad('layout не бывает у паркинга');
    if (!Number.isInteger(b.floors) || b.floors < 1 || b.floors > 3) bad('Уровней подземного паркинга: 1..3');
    if (b.rampSide != null && b.rampSide !== 'start' && b.rampSide !== 'end') bad('rampSide: start | end');
    return { layout: null, sections: 1, sectionFloors: null as number[] | null, floors: b.floors as number, perFloor: 0, ...gm, terraces: [] as TerraceIn[], finishes,
      w: b.w as number | null, d: b.d as number | null, rampSide: (b.rampSide ?? 'end') as string | null, rampAt: (b.rampAt ?? 0) as number | null, generated: true };
  }
  const base = { ...gm, terraces: [] as TerraceIn[], finishes, w: null as number | null, d: null as number | null, rampSide: null as string | null, rampAt: null as number | null, generated: false };
  if (!layout) {
    if (!Number.isInteger(b.perFloor) || b.perFloor < 1 || b.perFloor > 60) bad('perFloor обязателен для корпуса без layout (1..60)');
    return { layout: null, sections: 1, sectionFloors: null as number[] | null, floors: b.floors as number, perFloor: b.perFloor as number, ...base };
  }
  const lay = LAYOUTS.get(layout);
  if (!lay) bad(`Неизвестный layout: ${layout}`);
  if (b.kind !== 'residential') bad('layout допустим только для жилого корпуса');
  const sections = b.sections ?? 1;
  if (!Number.isInteger(sections) || sections < 1 || sections > 12) bad('sections: 1..12');
  let sf: number[] | null = null, floors = b.floors as number;
  if (b.sectionFloors != null) {
    sf = b.sectionFloors;
    if (!Array.isArray(sf) || sf.length !== sections) bad('Длина sectionFloors должна совпадать с sections');
    if (sf!.some((x) => !Number.isInteger(x) || x < 1 || x > 60)) bad('Этажность секции: 1..60');
    floors = Math.max(...sf!);
  }
  return { layout, sections, sectionFloors: sf, floors, perFloor: sections * lay!.perFloor, ...base,
    terraces: normalizeTerraces({ ...b, sections, sectionFloors: sf, floors, finishes }, strictTerraces) };
}

export type Keep = { id?: string; status?: string; price?: number; purpose?: string | null; mortgageOverride?: string[] | null; quotas?: string[] };

/** Строки units корпуса с шаблоном. keep — правки по номеру: сохраняются id, status, price, purpose, mortgageOverride. */
export function layoutUnitRows(b: LayoutBuilding & { id: string; complexId: string }, keep: Map<string, Keep>, newId: (p: string) => string, computeMortgage: (u: any) => string[]) {
  return generateUnits(b).map((g) => {
    const k = keep.get(g.number);
    const row = {
      id: k?.id ?? newId('u'), complexId: b.complexId, buildingId: b.id, category: g.category, number: g.number, floor: g.floor, idx: g.idx,
      rooms: g.rooms, area: g.area, price: typeof k?.price === 'number' ? k.price : g.price, status: k?.status ?? 'free', view: g.view,
      purpose: k?.purpose ?? g.purpose, mortgageOverride: k?.mortgageOverride ?? null, quotas: k?.quotas ?? ([] as string[]),
      section: g.section, side: g.side, corner: g.corner, facade: g.facade, plan: g.plan, depth: g.depth,
    };
    return { ...row, mortgage: row.mortgageOverride ?? computeMortgage(row) };
  });
}
