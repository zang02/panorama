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

/** Подземные паркинги ЖК с геометрией (у очередей — по одному на очередь: PA, PB, …). */
export function findParkings(buildings: Building[]): ParkingSite[] {
  const out: ParkingSite[] = [];
  for (const b of buildings) {
    const geo = parkingGeoOf(b);
    if (geo) out.push({ building: b, geo });
  }
  return out;
}

/** Подземный паркинг ЖК: с заданным id корпуса, иначе первый. */
export function findParking(buildings: Building[], id?: string | null): ParkingSite | null {
  const all = findParkings(buildings);
  return (id ? all.find((s) => s.building.id === id) : undefined) ?? all[0] ?? null;
}

export const isSpot = (u: Pick<Unit, 'category'>) => u.category === 'parking';
/** Кладовая паркинга (контракт 1.5). */
export const isStorage = (u: Pick<Unit, 'category'>) => u.category === 'storage';
/** Объект подземного паркинга: место или кладовая. */
export const isParkingUnit = (u: Pick<Unit, 'category'>) => u.category === 'parking' || u.category === 'storage';
/** Категория фильтра, при которой включается режим «Паркинг». */
export const isParkingCategory = (c: string) => c === 'parking' || c === 'storage';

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

/* ---------- кладовые (1.5) ---------- */

/** Дверь кладовой: на проезд (side=front — сторона +z, back — −z). Возвращает центр двери и сторону. */
export function storageDoor(u: Pick<Unit, 'plan' | 'side'>): { cx: number; z: number; sign: 1 | -1; w: number } | null {
  const r = spotRect(u);
  if (!r) return null;
  const sign = u.side === 'back' ? -1 : 1;
  return { cx: r.cx, z: sign === 1 ? r.z1 : r.z0, sign, w: Math.min(0.9, r.w - 0.8) };
}

/** Короткий номер кладовой для бирки: «P1-К01» → «К01». */
export const storageShort = (number: string) => number.replace(/^.*?-/, '');

/* ---------- полосы движения (1.5) ---------- */

export type Lane = ParkingGeometry['lanes'][number];
export type LaneKind = Lane['kind'];

/** Осевые линии проездов; для ответов без lanes (контракт до 1.5) — по осям aisles. */
export function lanesOf(geo: ParkingGeometry): Lane[] {
  if (geo.lanes?.length) return geo.lanes;
  const out: Lane[] = [];
  for (const l of geo.levels) {
    for (const a of geo.aisles) {
      const alongZ = a.z1 - a.z0 > a.x1 - a.x0;
      const mid = alongZ ? (a.x0 + a.x1) / 2 : (a.z0 + a.z1) / 2;
      out.push({ level: l.level, kind: 'aisle', points: alongZ ? [[mid, a.z0], [mid, a.z1]] : [[a.x0, mid], [a.x1, mid]] });
    }
  }
  return out;
}

export interface LaneArrow { x: number; z: number; dx: number; dz: number; kind: LaneKind }
export interface LaneDash { x: number; z: number; alongZ: boolean; kind: LaneKind }
export interface LaneBand { cx: number; cz: number; w: number; d: number; kind: LaneKind }
export interface LaneMarks { arrows: LaneArrow[]; dashes: LaneDash[]; bands: LaneBand[] }

const inRect = (r: { x0: number; x1: number; z0: number; z1: number }, x: number, z: number) => x > r.x0 + 0.01 && x < r.x1 - 0.01 && z > r.z0 + 0.01 && z < r.z1 - 0.01;

/** Смещение полос от оси: правостороннее движение, две полосы по половине ширины. */
export const LANE_OFFSET = 1.6;

/**
 * Разметка проездов уровня: осевые штрихи и стрелки в обе стороны (правостороннее движение).
 * Участки внутри проёма внутренней рампы пропускаются — там рисуется сама рампа (rampLanes).
 * Звено link подсвечивается полосой на подходе к рампе (на уровне «откуда»).
 */
export function laneMarks(geo: ParkingGeometry, level: number): LaneMarks {
  const arrows: LaneArrow[] = [];
  const dashes: LaneDash[] = [];
  const bands: LaneBand[] = [];
  const ramps = geo.innerRamps.filter((r) => r.from === level || r.to === level);
  const skip = (x: number, z: number) => ramps.some((r) => inRect(r, x, z));
  for (const lane of lanesOf(geo)) {
    if (lane.level !== level) continue;
    const pts = lane.points;
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.5) continue;
      const ux = (bx - ax) / len;
      const uz = (bz - az) / len;
      const alongZ = Math.abs(uz) > Math.abs(ux);
      const mx = (ax + bx) / 2;
      const mz = (az + bz) / 2;
      if (lane.kind === 'link' && !skip(mx, mz)) bands.push({ cx: mx, cz: mz, w: alongZ ? 3 : len, d: alongZ ? len : 3, kind: 'link' });
      const nd = Math.floor(len / 3);
      for (let j = 0; j < nd; j++) {
        const t = ((j + 0.5) * len) / nd;
        const x = ax + ux * t;
        const z = az + uz * t;
        if (!skip(x, z)) dashes.push({ x, z, alongZ, kind: lane.kind });
      }
      const n = Math.max(1, Math.floor(len / 14));
      for (let j = 0; j < n; j++) {
        const t = ((j + 0.5) * len) / n;
        const x = ax + ux * t;
        const z = az + uz * t;
        if (skip(x, z)) continue;
        // правая рука по ходу u в системе «x вправо, z вниз» — (−uz, ux); полоса «вперёд» справа от оси
        const rx = -uz;
        const rz = ux;
        arrows.push({ x: x + rx * LANE_OFFSET, z: z + rz * LANE_OFFSET, dx: ux, dz: uz, kind: lane.kind });
        arrows.push({ x: x - rx * LANE_OFFSET, z: z - rz * LANE_OFFSET, dx: -ux, dz: -uz, kind: lane.kind });
      }
    }
  }
  return { arrows, dashes, bands };
}

/** Описание полос внутренней рампы: верх/низ по z, ось x и положение полос спуска и подъёма. */
export function rampLanes(geo: ParkingGeometry, r: ParkingGeometry['innerRamps'][number]) {
  const upIsZ0 = innerRampUp(geo, r) === 'z0';
  const cx = (r.x0 + r.x1) / 2;
  // направление спуска по z: от верха к низу
  const dir = upIsZ0 ? 1 : -1;
  // правостороннее движение: лицом вдоль +z правая рука — к −x; вдоль −z — к +x
  const downX = cx - dir * LANE_OFFSET * 1.1;
  const upX = cx + dir * LANE_OFFSET * 1.1;
  return { cx, dir, topZ: upIsZ0 ? r.z0 : r.z1, bottomZ: upIsZ0 ? r.z1 : r.z0, downX, upX, width: r.x1 - r.x0, length: r.z1 - r.z0 };
}

/** Подписи звена: «Спуск на −2 уровень» на верхнем уровне, «Подъём на −1 уровень» на нижнем. */
export const rampDownLabel = (to: number) => `Спуск на ${levelLabel(to)} уровень`;
export const rampUpLabel = (from: number) => `Подъём на ${levelLabel(from)} уровень`;
