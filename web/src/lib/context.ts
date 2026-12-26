/* Детерминированное городское окружение ЖК: кольцо кварталов вокруг площадки в стиле «макет».
   Расстановка зависит только от id ЖК и границ застройки, поэтому не «прыгает» при перезагрузке. */
import { geoOf, rotY, siteBounds, type Footprint } from './layout';
import { ZHK3D } from './zhk3d';
import type { Building, EnvObject } from '../api/client';

export type ContextTier = 'near' | 'tower' | 'far';

export interface ContextItem {
  id: string;
  model: string;
  tier: ContextTier;
  x: number;
  z: number;
  /** Поворот вокруг Y в радианах: фасад (+Z модели) смотрит к площадке, кратно 90°. */
  rot: number;
}

export interface ContextCatalog {
  near: string[];
  towers: string[];
  far: string[];
}

export interface Streets {
  roadX: number;
  roadZ: number;
  /** Оси улиц: вертикальные (x = const) и горизонтальные (z = const). У ЖК с секциями — кольцо вокруг квартала. */
  roads: { xs: number[]; zs: number[] };
  lawn: { cx: number; cz: number; w: number; d: number };
}

/** Улицы и газон площадки по границам застройки (для демо-ЖК совпадают с раскладкой прототипа). */
export const STREET_GAP = 14;

/** Район: внешняя улица — внутренний край в 17,5 м от фасадов (газон 12 + тротуар 3 + обочина 2,5), ось на 7,5 м дальше. */
export const DISTRICT_GAP = 25;
export const streetGap = (district: boolean) => (district ? DISTRICT_GAP : STREET_GAP);
/** Насколько улицы продолжаются за корпуса, м: у района и у одиночного ЖК с городом вокруг. */
export const STREET_TAIL = { district: 60, city: 110 };

export function siteStreets(buildings: Building[], env: EnvObject[], extra: Building[] = []): Streets & { bounds: ReturnType<typeof siteBounds>; quarter: ReturnType<typeof siteBounds> } {
  if (buildings.some((x) => geoOf(x))) {
    // квартал по корпусам (в районе — по корпусам всех его ЖК), улицы — кольцом на расстоянии gap от них; район (env) может быть и за улицами
    const gap = extra.length ? DISTRICT_GAP : STREET_GAP;
    const q = siteBounds(extra.length ? [...buildings, ...extra] : buildings, []);
    const xs = [q.minX - gap, q.maxX + gap];
    const zs = [q.minZ - gap, q.maxZ + gap];
    const lawn = { cx: q.cx, cz: q.cz, w: q.maxX - q.minX + 2 * gap - 9, d: q.maxZ - q.minZ + 2 * gap - 9 };
    return { bounds: q, quarter: q, roadX: xs[0], roadZ: zs[1], roads: { xs, zs }, lawn };
  }
  const b = siteBounds(buildings, env);
  const w = Math.max(50, b.maxX - b.minX + 4);
  const d = Math.max(46, b.maxZ - b.minZ + 4);
  return { bounds: b, quarter: b, roadX: b.minX - 7, roadZ: b.maxZ + 7, roads: { xs: [b.minX - 7], zs: [b.maxZ + 7] }, lawn: { cx: b.cx, cz: b.cz, w, d } };
}

function mulberry(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seedOf(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

const PITCH = 26;

/** Попадает ли здание контекста (круг радиусом r) в габарит объекта района с запасом margin. */
function hitsEnv(x: number, z: number, r: number, margin: number, env: EnvObject[], catalog: unknown): boolean {
  return env.some((e) => {
    const fp = ZHK3D ? ZHK3D.footprint(e, catalog) : { w: e.w ?? 20, d: e.d ?? 20 };
    const [lx, lz] = rotY(x - e.x, z - e.z, -(e.rot ?? 0));
    return Math.abs(lx) < fp.w / 2 + margin + r && Math.abs(lz) < fp.d / 2 + margin + r;
  });
}

export function contextRing(complexId: string, buildings: Building[], env: EnvObject[], cat: ContextCatalog, envCatalog: unknown = null, extra: Building[] = []): ContextItem[] {
  if (!cat.near.length) return [];
  const rand = mulberry(seedOf(complexId));
  const { bounds, roadX, roadZ, roads, quarter } = siteStreets(buildings, env, extra);
  const district = extra.length > 0;
  const sectional = buildings.some((x) => geoOf(x));
  const r0 = bounds.radius + 24;
  const items: ContextItem[] = [];
  const N = Math.ceil((r0 + 170) / PITCH) + 1;
  for (let i = -N; i <= N; i++) {
    for (let j = -N; j <= N; j++) {
      // узлы решётки лежат по обе стороны улиц площадки, поэтому улицы остаются свободными
      const x = roadX + PITCH / 2 + i * PITCH + (rand() - 0.5) * 3;
      const z = roadZ + PITCH / 2 + j * PITCH + (rand() - 0.5) * 3;
      const roll = rand();
      const pick = rand();
      const turn = rand();
      const dist = Math.hypot(x - bounds.cx, z - bounds.cz);
      if (sectional) {
        // за кварталом: вне кольца улиц с тротуарами, подальше от улиц и объектов района
        const m = (district ? DISTRICT_GAP : STREET_GAP) + 14;
        if (x > quarter.minX - m && x < quarter.maxX + m && z > quarter.minZ - m && z < quarter.maxZ + m) continue;
        if (roads.xs.some((r) => Math.abs(x - r) < 16) || roads.zs.some((r) => Math.abs(z - r) < 16)) continue;
        // район вытянут: кольцо — полоса вдоль его границы (расстояние от прямоугольника, а не от центра)
        const out = Math.max(quarter.minX - x, x - quarter.maxX, quarter.minZ - z, z - quarter.maxZ);
        if (district ? out > m + 110 : dist > r0 + 170) continue;
      } else {
        if (dist < r0 || dist > r0 + 170) continue;
        if (x > bounds.minX - 14 && x < bounds.maxX + 14 && z > bounds.minZ - 14 && z < bounds.maxZ + 14) continue;
      }
      // объекты района (+6 м запас) свободны от контекста; при нехватке места контекста просто меньше
      if (hitsEnv(x, z, 9, 6, env, envCatalog)) continue;
      const ring = district ? Math.max(quarter.minX - x, x - quarter.maxX, quarter.minZ - z, z - quarter.maxZ) - (DISTRICT_GAP + 14) : dist - r0;
      let tier: ContextTier = ring < 44 ? 'near' : ring < 76 ? (roll < 0.45 ? 'tower' : 'near') : 'far';
      if (tier === 'near' && roll > 0.82) continue;
      if (tier === 'far' && roll > 0.9) continue;
      if (tier === 'tower' && !cat.towers.length) tier = 'near';
      const list = tier === 'near' ? cat.near : tier === 'tower' ? cat.towers : cat.far;
      if (!list.length) continue;
      const model = list[Math.floor(pick * list.length) % list.length];
      const face = Math.atan2(bounds.cx - x, bounds.cz - z);
      const rot = Math.round(face / (Math.PI / 2)) * (Math.PI / 2) + (turn < 0.12 ? Math.PI / 2 : 0);
      items.push({ id: `${i}:${j}`, model, tier, x, z, rot });
    }
  }
  return items;
}

/** Пересекаются ли два ориентированных прямоугольника в плане (грубо, по кругам) — для проверки раскладки. */
export function overlapsFootprint(x: number, z: number, r: number, fps: Footprint[]): boolean {
  return fps.some((f) => Math.hypot(x - f.cx, z - f.cz) < r + Math.hypot(f.hw, f.hd));
}
