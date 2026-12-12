/* Геометрия ЖК — перенос из прототипа (frontend-proto: js/core/constants.js, js/scene/engine.js,
   js/buildings/residential.js, js/parking/*.js). Метры, Y вверх (three.js).
   Раскладка ячеек квартир по фасаду (floor/idx) совпадает с прототипом 1-в-1: по ней сервис рендера
   считает полигоны квартир на кадрах облёта, а витрина — ячейки 3D, план этажа и точки обзора. */
import type { Building, EnvObject, Unit } from '../api/client';

export const GFH = 3.4; // высота первого (коммерческого) этажа
export const FH = 3.0; // высота типового этажа
export const SLOT = 5.2; // шаг ячейки квартиры по фасаду
export const PIVOT_Y = 0.2; // отметка, на которой стоит корпус
export const PARKING_LEVEL_H = { above: 1.7, underground: 2.2 } as const;

export type Frame = Building['frame'];
export type MaterialKey = Building['material'];
export type ParkingType = NonNullable<Building['ptype']>;
export type EnvType = EnvObject['type'];
export type Vec3 = [number, number, number];

export const FRAMES: Record<Frame, { name: string; w: number; d: number }> = {
  tower: { name: 'Башня', w: 0.78, d: 0.85 },
  slab: { name: 'Пластина', w: 1.3, d: 0.78 },
  terraced: { name: 'Террасный', w: 1.08, d: 0.92 },
  lshape: { name: 'Г-образный', w: 1.2, d: 0.9 },
};

/** Материалы фасада: цвета как в прототипе (core — стена, trim — обрамление, glass — остекление). */
export const MATERIALS: Record<MaterialKey, { name: string; core: number; trim: number; glass: number; rough: number; metal: number }> = {
  glass: { name: 'Стекло и графит', core: 0x3a4455, trim: 0x1e2636, glass: 0x9ad8f0, rough: 0.4, metal: 0.3 },
  clinker: { name: 'Клинкер и бронза', core: 0x9a4a2f, trim: 0x3b1d12, glass: 0xdfe9ec, rough: 0.82, metal: 0.05 },
  stone: { name: 'Светлый камень', core: 0xc9c1b2, trim: 0x7a6f5d, glass: 0xdfeaf0, rough: 0.62, metal: 0.06 },
  brick: { name: 'Красный кирпич', core: 0xa9553c, trim: 0x5a2d22, glass: 0xe7eef0, rough: 0.86, metal: 0.03 },
  concrete: { name: 'Бетон и дерево', core: 0x9a9a92, trim: 0x7a5230, glass: 0xcfe3ea, rough: 0.7, metal: 0.05 },
};

export const PARKING_TYPES: Record<ParkingType, { name: string }> = {
  above: { name: 'Надземный' },
  underground: { name: 'Подземный' },
  guest: { name: 'Гостевой' },
};

/** Объекты района: подписи и габариты процедурных моделей (как ENV_TYPES прототипа). */
export const ENV_TYPES: Record<EnvType, { name: string; color: number; h: number; w: number; d: number }> = {
  hospital: { name: 'Больница', color: 0xef4444, h: 8, w: 6, d: 5 },
  school: { name: 'Школа', color: 0x3b82f6, h: 5, w: 7, d: 5 },
  shop: { name: 'Магазин', color: 0x8b5cf6, h: 4, w: 7, d: 6 },
  house: { name: 'Жилой дом', color: 0x94a3b8, h: 11, w: 4, d: 4 },
  stop: { name: 'Остановка', color: 0xf59e0b, h: 2.6, w: 3.2, d: 1.4 },
  park: { name: 'Сквер', color: 0x22c55e, h: 4, w: 8, d: 8 },
  courtyard: { name: 'Двор', color: 0x16a34a, h: 1, w: 12, d: 10 },
  guard: { name: 'Охрана', color: 0x0ea5e9, h: 2.6, w: 2.4, d: 2.4 },
  playground: { name: 'Детская площадка', color: 0xf97316, h: 1.6, w: 6.8, d: 6.8 },
  installation: { name: 'Инсталляция', color: 0xa855f7, h: 4, w: 2, d: 2 },
};

/** Габариты корпуса как в прототипе (Scene._dims): ширина bw по X, глубина bd по Z. */
export function dims(b: Pick<Building, 'frame' | 'perFloor'>) {
  const f = FRAMES[b.frame] ?? FRAMES.slab;
  const base = b.perFloor * SLOT + 1.4;
  return { slot: SLOT, bw: base * f.w, bd: 8 * f.d };
}

/** Ширина корпуса для оболочки: у узких каркасов ячейки не должны свисать за стену. */
export function shellWidth(b: Pick<Building, 'frame' | 'perFloor'>) {
  return Math.max(dims(b).bw, b.perFloor * SLOT + 0.6);
}

export const residentialHeight = (b: Pick<Building, 'floors'>) => GFH + (b.floors - 1) * FH;

export function buildingTop(b: Building): number {
  if (b.kind !== 'parking') return residentialHeight(b);
  const pt = b.ptype ?? 'above';
  if (pt === 'underground') return 2.6;
  if (pt === 'guest') return 2.4;
  return b.floors * PARKING_LEVEL_H.above + 0.5;
}

/** Террасный каркас: с какого этажа фасад отступает и на сколько. */
export const setbackFrom = (b: Pick<Building, 'floors'>) => Math.ceil(b.floors * 0.6);
export function shrinkAt(b: Pick<Building, 'frame' | 'floors'>, floor: number): number {
  if (b.frame !== 'terraced') return 0;
  const s = setbackFrom(b);
  return floor > s ? (floor - s) * 0.5 : 0;
}

/** Низ этажа и его высота в координатах корпуса (pivot на отметке PIVOT_Y). */
export function floorBand(floor: number): { y0: number; h: number; yc: number } {
  if (floor <= 1) return { y0: 0.3, h: GFH, yc: 0.3 + GFH / 2 };
  const y0 = 0.3 + GFH + (floor - 2) * FH;
  return { y0, h: FH, yc: y0 + FH / 2 };
}

/** Ячейка объекта на фасаде (локальные координаты корпуса). win* — окно-хитбокс, по нему считаются полигоны рендера. */
export interface Cell {
  x: number;
  y: number;
  z: number;
  uw: number;
  uh: number;
  isComm: boolean;
  shrink: number;
  winW: number;
  winH: number;
  winD: number;
  winZ: number;
}

export function residentialCell(b: Building, u: Pick<Unit, 'category' | 'floor' | 'idx'>): Cell {
  const isComm = u.category === 'commercial';
  const fl = isComm ? GFH : FH;
  const shrink = shrinkAt(b, u.floor);
  const uw = SLOT - 0.5 - shrink * 0.3;
  const uh = fl - 0.5;
  const x = -(b.perFloor * SLOT) / 2 + SLOT / 2 + u.idx * SLOT;
  const y = 0.3 + (isComm ? GFH / 2 : GFH + (u.floor - 2) * FH + FH / 2);
  const z = dims(b).bd / 2 - shrink;
  return { x, y, z, uw, uh, isComm, shrink, winW: uw * 0.9, winH: uh * (isComm ? 0.82 : 0.62), winD: 0.5, winZ: z + 0.02 };
}

/** Паркинги: габариты и места (как js/parking/*.js прототипа). */
export function parkingDims(b: Building): { w: number; d: number; type: ParkingType } {
  const n = b.perFloor;
  const type = b.ptype ?? 'above';
  if (type === 'underground') return { w: n * 2.6 + 3, d: 8, type };
  if (type === 'guest') return { w: n * 2.8 + 3, d: 8, type };
  return { w: n * 2.6 + 2, d: 7, type };
}

export interface ParkingCell {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
}

export function parkingCell(b: Building, u: Pick<Unit, 'floor' | 'idx'>): ParkingCell {
  const n = Math.max(1, b.perFloor);
  const { w, type } = parkingDims(b);
  const i = u.idx % n;
  if (type === 'underground') {
    return { x: -(w - 2) / 2 + i * 2.6 + 1.3, y: -0.8 - (u.floor - 1) * PARKING_LEVEL_H.underground, z: -1, w: 2.2, h: 0.6, d: 4.2 };
  }
  if (type === 'guest') return { x: -(w - 2) / 2 + i * 2.8 + 1.2, y: 0.4, z: -1, w: 2.2, h: 0.5, d: 4.3 };
  const lh = PARKING_LEVEL_H.above;
  return { x: -(w - 2) / 2 + i * 2.6 + 1.3, y: 0.2 + (u.floor - 1) * lh + lh * 0.55, z: 7 / 2 + 0.08, w: 2.1, h: 0.7, d: 0.3 };
}

/** Поворот вокруг Y на deg градусов, как Object3D.rotation.y в three.js. */
export function rotY(x: number, z: number, deg: number): [number, number] {
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [x * c + z * s, -x * s + z * c];
}

/** Локальная точка корпуса → мировые координаты. */
export function toWorld(b: Pick<Building, 'x' | 'z' | 'rot'>, p: Vec3): Vec3 {
  const [rx, rz] = rotY(p[0], p[2], b.rot ?? 0);
  return [b.x + rx, PIVOT_Y + p[1], b.z + rz];
}

/** Нормаль фасада с квартирами (+Z корпуса) в мировых координатах. */
export function facadeNormal(b: Pick<Building, 'rot'>): Vec3 {
  const [nx, nz] = rotY(0, 1, b.rot ?? 0);
  return [nx, 0, nz];
}

/** Центр ячейки объекта в мировых координатах и нормаль её фасада. */
export function unitAnchor(b: Building, u: Unit): { pos: Vec3; normal: Vec3 } {
  if (b.kind === 'parking') {
    const c = parkingCell(b, u);
    const { type } = parkingDims(b);
    const normal: Vec3 = type === 'above' ? facadeNormal(b) : [0, 1, 0];
    return { pos: toWorld(b, [c.x, c.y, c.z]), normal };
  }
  const c = residentialCell(b, u);
  return { pos: toWorld(b, [c.x, c.y, c.z + 0.27]), normal: facadeNormal(b) };
}

/** Ориентированный прямоугольник в плане (для расстановки контекста и проверки пересечений). */
export interface Footprint {
  cx: number;
  cz: number;
  hw: number;
  hd: number;
  rot: number;
}

export function buildingFootprints(b: Building): Footprint[] {
  if (b.kind === 'parking') {
    const { w, d } = parkingDims(b);
    return [{ cx: b.x, cz: b.z, hw: w / 2 + 2, hd: d / 2 + 4, rot: b.rot ?? 0 }];
  }
  const { bd } = dims(b);
  const w = shellWidth(b);
  const out: Footprint[] = [{ cx: b.x, cz: b.z, hw: w / 2 + 1.5, hd: bd / 2 + 2, rot: b.rot ?? 0 }];
  if (b.frame === 'lshape') {
    const wing = lshapeWing(b);
    const [wx, wz] = rotY(wing.x, wing.z, b.rot ?? 0);
    out.push({ cx: b.x + wx, cz: b.z + wz, hw: wing.w / 2 + 1, hd: wing.d / 2 + 1, rot: b.rot ?? 0 });
  }
  return out;
}

/** Крыло Г-образного корпуса: уходит назад (−Z) от левого торца, квартир на нём нет. */
export function lshapeWing(b: Pick<Building, 'frame' | 'perFloor'>) {
  const { bd } = dims(b);
  const w = shellWidth(b);
  const wingW = bd - 0.4;
  const wingD = Math.max(8, w * 0.42);
  return { x: -(w - 0.4) / 2 + wingW / 2, z: -(bd - 0.4) / 2 - wingD / 2 + 0.01, w: wingW, d: wingD };
}

/** Границы застройки ЖК в плане: корпуса и объекты района. */
export function siteBounds(buildings: Building[], env: EnvObject[]) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  const add = (x: number, z: number, r: number) => {
    minX = Math.min(minX, x - r);
    maxX = Math.max(maxX, x + r);
    minZ = Math.min(minZ, z - r);
    maxZ = Math.max(maxZ, z + r);
  };
  for (const b of buildings) for (const f of buildingFootprints(b)) add(f.cx, f.cz, Math.hypot(f.hw, f.hd));
  for (const e of env) add(e.x, e.z, Math.max(ENV_TYPES[e.type]?.w ?? 4, ENV_TYPES[e.type]?.d ?? 4) / 2 + 2);
  if (!Number.isFinite(minX)) return { minX: -25, maxX: 25, minZ: -23, maxZ: 23, cx: 0, cz: 0, radius: 34 };
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;
  return { minX, maxX, minZ, maxZ, cx, cz, radius: Math.hypot(maxX - minX, maxZ - minZ) / 2 };
}

/** Камера облёта как у рендера кадров (variants/b-flyby/render.js): центр, радиус, точка взгляда. */
export function flybyRig(buildings: Building[]) {
  if (!buildings.length) return { cx: 0, cz: 0, R: 52, ty: 6 };
  const cx = buildings.reduce((a, b) => a + b.x, 0) / buildings.length;
  const cz = buildings.reduce((a, b) => a + b.z, 0) / buildings.length;
  const spread = Math.max(8, ...buildings.map((b) => Math.hypot(b.x - cx, b.z - cz) + 8));
  const maxH = Math.max(10, ...buildings.filter((b) => b.kind !== 'parking').map((b) => residentialHeight(b)));
  const R = Math.max(52, spread * 2 + 26, maxH * 1.55 + 12);
  return { cx, cz, R, ty: Math.max(6, maxH * 0.36) };
}

/** Позиция камеры кадра облёта по азимуту и углу места (градусы). */
export function flybyCamera(rig: ReturnType<typeof flybyRig>, azDeg: number, elDeg: number): { pos: Vec3; target: Vec3 } {
  const e = (elDeg * Math.PI) / 180;
  const a = (azDeg * Math.PI) / 180;
  const t: Vec3 = [rig.cx, rig.ty, rig.cz];
  return {
    pos: [t[0] + Math.sin(a) * Math.cos(e) * rig.R, t[1] + Math.sin(e) * rig.R, t[2] + Math.cos(a) * Math.cos(e) * rig.R],
    target: t,
  };
}
