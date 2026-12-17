/* Доступ к общему модулю объектов района ZHK3D (frontend-proto/js/shared/env3d.js, подключён побочным импортом). */
import type { Group } from 'three';
import '@shared/env3d.js';

export interface CarPlacement {
  model: string;
  x: number;
  z: number;
  /** Градусы вокруг Y; нос модели смотрит в +Z при 0. */
  rot: number;
}
export interface Zhk3dApi {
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
