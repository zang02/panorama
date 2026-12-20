// Подземный паркинг под ЖК. Порт эталона contract/tools/parking.py (контракт 1.3) один в один:
// порядок операций, +1e-6 в делениях с округлением вниз, сортировки, округления.
import { buildingGeometry, type LayoutBuilding } from './layouts.ts';

export const WALL = 0.3, COVER = 1.2, LEVEL_H = 3.3, CLEAR = 2.5, AISLE = 6.0, ROW = 5.3, MODULE = ROW + AISLE + ROW;
export const COL = 0.6, SPOT_W = 2.5, WIDE_W = 3.0, ACC_W = 3.6, BAY = 3 * SPOT_W + COL, STAIR_W = 3.0, RAMP_W = 7.0;
export const RAMP_SLOPE = 0.18, RAMP_EASE = 3.6, GAP = 0.2;
const PRICE: Record<number, number> = { 1: 5.0, 2: 4.3, 3: 3.8 };
export const STORAGE_BAYS = 4, STORAGE_DEPTH = 3.4;
const STORAGE_PRICE: Record<number, number> = { 1: 0.2, 2: 0.18, 3: 0.16 }; // v1.9: kn.kz, Arena City
const KIND_K: Record<string, number> = { standard: 1.0, wide: 1.2, accessible: 1.0 };

export type Rect = { x0: number; x1: number; z0: number; z1: number };
export type ParkingInput = {
  code: string; kind?: string; ptype?: string | null; w?: number | null; d?: number | null; floors?: number | null;
  x?: number | null; z?: number | null; rot?: number | null; rampSide?: string | null; rampAt?: number | null; perFloor?: number | null;
  storageBays?: number | null;
};
export type Residential = LayoutBuilding & { id?: string; x?: number | null; z?: number | null; rot?: number | null };
type Spot = Rect & { kind: string; side: string; row: number; bay: number | null };

const _r = (v: number) => { const s = v < 0 ? -1 : 1; return s * Math.round(Math.abs(v) * 1000) / 1000 + 0; };
export const _r1 = (v: number) => Math.floor(v * 10 + 0.5) / 10;
const rect = (x0: number, x1: number, z0: number, z1: number): Rect => ({ x0: _r(x0), x1: _r(x1), z0: _r(z0), z1: _r(z1) });
const hit = (a: Rect, b: Rect, gap = GAP) => a.x0 < b.x1 + gap && b.x0 < a.x1 + gap && a.z0 < b.z1 + gap && b.z0 < a.z1 + gap;
const rot = (x: number, z: number, deg: number): [number, number] => {
  const r = (deg || 0) * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
  return [x * c + z * s, -x * s + z * c];
};
const fdiv = (a: number, b: number) => Math.floor(a / b);
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Число блоков первого ряда под кладовые (контракт 1.7, Building.storageBays; null — STORAGE_BAYS). */
export const storageBays = (b: ParkingInput) => (b.storageBays == null ? STORAGE_BAYS : Math.max(0, Math.trunc(b.storageBays)));
/** Место ряда ri, блока bay отдано под кладовую: первые nbays блоков первого ряда, остаток (nbays − k) — в последнем ряду. */
const isStore = (ri: number, bay: number | null, kind: string, nrows: number, nbays: number, k: number) => {
  if (bay === null || kind !== 'standard') return false;
  if (ri === 0) return bay < Math.min(nbays, k);
  return nrows > 1 && ri === nrows - 1 && bay < nbays - k;
};

export const isGenerated = (b: ParkingInput) => b.kind === 'parking' && b.ptype === 'underground' && !!b.w && !!b.d;

function lifts(b: ParkingInput, residential: Residential[]) {
  const w = Number(b.w), d = Number(b.d);
  const X0 = -w / 2 + WALL, X1 = w / 2 - WALL, Z0 = -d / 2 + WALL, Z1 = d / 2 - WALL;
  const out: any[] = [];
  const sorted = [...residential].sort((a, c) => cmp(a.code || '', c.code || '') || cmp(a.id || '', c.id || ''));
  for (const rb of sorted) {
    const g = buildingGeometry(rb);
    if (!g) continue;
    for (const c of g.cores) {
      const pts: [number, number][] = [];
      for (const [cx, cz] of [[c.x0, c.z0], [c.x1, c.z0], [c.x1, c.z1], [c.x0, c.z1]] as const) {
        let [wx, wz] = rot(cx, cz, rb.rot || 0);
        wx += rb.x || 0; wz += rb.z || 0;
        pts.push(rot(wx - (b.x || 0), wz - (b.z || 0), -(b.rot || 0)));
      }
      const ax0 = Math.min(...pts.map((p) => p[0])), ax1 = Math.max(...pts.map((p) => p[0]));
      const az0 = Math.min(...pts.map((p) => p[1])), az1 = Math.max(...pts.map((p) => p[1]));
      const cx0 = Math.max(ax0, X0), cx1 = Math.min(ax1, X1), cz0 = Math.max(az0, Z0), cz1 = Math.min(az1, Z1);
      if (cx1 <= cx0 || cz1 <= cz0) continue;
      if ((cx1 - cx0) * (cz1 - cz0) < 0.5 * (ax1 - ax0) * (az1 - az0)) continue;
      out.push({ ...rect(cx0, cx1, cz0, cz1), code: rb.code, section: c.section, label: `${rb.code}·${c.section}` });
    }
  }
  return out;
}

export function plan(b: ParkingInput, residential: Residential[]) {
  const w = Number(b.w), d = Number(b.d);
  const levels = Math.max(1, Math.min(3, Math.trunc(Number(b.floors) || 1)));
  const nbays = storageBays(b);
  const side = b.rampSide || 'end';
  const X0 = -w / 2 + WALL, X1 = w / 2 - WALL, Z0 = -d / 2 + WALL, Z1 = d / 2 - WALL;
  const RX0 = X0 + AISLE, RX1 = X1 - AISLE;
  const n = Math.max(1, Math.trunc(fdiv(Z1 - Z0 + 1e-6, MODULE)));
  const margin = (Z1 - Z0 - n * MODULE) / 2;
  let tech: Rect[] = [];
  if (margin >= 1.0) tech = [rect(X0, X1, Z0, Z0 + margin), rect(X0, X1, Z1 - margin, Z1)];
  const aisles: Rect[] = [rect(X0, X0 + AISLE, Z0, Z1), rect(X1 - AISLE, X1, Z0, Z1)];
  const rows: [number, number, string][] = [];
  let z = Z0 + margin;
  for (let i = 0; i < n; i++) {
    rows.push([z, z + ROW, 'front']);
    aisles.push(rect(RX0, RX1, z + ROW, z + ROW + AISLE));
    rows.push([z + ROW + AISLE, z + MODULE, 'back']);
    z += MODULE;
  }

  const k = Math.max(0, fdiv(RX1 - RX0 - COL + 1e-6, BAY));
  const left = RX1 - RX0 - COL - k * BAY;
  const colsX: number[] = [];
  for (let i = 0; i <= k; i++) colsX.push(RX0 + COL / 2 + i * BAY);
  const slots: [number, number, string, number | null][] = [];
  for (let i = 0; i < k; i++) {
    const bx = RX0 + COL + i * BAY;
    for (let j = 0; j < 3; j++) slots.push([bx + j * SPOT_W, bx + (j + 1) * SPOT_W, 'standard', i]);
  }
  const s = fdiv(left + 1e-6, SPOT_W);
  const wide = Math.min(s, fdiv(left - s * SPOT_W + 1e-6, WIDE_W - SPOT_W));
  let x = RX0 + COL + k * BAY;
  for (let j = 0; j < s; j++) {
    const ww = j >= s - wide ? WIDE_W : SPOT_W;
    slots.push([x, x + ww, ww === WIDE_W ? 'wide' : 'standard', null]);
    x += ww;
  }
  const columns: number[][] = [];
  for (const [z0, z1, rs] of rows) {
    const cz = rs === 'front' ? z1 - COL / 2 : z0 + COL / 2;
    for (const cx of colsX) columns.push([_r(cx), _r(cz)]);
  }

  const stairs: Rect[] = [];
  const xs: [number, number][] = [[RX0, RX0 + STAIR_W], [RX1 - STAIR_W, RX1]];
  if (RX1 - RX0 > 70) xs.splice(1, 0, [-STAIR_W / 2, STAIR_W / 2]);
  for (const r of rows.length > 1 ? [rows[0], rows[rows.length - 1]] : [rows[0]]) {
    for (const [x0, x1] of xs) stairs.push(rect(x0, x1, r[0], r[1]));
  }

  const lf = lifts(b, residential);

  const depth1 = COVER + LEVEL_H;
  const outLen = _r(depth1 / RAMP_SLOPE + RAMP_EASE);
  const inLen = _r(LEVEL_H / RAMP_SLOPE + RAMP_EASE);
  const at = Math.min(Math.max(Number(b.rampAt) || 0.0, Z0 + RAMP_W / 2), Z1 - RAMP_W / 2);
  const sign = side === 'end' ? 1 : -1;
  const edge = sign * w / 2;
  const [ox0, ox1] = [edge, edge + sign * outLen].sort((a, c) => a - c);
  const [px0, px1] = [edge + sign * (outLen - 8.0), edge + sign * outLen].sort((a, c) => a - c);
  const ramp = {
    side, ...rect(ox0, ox1, at - RAMP_W / 2, at + RAMP_W / 2), width: RAMP_W, length: outLen, slope: RAMP_SLOPE, depth: _r(depth1),
    portal: rect(px0, px1, at - RAMP_W / 2 - 0.4, at + RAMP_W / 2 + 0.4),
  };
  const inner: any[] = [];
  const [ix0, ix1] = side === 'end' ? [RX1 - RAMP_W, RX1] : [RX0, RX0 + RAMP_W];
  let iz0 = at + RAMP_W / 2 + 1.0;
  for (const L of lf) {
    if (L.x0 < ix1 && ix0 < L.x1 && L.z1 + 1.0 > iz0 && L.z0 < iz0 + inLen) iz0 = Math.max(iz0, L.z1 + 1.0);
  }
  if (iz0 + inLen > Z1) iz0 = at - RAMP_W / 2 - 1.0 - inLen;
  for (let lv = 1; lv < levels; lv++) {
    inner.push({ from: lv, to: lv + 1, ...rect(ix0, ix1, Math.max(Z0, iz0), Math.min(Z1, iz0 + inLen)), length: inLen });
  }

  const spotsByLevel = new Map<number, Spot[]>();
  const storesByLevel = new Map<number, Spot[]>();
  for (let lv = 1; lv <= levels; lv++) {
    const obstacles: Rect[] = [...stairs, ...lf, ...inner.filter((r) => r.from === lv || r.to === lv)];
    let spots: Spot[] = [];
    const stores: Spot[] = [];
    rows.forEach(([z0, z1, rs], ri) => {
      for (const [x0, x1, kind, bay] of slots) {
        if (isStore(ri, bay, kind, rows.length, nbays, k)) {
          const sz: [number, number] = ri === 0 ? [z1 - STORAGE_DEPTH, z1] : [z0, z0 + STORAGE_DEPTH]; // дверь — на проезд
          const st: Spot = { ...rect(x0, x1, sz[0], sz[1]), kind: 'storage', side: rs, row: ri, bay };
          if (!obstacles.some((o) => hit(st, o))) stores.push(st);
          continue;
        }
        const sp: Spot = { ...rect(x0, x1, z0, z1), kind, side: rs, row: ri, bay };
        if (obstacles.some((o) => hit(sp, o))) continue;
        spots.push(sp);
      }
    });
    const used = new Set<string>();
    for (const l of lf) {
      const lcx = (l.x0 + l.x1) / 2, lcz = (l.z0 + l.z1) / 2;
      const blocks = new Map<string, Spot[]>();
      for (const sp of spots) {
        if (sp.bay !== null && sp.kind === 'standard') {
          const key = `${sp.row},${sp.bay}`;
          if (!blocks.has(key)) blocks.set(key, []);
          blocks.get(key)!.push(sp);
        }
      }
      let best: { dist: number; key: string; bl: Spot[]; bx0: number } | null = null;
      const keys = [...blocks.keys()].sort((a, c) => {
        const [ar, ab] = a.split(',').map(Number), [cr, cb] = c.split(',').map(Number);
        return ar - cr || ab - cb;
      });
      for (const key of keys) {
        const bl = blocks.get(key)!;
        if (bl.length !== 3 || used.has(key)) continue;
        const bx0 = Math.min(...bl.map((q) => q.x0));
        const cx = bx0 + 3.75, cz = (bl[0].z0 + bl[0].z1) / 2;
        const dist = Math.hypot(cx - lcx, cz - lcz);
        if (best === null || dist < best.dist - 1e-9) best = { dist, key, bl, bx0 };
      }
      if (!best) continue;
      used.add(best.key);
      const rm = new Set(best.bl);
      spots = spots.filter((q) => !rm.has(q));
      const { z0, z1, side: rs, row } = best.bl[0];
      const bayNo = Number(best.key.split(',')[1]);
      for (const a0 of [best.bx0 + 0.15, best.bx0 + 0.15 + ACC_W]) {
        spots.push({ ...rect(a0, a0 + ACC_W, z0, z1), kind: 'accessible', side: rs, row, bay: bayNo });
      }
    }
    spots.sort((a, c) => a.row - c.row || a.x0 - c.x0);
    spotsByLevel.set(lv, spots);
    stores.sort((a, c) => a.row - c.row || a.x0 - c.x0);
    storesByLevel.set(lv, stores);
  }

  // технический проход за кладовыми (общий для обоих уровней)
  if (nbays && rows.length) {
    let sx = slots.filter((t) => isStore(0, t[3], t[2], rows.length, nbays, k));
    if (sx.length) tech.push(rect(Math.min(...sx.map((t) => t[0])), Math.max(...sx.map((t) => t[1])), rows[0][0], rows[0][1] - STORAGE_DEPTH));
    const last = rows.length - 1;
    sx = slots.filter((t) => last > 0 && isStore(last, t[3], t[2], rows.length, nbays, k));
    if (sx.length) tech.push(rect(Math.min(...sx.map((t) => t[0])), Math.max(...sx.map((t) => t[1])), rows[last][0] + STORAGE_DEPTH, rows[last][1]));
  }

  // полосы движения
  const xe = sign * (w / 2 - WALL - AISLE / 2), xs_ = -xe;
  const zcs = Array.from({ length: n }, (_, i) => Z0 + margin + i * MODULE + ROW + AISLE / 2);
  const lanes: any[] = [];
  for (let lv = 1; lv <= levels; lv++) {
    for (const x_ of [xs_, xe]) lanes.push({ level: lv, kind: 'aisle', points: [[_r(x_), _r(Z0)], [_r(x_), _r(Z1)]] });
    for (const zc of zcs) lanes.push({ level: lv, kind: 'aisle', points: [[_r(xs_), _r(zc)], [_r(xe), _r(zc)]] });
  }
  lanes.push({ level: 1, kind: 'entry', points: [[_r(sign * w / 2), _r(at)], [_r(xe), _r(at)]] });
  for (const q of inner) {
    const cx = (q.x0 + q.x1) / 2;
    const [up, down] = Math.abs(q.z0 - at) <= Math.abs(q.z1 - at) ? [q.z0, q.z1] : [q.z1, q.z0];
    lanes.push({ level: q.from, kind: 'link', to: q.to, points: [[_r(xe), _r(up)], [_r(cx), _r(up)], [_r(cx), _r(down)]] });
  }

  const geometry = {
    type: 'underground' as const, width: _r(w), depth: _r(d), wall: WALL, cover: COVER, levelHeight: LEVEL_H, clear: CLEAR, columnSize: COL,
    levels: Array.from({ length: levels }, (_, i) => ({ level: i + 1, floorY: _r(-(COVER + (i + 1) * LEVEL_H)), spots: spotsByLevel.get(i + 1)!.length, storages: storesByLevel.get(i + 1)!.length })),
    aisles, columns, stairs, lifts: lf, tech, ramp, innerRamps: inner, lanes,
  };
  return { geometry, spots: spotsByLevel, storages: storesByLevel };
}

export function parkingGeometry(b: ParkingInput, residential: Residential[]) {
  return isGenerated(b) ? plan(b, residential).geometry : null;
}

export function generateParkingUnits(b: ParkingInput, residential: Residential[]) {
  if (!isGenerated(b)) return [];
  const p = plan(b, residential);
  const lf = p.geometry.lifts;
  const nearLift = (sp: Rect) => {
    if (!lf.length) return null;
    const cx = (sp.x0 + sp.x1) / 2, cz = (sp.z0 + sp.z1) / 2;
    const dd = (l: any) => Math.hypot(cx - (l.x0 + l.x1) / 2, cz - (l.z0 + l.z1) / 2);
    let best = lf[0];
    for (const l of lf) { const a = dd(l), c = dd(best); if (a < c || (a === c && cmp(l.label, best.label) < 0)) best = l; }
    return { code: best.code, section: best.section, distance: _r1(dd(best)) };
  };
  const mk = (category: 'parking' | 'storage', number: string, lv: number, idx: number, sp: Spot, price: number, spotType: string | null) => ({
    category, number, floor: lv, idx, rooms: 0, area: _r1((sp.x1 - sp.x0) * (sp.z1 - sp.z0)), price,
    view: null, purpose: null, section: null, side: sp.side, corner: false, facade: null,
    plan: [[sp.x0, sp.z0], [sp.x1, sp.z0], [sp.x1, sp.z1], [sp.x0, sp.z1]],
    depth: null, spotType, nearLift: nearLift(sp),
  });
  const out: any[] = [];
  for (const [lv, spots] of p.spots) {
    spots.forEach((sp, i) => {
      out.push(mk('parking', `${b.code}${lv}-${String(i + 1).padStart(3, '0')}`, lv, i, sp, _r1((PRICE[lv] ?? PRICE[3]) * KIND_K[sp.kind]), sp.kind));
    });
    p.storages.get(lv)!.forEach((st, i) => {
      const area = _r1((st.x1 - st.x0) * (st.z1 - st.z0));
      out.push(mk('storage', `${b.code}${lv}-К${String(i + 1).padStart(2, '0')}`, lv, spots.length + i, st, _r1(area * (STORAGE_PRICE[lv] ?? STORAGE_PRICE[3])), null));
    });
  }
  return out;
}

export const parkingPerFloor = (b: ParkingInput, residential: Residential[]) => {
  const g = parkingGeometry(b, residential);
  return g ? g.levels[0].spots : Number(b.perFloor || 0);
};

export type Keep = { id?: string; status?: string; price?: number; purpose?: string | null; mortgageOverride?: string[] | null; quotas?: string[] };

/** Геометрия и строки units подземного паркинга. keep — правки по номеру: id, status, price, purpose, mortgageOverride. */
export function parkingUnitRows(b: ParkingInput & { id: string; complexId: string }, residential: Residential[], keep: Map<string, Keep>,
  newId: (p: string) => string, computeMortgage: (u: any) => string[]) {
  const geometry = parkingGeometry(b, residential);
  const rows = generateParkingUnits(b, residential).map((g) => {
    const k = keep.get(g.number);
    const row = {
      id: k?.id ?? newId('u'), complexId: b.complexId, buildingId: b.id, category: g.category, number: g.number, floor: g.floor, idx: g.idx,
      rooms: g.rooms, area: g.area, price: typeof k?.price === 'number' ? k.price : g.price, status: k?.status ?? 'free', view: g.view,
      purpose: k?.purpose ?? g.purpose, mortgageOverride: k?.mortgageOverride ?? null, quotas: k?.quotas ?? ([] as string[]),
      section: g.section, side: g.side, corner: g.corner, facade: g.facade, plan: g.plan, depth: g.depth, spotType: g.spotType, nearLift: g.nearLift,
    };
    return { ...row, mortgage: row.mortgageOverride ?? computeMortgage(row) };
  });
  return { geometry, rows };
}
