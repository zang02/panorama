/* Детерминированное городское окружение ЖК: кольцо кварталов вокруг площадки в стиле «макет».
   Расстановка зависит только от id ЖК и границ застройки, поэтому не «прыгает» при перезагрузке. */
import { siteBounds, type Footprint } from './layout';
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
  lawn: { cx: number; cz: number; w: number; d: number };
}

/** Улицы и газон площадки по границам застройки (для демо-ЖК совпадают с раскладкой прототипа). */
export function siteStreets(buildings: Building[], env: EnvObject[]): Streets & { bounds: ReturnType<typeof siteBounds> } {
  const b = siteBounds(buildings, env);
  const w = Math.max(50, b.maxX - b.minX + 4);
  const d = Math.max(46, b.maxZ - b.minZ + 4);
  return { bounds: b, roadX: b.minX - 7, roadZ: b.maxZ + 7, lawn: { cx: b.cx, cz: b.cz, w, d } };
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

export function contextRing(complexId: string, buildings: Building[], env: EnvObject[], cat: ContextCatalog): ContextItem[] {
  if (!cat.near.length) return [];
  const rand = mulberry(seedOf(complexId));
  const { bounds, roadX, roadZ } = siteStreets(buildings, env);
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
      if (dist < r0 || dist > r0 + 170) continue;
      if (x > bounds.minX - 14 && x < bounds.maxX + 14 && z > bounds.minZ - 14 && z < bounds.maxZ + 14) continue;
      let tier: ContextTier = dist < r0 + 44 ? 'near' : dist < r0 + 76 ? (roll < 0.45 ? 'tower' : 'near') : 'far';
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
