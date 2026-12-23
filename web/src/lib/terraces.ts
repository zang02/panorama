/* Террасы квартир (контракт 1.11): названия и геометрия — общий модуль frontend-proto/js/shared/terraces.js. */
import type { Unit } from '../api/client';
import '@shared/terraces.js';

export type TerraceKind = NonNullable<Unit['terrace']>['kind'];
export const TERRACE_KINDS: TerraceKind[] = ['garden', 'setback', 'roof', 'cantilever'];
export type TerraceTex = 'garden-grass' | 'terrace-wood' | 'paving-cobble' | 'hedge-leaves';
export const TERRACE_TEX: TerraceTex[] = ['garden-grass', 'terrace-wood', 'paving-cobble', 'hedge-leaves'];
export interface TerraceBox { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number; c?: number; tex?: TerraceTex; glass?: boolean }
export interface Strip { x0: number; x1: number; front: number; back: number }
interface Api {
  NAME: Record<TerraceKind, string>;
  SHORT: Record<TerraceKind, string>;
  /** Цвет набора без текстуры. */
  TEX_REF: Record<TerraceTex, number>;
  boxes(t: NonNullable<Unit['terrace']>, o: { side?: string | null; y: number; seed: string; lod?: boolean }): TerraceBox[];
  strips(sec: { index: number; x0: number; x1: number; floors: number }, units: Unit[]): Strip[];
}
export const terraces = (): Api => (globalThis as unknown as { ZHK3D: { terraces: Api } }).ZHK3D.terraces;
