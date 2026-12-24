/** Контракт 1.11: квартиры с террасами — порт contract/tools/terraces.py. */
export type TerraceIn = { unit: string; kind: string };
export type Terrace = { kind: string; area: number; depth: number; plan: number[][]; hedge: boolean };
export const TERRACE_KINDS = ['garden', 'setback', 'roof', 'cantilever'];
/** Доля цены м² для площади террасы; сад первого этажа — 10 % (v1.14). */
export const TERRACE_COEF: Record<string, number> = { garden: 0.1, setback: 0.3, roof: 0.3, cantilever: 0.3 };
const DEPTH: Record<string, number> = { garden: 3.6, setback: 1.5, roof: 4.5, cantilever: 1.5 };
const SIDE_GAP: Record<string, number> = { garden: 0, setback: 0, roof: 0.3, cantilever: 0.3 };
const ROOF_EDGE = 0.4;
const r2 = (v: number) => (Math.round((Math.abs(v) + 1e-9) * 100) / 100) * (v < 0 ? -1 : 1);
const r1 = (v: number) => Math.floor(v * 10 + 0.5 + 1e-9) / 10;

export const keyOf = (number: string) => (number.includes('-') ? number.slice(number.indexOf('-') + 1) : number);
export const kindsOf = (b: { terraces?: TerraceIn[] | null }) => new Map((b.terraces ?? []).map((t) => [t.unit, t.kind]));

export function terraceFor(kind: string, side: string, ux0: number, ux1: number, depth: number): Terrace {
  const h = depth / 2, dp = DEPTH[kind], g = SIDE_GAP[kind];
  const [a, c] = kind === 'garden' || kind === 'cantilever' ? [h, h + dp] : kind === 'setback' ? [h - dp, h] : [h - ROOF_EDGE - dp, h - ROOF_EDGE];
  const [z0, z1] = side === 'back' ? [-c, -a] : [a, c];
  const x0 = ux0 + g, x1 = ux1 - g;
  return { kind, area: r1((x1 - x0) * dp), depth: dp, plan: [[r2(x0), r2(z0)], [r2(x1), r2(z0)], [r2(x1), r2(z1)], [r2(x0), r2(z1)]], hedge: kind === 'garden' };
}

export function terraceOf(b: { terraces?: TerraceIn[] | null }, u: { category: string; number: string; plan: number[][] | null; side: string | null }, buildingDepth: number): Terrace | null {
  if (u.category !== 'apartment' || !u.plan || !b.terraces?.length) return null;
  const kind = kindsOf(b).get(keyOf(u.number));
  if (!kind) return null;
  const xs = u.plan.map((p) => p[0]);
  return terraceFor(kind, u.side ?? 'front', Math.min(...xs), Math.max(...xs), buildingDepth);
}

/** Проверка списка по составу квартир; bad — что делать с неподходящей (strict — бросает, иначе запись отбрасывается). */
export function cleanTerraces(list: TerraceIn[], units: { number: string; category: string; floor: number; section: number }[], sections: number[], bad: ((m: string) => never) | null): TerraceIn[] {
  const by = new Map(units.map((u) => [keyOf(u.number), u]));
  const seen = new Set<string>(), out: TerraceIn[] = [];
  for (const t of list) {
    const u = by.get(t.unit);
    const top = u ? sections[u.section - 1] : 0;
    const ok = !!u && TERRACE_KINDS.includes(t.kind) && !seen.has(t.unit) && u.category === 'apartment' && (t.kind === 'garden' ? u.floor === 1 : u.floor === top && u.floor > 1);
    if (!ok) { if (bad) bad(`terraces: ${t.unit} — нет такой квартиры, повтор или вид «${t.kind}» не подходит этажу`); continue; }
    seen.add(t.unit); out.push({ unit: t.unit, kind: t.kind });
  }
  return out;
}
