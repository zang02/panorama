/** Контракт 1.12–1.15: линия коммерции, кухня-студия, виды из окон, ликвидность — порт contract/tools/market.py. Пороги — liquidity из contract/layouts.json. */
import { sectionPlan } from './sections.ts';
import type { Layout } from './layouts.ts';
export const LINES = ['first', 'alley', 'inner'];
export const VIEW_SIDES = ['front', 'back', 'start', 'end'];
export const VIEW_KINDS = ['mountains', 'lake', 'landmark', 'city', 'park'];
export type LiquidityRule = { midFrom: number; midDiv: number; living: string[]; corner: string[] };
export type ViewIn = { side: string; kind: string; floorMin: number; section: number | null };
export type Market = { kitchen: 'studio' | 'separate' | null; line: string | null; views: string[]; liquid: boolean };
type U = { category: string; plan?: number[][] | null; facade?: { side: string }[] | null; side?: string | null; section?: number | null; floor: number; rooms: number; corner?: boolean | null };

/** b — line, views и joints корпуса, floors — этажность секций. */
export function marketOf(u: U, b: { line?: string | null; views?: ViewIn[] | null; joints?: { start?: string | null; end?: string | null } | null } | undefined, lay: Layout | undefined, floors: number[], rule: LiquidityRule): Market {
  if (!lay || !u.plan || (u.category !== 'apartment' && u.category !== 'commercial')) return { kitchen: null, line: null, views: [], liquid: false };
  const sec = u.section ?? 1;
  if (u.category === 'commercial') {
    const line = !u.side ? null : u.side === 'back' ? 'yard' : b?.line ?? null;
    return { kitchen: null, line, views: [], liquid: line === 'first' };
  }
  const x = Math.min(...u.plan.map((p) => p[0])) - (-(lay.sectionLength * floors.length) / 2 + (sec - 1) * lay.sectionLength);
  const sp = sectionPlan(lay, b ?? {}, sec - 1, floors.length);
  const kitchen = (u.floor === 1 && lay.groundApartments ? sp.ground : sp.slots).find((s) => s.side === u.side && Math.abs(s.x0 - x) < 0.05)?.kitchen ?? null;
  const seen = (sides: string[]) => {
    const got = new Set((b?.views ?? []).filter((v) => sides.includes(v.side) && u.floor >= v.floorMin && (v.section == null || v.section === sec)).map((v) => v.kind));
    return VIEW_KINDS.filter((k) => got.has(k));
  };
  const views = seen((u.facade ?? []).map((f) => f.side)), n = floors[sec - 1];
  const mid = u.floor >= Math.max(rule.midFrom, Math.ceil(n / rule.midDiv)) && u.floor < n;
  // гостиная (у сквозной — на улицу) не во двор, средний этаж, вид из неё; угловая — только с сильным видом; студии не считаются
  const good = u.corner ? rule.corner : rule.living;
  const liquid = mid && u.rooms > 0 && !!u.side && u.side !== 'back' && seen([u.side === 'through' ? 'front' : u.side]).some((k) => good.includes(k));
  return { kitchen, line: null, views, liquid };
}
