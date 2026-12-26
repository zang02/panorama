/** Контракт 1.15: примыкания корпусов и угловые секции — порт contract/tools/sections.py. Состав угловой секции — Layout.cornerSection из contract/layouts.json. */
import type { Layout, Slot } from './layouts.ts';

export type Joint = 'wall' | 'yard' | null;
export type Joints = { start: Joint; end: Joint } | null;
export const JOINTS: Joint[] = [null, 'wall', 'yard'];
type B = { joints?: { start?: string | null; end?: string | null } | null };
type Rect = { x0: number; x1: number };
const FLIP: Record<string, string> = { start: 'end', end: 'start' };
const r2 = (v: number) => Math.round(v * 100) / 100;

export const jointsOf = (b: B) => ({ start: (b.joints?.start ?? null) as Joint, end: (b.joints?.end ?? null) as Joint });

/** Проверка Building.joints: текст ошибки или null. */
export function jointsError(b: B & { kind?: string }, lay: Layout | undefined, n: number): string | null {
  const j = b.joints;
  if (j == null) return null;
  if (typeof j !== 'object' || Array.isArray(j) || Object.keys(j).some((k) => k !== 'start' && k !== 'end')) return 'joints: {start, end}';
  const { start, end } = jointsOf(b);
  if (!JOINTS.includes(start) || !JOINTS.includes(end)) return 'joints: допустимо null, wall или yard';
  if (!start && !end) return null;
  if (b.kind !== 'residential' || !lay) return 'joints допустимы только у жилого корпуса с layout';
  if ((start === 'yard' || end === 'yard') && !lay.cornerSection) return `joints: у шаблона ${lay.id} нет угловой секции`;
  if (start === 'yard' && end === 'yard' && n < 2) return 'joints: примыкание во дворе с обеих сторон — нужно не меньше двух секций';
  return null;
}

function mirror<T extends Rect>(s: T, length: number): T {
  const out: any = { ...s, x0: r2(length - s.x1), x1: r2(length - s.x0) };
  if (FLIP[out.side]) out.side = FLIP[out.side];
  if (out.corner) out.corner = FLIP[out.corner];
  return out;
}

export type SectionPlan = { slots: Slot[]; ground: Slot[]; core: Layout['core']; entrance: Rect };
/** Состав секции si (с 0) из n: квартиры типового и первого этажа, лестница, вход — в координатах секции. */
export function sectionPlan(lay: Layout, b: B, si: number, n: number): SectionPlan {
  const { start, end } = jointsOf(b);
  const yard = si === 0 && start === 'yard' ? 'start' : si === n - 1 && end === 'yard' ? 'end' : null;
  const c = lay.cornerSection;
  if (!yard || !c) return { slots: lay.slots, ground: lay.slots.filter((s) => s.side === 'back'), core: lay.core, entrance: { x0: lay.core.x0, x1: lay.core.x1 } };
  const f = <T extends Rect>(x: T): T => (yard === 'start' ? x : mirror(x, lay.sectionLength));
  return { slots: c.slots.map(f), ground: c.ground.map(f), core: f(c.core), entrance: f(c.lobby) };
}

const rank = (s: Slot) => (s.side === 'front' || s.side === 'through' ? 0 : 1);
/** Порядок номеров на этаже секции: сначала квартиры на фасад front, затем остальные; внутри — по x. */
export const orderSlots = (slots: Slot[]): Slot[] => [...slots].sort((a, c) => rank(a) - rank(c) || a.x0 - c.x0);

/** Угловая ли квартира: слот у торца крайней секции, и торец не закрыт соседним корпусом. */
export function cornerOf(sl: Slot, b: B, si: number, n: number): 'start' | 'end' | null {
  const { start, end } = jointsOf(b);
  if (sl.corner === 'start' && si === 0 && start !== 'wall') return 'start';
  if (sl.corner === 'end' && si === n - 1 && end !== 'wall') return 'end';
  return null;
}
