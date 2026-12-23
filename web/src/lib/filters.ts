/* Фильтры витрины. Семантика совпадает с query-параметрами GET /complexes/{id}/units:
   границы цены и площади включительные, rooms — точное совпадение из списка, method и program — по Unit.financing (способ оплаты и id программы каталога /finance). */
import type { FinishId, Unit } from '../api/client';
import type { PayMethod } from './finance';
import type { UnitCategory, UnitStatus } from './status';
import type { SunClass } from './sun';
import { FINISH_ORDER } from './finish';
import type { TerraceKind } from './terraces';
import type { Kitchen, LiquidKind, UnitLine } from './market';
import { matchNumber, parseNumberQuery } from './numbering';

export interface Filters {
  category: UnitCategory | 'all';
  status: UnitStatus | 'all';
  /** Выбранные числа комнат (0 — студия); пусто — любое. */
  rooms: number[];
  priceMin: string;
  priceMax: string;
  areaMin: string;
  areaMax: string;
  /** v1.9: способ покупки (рассрочка, trade-in, ипотека) и программа каталога — по Unit.financing. */
  method: Exclude<PayMethod, 'full'> | 'all';
  program: string | 'all';
  /** v1.2: вид из окон — по полям side и corner квартиры (во двор = фасад back, на город = front, сквозная подходит под оба). */
  view: ViewFilter;
  /** v1.3 (v1.11 — несколько): отделки. Цена — в первой выбранной из тех, что продаются у квартиры; без них квартира скрывается. */
  finishes: FinishId[];
  /** v1.11: раздел «Дополнительно», в каждой группе можно выбрать несколько: виды террас и типы планировок. Пусто — неважно. */
  terraces: TerraceKind[];
  plans: PlanType[];
  /** v1.12: кухня, линия коммерции и высоколиквидные варианты (квартиры, коммерция). */
  kitchens: Kitchen[];
  lines: UnitLine[];
  liquid: LiquidKind[];
  /** v1.7: очереди (буквы, несколько); пусто — все. Применяется по Building.phase корпуса объекта. */
  phases: string[];
  /** v1.8: солнечная сторона по классу инсоляции на дату режима «Солнце»; клиентский фильтр. */
  sun: SunClass | 'all';
  /** v1.10: поиск по номеру помещения («125», «кв 125», «паркинг 15»); клиентский, в API не уходит. Вид помещения в запросе заменяет фильтр категории. */
  search: string;
}

/** Тип планировки: сквозная (распашонка), угловая, окна на одну сторону. */
export type PlanType = 'through' | 'corner' | 'single';
export const PLAN_LABEL: Record<PlanType, string> = { through: 'Сквозная (распашонка)', corner: 'Угловая', single: 'На одну сторону' };
export function hasPlan(u: Pick<Unit, 'category' | 'side' | 'corner'>, p: PlanType): boolean {
  if (u.category !== 'apartment' || !u.side) return false;
  return p === 'through' ? u.side === 'through' : p === 'corner' ? !!u.corner : u.side !== 'through' && !u.corner;
}
/** Отделка для цены и плана при выбранных в фильтре: первая из них, в которой квартира продаётся. */
export function finishFor(u: Pick<Unit, 'finishPrices'>, list: FinishId[]): FinishId | null {
  return FINISH_ORDER.find((k) => list.includes(k) && u.finishPrices?.[k] != null) ?? null;
}

export type ViewFilter = 'all' | 'courtyard' | 'city' | 'corner';

export const DEFAULT_FILTERS: Filters = {
  category: 'apartment',
  status: 'free',
  rooms: [],
  priceMin: '',
  priceMax: '',
  areaMin: '',
  areaMax: '',
  method: 'all',
  program: 'all',
  view: 'all',
  finishes: [],
  terraces: [],
  plans: [],
  kitchens: [],
  lines: [],
  liquid: [],
  phases: [],
  sun: 'all',
  search: '',
};

export const EMPTY_FILTERS: Filters = { ...DEFAULT_FILTERS, category: 'all', status: 'all' };

/** Число из поля ввода: пустая или неверная строка — «границы нет». */
export function parseBound(s: string): number | null {
  const t = s.trim().replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** Цена объекта в отделке (млн ₸): без выбранной отделки или для не квартир — базовая. */
export function priceIn(u: Pick<Unit, 'price' | 'finishPrices'>, finish: FinishId | 'any' | null | undefined): number {
  if (!finish || finish === 'any') return u.price;
  return u.finishPrices?.[finish] ?? u.price;
}

/** phaseByBuilding — буква очереди по id корпуса (store.phaseByBuilding); без неё фильтр очередей не применяется. */
export function matchUnit(u: Unit, f: Filters, phaseByBuilding?: ReadonlyMap<string, string | null>, sunClass?: ReadonlyMap<string, SunClass> | null): boolean {
  if (f.sun !== 'all' && sunClass !== undefined && sunClass?.get(u.id) !== f.sun) return false;
  if (f.phases.length && phaseByBuilding) {
    const ph = phaseByBuilding.get(u.buildingId);
    if (!ph || !f.phases.includes(ph)) return false;
  }
  if (f.liquid.length && !(u.liquid && f.liquid.includes(u.category as LiquidKind))) return false;
  // условия квартир и коммерции независимы: «Первая линия» вместе со «Сквозной» показывает и те помещения, и те квартиры
  const forApts = f.terraces.length + f.plans.length + f.kitchens.length > 0;
  if (u.category === 'apartment' ? f.lines.length > 0 && !forApts : f.lines.length > 0 && !f.lines.includes(u.line as UnitLine)) return false;
  const lineOk = u.category === 'commercial' && f.lines.length > 0;
  if (f.kitchens.length && !lineOk && !f.kitchens.includes(u.kitchen as Kitchen)) return false;
  if (f.finishes.length && u.category === 'apartment' && !finishFor(u, f.finishes)) return false;
  if (f.plans.length && !lineOk && !f.plans.some((p) => hasPlan(u, p))) return false;
  const nq = f.search.trim() ? parseNumberQuery(f.search) : null;
  if (f.search.trim() && !nq) return false;
  if (nq && !matchNumber(u, nq)) return false;
  if (f.category !== 'all' && u.category !== f.category && !nq?.kind) return false;
  if (f.status !== 'all' && u.status !== f.status) return false;
  if (f.rooms.length && (u.category !== 'apartment' || !f.rooms.includes(u.rooms))) return false;
  if (f.terraces.length && !lineOk && !(u.terrace && f.terraces.includes(u.terrace.kind))) return false;
  if (f.method !== 'all' && !u.financing?.methods.includes(f.method)) return false;
  if (f.program !== 'all' && !u.financing?.programs.includes(f.program)) return false;
  if (f.view !== 'all') {
    if (f.view === 'corner' ? !u.corner : f.view === 'courtyard' ? u.side !== 'back' && u.side !== 'through' : u.side !== 'front' && u.side !== 'through') return false;
  }
  const pMin = parseBound(f.priceMin);
  const pMax = parseBound(f.priceMax);
  const aMin = parseBound(f.areaMin);
  const aMax = parseBound(f.areaMax);
  const price = priceIn(u, finishFor(u, f.finishes));
  if (pMin !== null && price < pMin) return false;
  if (pMax !== null && price > pMax) return false;
  if (aMin !== null && u.area < aMin) return false;
  if (aMax !== null && u.area > aMax) return false;
  return true;
}

/** Есть ли что-то помимо значений по умолчанию (для кнопки «Сбросить»). */
export function filtersChanged(f: Filters): boolean {
  return JSON.stringify(f) !== JSON.stringify(DEFAULT_FILTERS);
}

/** Те же фильтры в виде query-параметров API (для проверки и deep-link). */
export function filtersToQuery(f: Filters): Record<string, string> {
  const q: Record<string, string> = {};
  if (f.category !== 'all') q.category = f.category;
  if (f.status !== 'all') q.status = f.status;
  if (f.rooms.length) q.rooms = [...f.rooms].sort((a, b) => a - b).join(',');
  if (f.terraces.length) q.terrace = f.terraces.join(',');
  if (f.finishes.length) q.finish = f.finishes.join(',');
  if (f.plans.length) q.plan = f.plans.join(',');
  if (f.kitchens.length === 1) q.kitchen = f.kitchens[0];
  if (f.lines.length) q.line = f.lines.join(',');
  if (f.liquid.length) q.liquid = 'true';
  if (f.method !== 'all') q.method = f.method;
  if (f.program !== 'all') q.program = f.program;
  const pairs: [string, string][] = [['priceMin', f.priceMin], ['priceMax', f.priceMax], ['areaMin', f.areaMin], ['areaMax', f.areaMax]];
  for (const [k, v] of pairs) if (parseBound(v) !== null) q[k] = String(parseBound(v));
  return q;
}
