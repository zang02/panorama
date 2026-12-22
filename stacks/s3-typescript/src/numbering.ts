/** Контракт 1.10: реальная нумерация помещений — порт contract/tools/numbering.py один к одному. */
import { eq } from 'drizzle-orm';
import { sql as dsql } from 'drizzle-orm';
import { buildings, units } from './db/schema.ts';

export const NP_ORDER = ['commercial', 'storage', 'parking'] as const;
const NAMES: Record<string, string> = { commercial: 'Коммерческое помещение', storage: 'Кладовая', parking: 'Машино-место' };

type Tok = string | number;
/** Естественная сортировка кодов: A2 < A10 (как re.split(r'(\d+)') + int). */
const natural = (code: string): Tok[] => (code || '').split(/(\d+)/).map((t, i) => (i % 2 ? Number(t) : t));
const cmpTok = (a: Tok, b: Tok) => (a < b ? -1 : a > b ? 1 : 0);
const cmpList = (a: Tok[], b: Tok[]) => {
  for (let i = 0; i < Math.min(a.length, b.length); i++) { const c = cmpTok(a[i], b[i]); if (c) return c; }
  return a.length - b.length;
};
const cmpKey = (a: Tok[], b: Tok[]) => cmpList(a, b);

export const labelOf = (category: string, no: number, npNo: number | null) =>
  category === 'apartment' ? `кв. ${no}` : `${NAMES[category]} № ${no} (${npNo})`;

export type NB = { id: string; code: string | null; phase: string | null };
export type NU = { id: string; buildingId: string; category: string; section: number | null; floor: number; idx: number; number: string };
export type Num = { no: number; npNo: number | null; label: string };

export function numberUnits(bs: NB[], us: NU[]): Map<string, Num> {
  const sorted = [...bs].sort((a, b) => cmpList(natural(a.code ?? ''), natural(b.code ?? '')));
  const border = new Map(sorted.map((b, i) => [b.id, i]));
  const phase = new Map(bs.map((b) => [b.id, b.phase || '']));
  const groups = new Map<string, NU[]>();
  for (const u of us) { const k = phase.get(u.buildingId) ?? ''; (groups.get(k) ?? groups.set(k, []).get(k)!).push(u); }
  const out = new Map<string, Num>();
  const bo = (u: NU) => border.get(u.buildingId) ?? 0;
  for (const g of groups.values()) {
    const apts = g.filter((u) => u.category === 'apartment')
      .sort((a, b) => cmpKey([bo(a), a.section ?? 0, a.floor, a.idx, a.number], [bo(b), b.section ?? 0, b.floor, b.idx, b.number]));
    apts.forEach((u, i) => out.set(u.id, { no: i + 1, npNo: null, label: labelOf('apartment', i + 1, null) }));
    let np = 0;
    for (const cat of NP_ORDER) {
      const xs = g.filter((u) => u.category === cat)
        .sort((a, b) => cmpKey([bo(a), Math.abs(a.floor), a.section ?? 0, a.idx, a.number], [bo(b), Math.abs(b.floor), b.section ?? 0, b.idx, b.number]));
      xs.forEach((u, i) => { np++; out.set(u.id, { no: i + 1, npNo: np, label: labelOf(cat, i + 1, np) }); });
    }
  }
  return out;
}

/** Пересчёт нумерации ЖК целиком одной операцией (вызывать в транзакции после любого изменения состава помещений). */
export async function renumberComplex(tx: any, complexId: string): Promise<void> {
  const bs: NB[] = await tx.select({ id: buildings.id, code: buildings.code, phase: buildings.phase }).from(buildings).where(eq(buildings.complexId, complexId));
  const us: NU[] = await tx.select({ id: units.id, buildingId: units.buildingId, category: units.category, section: units.section, floor: units.floor, idx: units.idx, number: units.number })
    .from(units).where(eq(units.complexId, complexId));
  const nums = numberUnits(bs, us);
  const rows = [...nums].map(([id, n]) => ({ id, no: n.no, np: n.npNo, label: n.label }));
  for (let i = 0; i < rows.length; i += 5000) {
    const chunk = JSON.stringify(rows.slice(i, i + 5000));
    await tx.execute(dsql`update units u set no = v.no, np_no = v.np, label = v.label
      from jsonb_to_recordset(${chunk}::jsonb) as v(id text, no int, np int, label text) where u.id = v.id`);
  }
}
