/* Доступ к общему модулю объектов района ZHK3D (frontend-proto/js/shared/env3d.js, подключён побочным импортом). */
import type { Group } from 'three';
import '@shared/env3d.js';
import '@shared/car-assets.js';
import '@shared/traffic.js';
import '@shared/mountains.js';
import '@shared/pins.js';

export interface CarPlacement {
  model: string;
  x: number;
  z: number;
  /** Градусы вокруг Y; нос модели смотрит в +Z при 0. */
  rot: number;
}
export interface TrafficSim {
  group: Group;
  update(dt: number): void;
  setHeat(v: boolean): void;
  setMoving(v: boolean): void;
  dispose(): void;
  stats: { cars: number; people: number; fronts: number; byLine: Record<string, number> };
}
export type FootLine = 'first' | 'alley' | 'inner' | 'yard';
export interface PinItem { id: string; building: string; n: number; x: number; y: number; z: number }
export interface Zhk3dApi {
  lakeLoop(env: unknown, catalog: unknown): [number, number][];
  guestSpots(env: unknown, catalog: unknown): number;
  /** v1.13: движение у ЖК (машины и пешеходы), горы на горизонте, метки подходящих вариантов. */
  traffic: { LEVEL: Record<FootLine, { id: string; name: string; people: number; color: number }>; build(three: typeof import('three'), opts: Record<string, unknown>): TrafficSim };
  mountains: {
    has(geo: unknown): boolean;
    build(three: typeof import('three'), opts: Record<string, unknown>): import('three').Mesh;
    view(geo: unknown, box: { cx: number; cz: number; R: number; maxH: number }): { pos: [number, number, number]; target: [number, number, number] };
  };
  pins: {
    MAX: number;
    build(three: typeof import('three'), list: { id: string; building: string; x: number; y: number; z: number; color: string; free: boolean }[], tops: Record<string, [number, number, number]>): Group;
    pickRay(three: typeof import('three'), g: Group, ray: import('three').Ray, rad: number): PinItem | null;
    dispose(g: Group): void;
  };
  buildEnv(three: typeof import('three'), env: unknown, catalog: unknown, opts?: unknown): Group;
  buildPorch?(three: typeof import('three'), porch: unknown, opts?: { rampDir?: -1 | 1; doorW?: number; canopyY?: number }): Group;
  footprint(env: unknown, catalog: unknown): { w: number; d: number };
  resolve(env: unknown, catalog: unknown): { w: number; d: number; floors?: number | null; floorHeight: number; h?: number | null };
  handles(type: string): boolean;
  /** v1.7: упрощённые корпуса соседей (все корпуса ЖК — Group из ≤ 2 мешей в мировых координатах). */
  massingMany?(three: typeof import('three'), buildings: unknown[], opts?: { y0?: number }): Group;
  envCars(env: unknown, catalog: unknown, carCatalog: unknown): CarPlacement[];
  streetCars(
    streets: { x0: number; x1: number; z0: number; z1: number; dir: 'x' | 'z' }[],
    seed: number,
    carCatalog: unknown,
    opts?: { max?: number; density?: number; avoid?: { x: number; z: number; r: number }[] },
  ): CarPlacement[];
}

export const ZHK3D = (globalThis as unknown as { ZHK3D: Zhk3dApi }).ZHK3D;
