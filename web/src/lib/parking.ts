/* Подземный паркинг (контракт 1.3): уровни, места, подписи, машины. Чистая логика без three.js — тестируется отдельно. */
import type { Building, ParkingGeometry, Unit } from '../api/client';
import { parkingGeoOf } from './layout';
import { formatNumber } from './format';

export type SpotType = 'standard' | 'wide' | 'accessible';

export const SPOT_TYPES: Record<SpotType, { label: string; size: string; short: string }> = {
  standard: { label: 'Стандарт', size: '2,5×5,3', short: 'Станд.' },
  wide: { label: 'Широкое', size: '3,0×5,3', short: 'Широкое' },
  accessible: { label: 'МГН', size: '3,6×5,3', short: 'МГН' },
};

export const MINUS = '−';
/** Подпись уровня: 1 → «−1». */
export const levelLabel = (n: number) => `${MINUS}${n}`;

export interface ParkingSite {
  building: Building;
  geo: ParkingGeometry;
}

/** Подземный паркинг ЖК с геометрией (если несколько — первый). */
export function findParking(buildings: Building[]): ParkingSite | null {
  for (const b of buildings) {
    const geo = parkingGeoOf(b);
    if (geo) return { building: b, geo };
  }
  return null;
}

export const isSpot = (u: Pick<Unit, 'category'>) => u.category === 'parking';

export interface SpotRect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  cx: number;
  cz: number;
  w: number;
  d: number;
}

/** Прямоугольник места в системе паркинга по plan [[x, z] × 4]. */
export function spotRect(u: Pick<Unit, 'plan'>): SpotRect | null {
  const p = u.plan;
  if (!p || p.length < 3) return null;
  const xs = p.map((q) => q[0]);
  const zs = p.map((q) => q[1]);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const z0 = Math.min(...zs);
  const z1 = Math.max(...zs);
  return { x0, x1, z0, z1, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0 };
}

export const spotTypeOf = (u: Pick<Unit, 'spotType'>): SpotType => (u.spotType as SpotType | null | undefined) ?? 'standard';

/** «Стандарт 2,5×5,3» */
export const spotKindText = (u: Pick<Unit, 'spotType'>) => `${SPOT_TYPES[spotTypeOf(u)].label} ${SPOT_TYPES[spotTypeOf(u)].size}`;

/** «до лифта A·2 — 14 м» или null. */
export function nearLiftText(u: Pick<Unit, 'nearLift'>): string | null {
  const n = u.nearLift;
  if (!n) return null;
  return `до лифта ${n.code}·${n.section} — ${formatNumber(Math.round(n.distance), 0)} м`;
}

/** Стабильный хэш строки → 32 бита. */
export function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Окраски машин: приглушённые тона, умножаются на текстуру набора. */
export const CAR_TINTS = ['#ffffff', '#f3b9b0', '#a9c4ee', '#b5d6a8', '#e8d29a', '#c4b5e0', '#9aa3ad', '#2f3a4a'] as const;

/** Модель и окраска машины на месте — по хэшу номера. */
export function carFor(number: string, models: readonly string[]): { model: string; tint: number } {
  const h = hashStr(number);
  return { model: models[h % models.length], tint: (h >>> 8) % CAR_TINTS.length };
}

/** Высота пола уровня (м от земли, отрицательная) по номеру уровня. */
export function floorYOf(geo: ParkingGeometry, level: number): number {
  return geo.levels.find((l) => l.level === level)?.floorY ?? -(geo.cover + geo.levelHeight * level);
}

/** Куда смотрит машина (угол вокруг Y; модель «передом в +Z»): side front — проезд со стороны +z. */
export const carYaw = (u: Pick<Unit, 'side'>) => (u.side === 'back' ? Math.PI : 0);

/** Верхний (ближний к выходу) конец внутренней рампы — тот, что ближе к наружной рампе по z. */
export function innerRampUp(geo: ParkingGeometry, r: ParkingGeometry['innerRamps'][number]): 'z0' | 'z1' {
  const at = (geo.ramp.z0 + geo.ramp.z1) / 2;
  return Math.abs(r.z0 - at) <= Math.abs(r.z1 - at) ? 'z0' : 'z1';
}

/** Многоугольник паркинг + наружная рампа в системе паркинга (для выреза в земле). */
export function trenchPolygon(geo: ParkingGeometry, withBody: boolean): [number, number][] {
  const w = geo.width / 2;
  const d = geo.depth / 2;
  const r = geo.ramp;
  const rect: [number, number][] = [[r.x0, r.z0], [r.x1, r.z0], [r.x1, r.z1], [r.x0, r.z1]];
  if (!withBody) return rect;
  if (r.side === 'end') {
    return [[-w, -d], [w, -d], [w, r.z0], [r.x1, r.z0], [r.x1, r.z1], [w, r.z1], [w, d], [-w, d]];
  }
  return [[-w, -d], [w, -d], [w, d], [-w, d], [-w, r.z1], [r.x0, r.z1], [r.x0, r.z0], [-w, r.z0]];
}

export interface SpotFilter {
  status: 'all' | Unit['status'];
  type: 'all' | SpotType;
  /** Цена «до», млн ₸; null — без ограничения. */
  priceMax: number | null;
  onlyFree: boolean;
}

export const NO_SPOT_FILTER: SpotFilter = { status: 'all', type: 'all', priceMax: null, onlyFree: false };

export function matchSpot(u: Unit, f: SpotFilter): boolean {
  if (f.onlyFree && u.status !== 'free') return false;
  if (f.status !== 'all' && u.status !== f.status) return false;
  if (f.type !== 'all' && spotTypeOf(u) !== f.type) return false;
  if (f.priceMax !== null && u.price > f.priceMax) return false;
  return true;
}
