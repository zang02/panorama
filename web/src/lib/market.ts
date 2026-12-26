/* Линия коммерции, кухня-студия, ликвидность (контракт 1.12–1.13): названия — общий модуль frontend-proto/js/shared/market.js, значения считает сервер. */
import type { Building, Complex, Unit } from '../api/client';
import '@shared/market.js';

export type UnitLine = NonNullable<Unit['line']>;
export const UNIT_LINES: UnitLine[] = ['first', 'alley', 'inner', 'yard'];
export type Kitchen = NonNullable<Unit['kitchen']>;
export const KITCHENS: Kitchen[] = ['studio', 'separate'];
export type LiquidKind = 'apartment' | 'commercial';
export type Sight = 'mountains' | 'lake' | 'landmark' | 'city' | 'park';
export const SIGHTS: Sight[] = ['mountains', 'lake', 'landmark', 'city', 'park'];
/** v1.14, этап 16: стороны света окон и крайние этажи — считаются на клиенте по фасадам, повороту корпуса и углу севера. */
export type Compass = 'n' | 'e' | 's' | 'w';
export const COMPASS: Compass[] = ['n', 'e', 's', 'w'];
export type Edge = 'first' | 'last';
export const EDGES: Edge[] = ['first', 'last'];
interface Api {
  COMPASS: Record<Compass, string>;
  EDGE: Record<Edge, string>;
  compassOf(u: Unit, b: Building | undefined, geo: unknown, buildings: Building[]): Compass[];
  edgeOf(u: Unit, b: Building | undefined): Edge[];
  LINE: Record<UnitLine, string>;
  KITCHEN: Record<Kitchen, string>;
  VIEW: Record<Sight, string>;
  FOOT: Record<UnitLine, [string, string]>;
  why(u: Unit, b?: Building): string;
  viewsText(u: Unit): string;
  parkingText(u: Unit, b: unknown, env: unknown[], catalog: unknown): string;
}
export const market = (): Api => (globalThis as unknown as { ZHK3D: { market: Api } }).ZHK3D.market;

/** Ориентация квартир активного ЖК: заполняется при загрузке данных (store.setData), дальше читают фильтры и карточка. */
const facts = new WeakMap<Unit, { sides: Compass[]; edges: Edge[] }>();
export function orientUnits(units: Unit[], complex: Complex | null): void {
  const list = complex?.buildings ?? [];
  const by = new Map(list.map((b) => [b.id, b]));
  for (const u of units) if (u.category === 'apartment') facts.set(u, { sides: market().compassOf(u, by.get(u.buildingId), complex?.geo, list), edges: market().edgeOf(u, by.get(u.buildingId)) });
}
export const sidesOf = (u: Unit): Compass[] => facts.get(u)?.sides ?? [];
export const edgesOf = (u: Unit): Edge[] => facts.get(u)?.edges ?? [];
