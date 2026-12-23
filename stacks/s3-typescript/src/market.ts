/** Контракт 1.12: линия коммерции, кухня-студия, ликвидность — порт contract/tools/market.py. Пороги — liquidity из contract/layouts.json. */
export const LINES = ['first', 'alley', 'inner'];
export type LiquidityRule = { floorMin: number; floorMax: number; area1: number; area2: number; commercialArea: number };
export type Market = { kitchen: 'studio' | 'separate' | null; line: string | null; liquid: boolean };
type U = { category: string; plan?: number[][] | null; side?: string | null; section?: number | null; floor: number; rooms: number; area: number };
type Lay = { sectionLength: number; slots: { side: string; x0: number; kitchen?: 'studio' | 'separate' | null }[] };

/** line — Building.line, floors — этажность секций. */
export function marketOf(u: U, line: string | null | undefined, lay: Lay | undefined, floors: number[], rule: LiquidityRule): Market {
  if (!lay || !u.plan || (u.category !== 'apartment' && u.category !== 'commercial')) return { kitchen: null, line: null, liquid: false };
  const len = lay.sectionLength * floors.length, si = (u.section ?? 1) - 1;
  const xs = u.plan.map((p) => p[0]), x0 = Math.min(...xs), x1 = Math.max(...xs);
  if (u.category === 'commercial') {
    const ln = !u.side ? null : u.side === 'back' ? 'yard' : line ?? null;
    return { kitchen: null, line: ln, liquid: ln === 'first' && (u.area <= rule.commercialArea || x0 <= -len / 2 + 0.05 || x1 >= len / 2 - 0.05) };
  }
  const x = x0 - (-len / 2 + si * lay.sectionLength);
  const kitchen = lay.slots.find((s) => s.side === u.side && Math.abs(s.x0 - x) < 0.05)?.kitchen ?? null;
  const mid = u.floor >= rule.floorMin && u.floor <= rule.floorMax && u.floor < floors[si];
  return { kitchen, line: null, liquid: mid && ((u.rooms <= 1 && u.area <= rule.area1) || (u.rooms === 2 && u.area <= rule.area2 && kitchen === 'studio')) };
}
