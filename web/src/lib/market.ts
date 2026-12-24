/* Линия коммерции, кухня-студия, ликвидность (контракт 1.12–1.13): названия — общий модуль frontend-proto/js/shared/market.js, значения считает сервер. */
import type { Unit } from '../api/client';
import '@shared/market.js';

export type UnitLine = NonNullable<Unit['line']>;
export const UNIT_LINES: UnitLine[] = ['first', 'alley', 'inner', 'yard'];
export type Kitchen = NonNullable<Unit['kitchen']>;
export const KITCHENS: Kitchen[] = ['studio', 'separate'];
export type LiquidKind = 'apartment' | 'commercial';
export type Sight = 'mountains' | 'lake' | 'landmark' | 'city' | 'park';
export const SIGHTS: Sight[] = ['mountains', 'lake', 'landmark', 'city', 'park'];
interface Api {
  LINE: Record<UnitLine, string>;
  KITCHEN: Record<Kitchen, string>;
  VIEW: Record<Sight, string>;
  FOOT: Record<UnitLine, [string, string]>;
  why(u: Unit): string;
  viewsText(u: Unit): string;
  parkingText(u: Unit, b: unknown, env: unknown[], catalog: unknown): string;
}
export const market = (): Api => (globalThis as unknown as { ZHK3D: { market: Api } }).ZHK3D.market;
