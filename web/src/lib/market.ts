/* Линия коммерции, кухня-студия, ликвидность (контракт 1.12): названия — общий модуль frontend-proto/js/shared/market.js, значения считает сервер. */
import type { Unit } from '../api/client';
import '@shared/market.js';

export type UnitLine = NonNullable<Unit['line']>;
export const UNIT_LINES: UnitLine[] = ['first', 'alley', 'inner', 'yard'];
export type Kitchen = NonNullable<Unit['kitchen']>;
export const KITCHENS: Kitchen[] = ['studio', 'separate'];
export type LiquidKind = 'apartment' | 'commercial';
interface Api { LINE: Record<UnitLine, string>; KITCHEN: Record<Kitchen, string>; why(u: Unit): string }
export const market = (): Api => (globalThis as unknown as { ZHK3D: { market: Api } }).ZHK3D.market;
