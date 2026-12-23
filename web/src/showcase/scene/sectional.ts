/* Корпус с секциями (контракт 1.2): сборка статической геометрии по geometry корпуса и участкам facade квартир.
   Всё строится боксами в системе корпуса (x вдоль, z поперёк, y вверх от отметки 0) и пишется в типизированные массивы:
   стены, обрамление (рамы, импосты, подоконники, пояса, парапеты, лоджии), тёмные элементы (двери, проёмы),
   неинтерактивное стекло, вывески с цветом вершин. Интерактивные «стёкла» квартир — отдельно (panes), по одному на окно. */
import * as THREE from 'three';
import type { Unit } from '../../api/client';
import { sFloor, type BuildingGeometry, type FacadeSide } from '../../lib/layout';
import { TILE_M } from '../../lib/textures';
import { loggiaIndex, windowLayout } from '../../lib/sections';
import { terraces, TERRACE_TEX, type TerraceTex } from '../../lib/terraces';
import { hash01 } from './appearance';

/** Накопитель боксов: позиции, нормали, UV в метрах (текстура непрерывна между боксами) и цвет вершин. */
class BoxBuf {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  col: number[] = [];
  idx: number[] = [];
  n = 0;

  add(cx: number, cy: number, cz: number, w: number, h: number, d: number, color: number | null = null) {
    const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - h / 2, y1 = cy + h / 2, z0 = cz - d / 2, z1 = cz + d / 2;
    const r = color === null ? 1 : ((color >> 16) & 255) / 255;
    const g = color === null ? 1 : ((color >> 8) & 255) / 255;
    const b = color === null ? 1 : (color & 255) / 255;
    // грань: 4 вершины против часовой стрелки снаружи, нормаль, координаты UV
    const faces: [number[][], [number, number, number], (p: number[]) => [number, number]][] = [
      [[[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0], (p) => [p[2], p[1]]],
      [[[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], (p) => [p[2], p[1]]],
      [[[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0], (p) => [p[0], p[2]]],
      [[[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], (p) => [p[0], p[2]]],
      [[[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], (p) => [p[0], p[1]]],
      [[[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1], (p) => [p[0], p[1]]],
    ];
    for (const [vs, nrm, uvf] of faces) {
      for (const v of vs) {
        this.pos.push(v[0], v[1], v[2]);
        this.nor.push(nrm[0], nrm[1], nrm[2]);
        const [u, vv] = uvf(v);
        this.uv.push(u / TILE_M, vv / TILE_M);
        this.col.push(r, g, b);
      }
      const o = this.n;
      this.idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
      this.n += 4;
    }
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

export interface Pane {
  /** Индекс квартиры в списке units корпуса. */
  unit: number;
  position: [number, number, number];
  scale: [number, number, number];
}

export interface SectionalModel {
  wall: THREE.BufferGeometry;
  base: THREE.BufferGeometry;
  /** Облицовка первого этажа (groundMaterial). */
  plinth: THREE.BufferGeometry;
  trim: THREE.BufferGeometry;
  dark: THREE.BufferGeometry;
  glass: THREE.BufferGeometry;
  roof: THREE.BufferGeometry;
  signs: THREE.BufferGeometry;
  /** Террасы: сады с изгородью, настилы, ограждения (цвет вершин). */
  terrace: THREE.BufferGeometry;
  /** Части террас с фото-текстурой: газон, доска, брусчатка, листва. Пустые наборы не попадают. */
  terraceTex: { tex: TerraceTex; geometry: THREE.BufferGeometry }[];
  panes: Pane[];
}

/** Цвета вершин three.js считает линейными — переводим из sRGB. */
const lin = (c: number) => new THREE.Color(c).getHex(THREE.LinearSRGBColorSpace);

/** Отношение цветов в линейном пространстве, не больше 1 на канал. */
const shadeOf = (c: number, ref: number) => {
  const a = new THREE.Color(c), b = new THREE.Color(ref);
  return new THREE.Color(Math.min(1, a.r / b.r), Math.min(1, a.g / b.g), Math.min(1, a.b / b.b)).getHex(THREE.LinearSRGBColorSpace);
};

const STAIR_GLASS = 0x5b7a94;

/** Яркие вывески витрин первого этажа. */
const SIGN_COLORS = [0xd9534f, 0x2f9e8f, 0xe0a030, 0x3d6fb5, 0x8a63c0, 0x5aa04a];

/** Простая рамка участка фасада: перевод координат (касательная t, смещение наружу off) в точку корпуса. */
function frame(g: BuildingGeometry, side: FacadeSide, inset = 0) {
  const D = g.depth / 2 - inset;
  const L = g.length / 2;
  const alongX = side === 'front' || side === 'back';
  const sgn = side === 'front' || side === 'end' ? 1 : -1;
  const plane = alongX ? sgn * D : sgn * L;
  /** Бокс: t — центр вдоль фасада, off — центр наружу от плоскости, wt — размер вдоль фасада, dn — размер наружу. */
  const put = (buf: BoxBuf, t: number, y: number, off: number, wt: number, h: number, dn: number, color: number | null = null) => {
    if (alongX) buf.add(t, y, plane + sgn * off, wt, h, dn, color);
    else buf.add(plane + sgn * off, y, t, dn, h, wt, color);
  };
  const point = (t: number, off: number): [number, number] => (alongX ? [t, plane + sgn * off] : [plane + sgn * off, t]);
  return { put, point, alongX };
}

export interface Core { section: number; x0: number; x1: number; z0: number; z1: number }

export function coresOf(g: BuildingGeometry): Core[] {
  return (g.cores ?? []).map((c) => ({ section: c.section ?? 1, x0: c.x0 ?? 0, x1: c.x1 ?? 0, z0: c.z0 ?? 0, z1: c.z1 ?? 0 }));
}

export function buildSectional(g: BuildingGeometry, units: Unit[]): SectionalModel {
  const cores = coresOf(g);
  const entrances = g.entrances ?? [];
  const wall = new BoxBuf();
  const base = new BoxBuf();
  const plinth = new BoxBuf();
  const trim = new BoxBuf();
  const dark = new BoxBuf();
  const glass = new BoxBuf();
  const roof = new BoxBuf();
  const signs = new BoxBuf();
  const terrace = new BoxBuf();
  const terTex = new Map<TerraceTex, BoxBuf>();
  const panes: Pane[] = [];
  const D = g.depth;
  const gh = g.groundFloorHeight;
  const secs = g.sections;

  // ---- корпус по секциям: стены, пояса, пилястры стыков, парапет, кровля ----
  secs.forEach((s, i) => {
    const len = s.x1 - s.x0;
    const xc = (s.x0 + s.x1) / 2;
    // верхний этаж: у квартир с отступом фасада (v1.11) стена, кровля и парапет стоят глубже
    const bands = terraces().strips(s, units);
    const cut = bands.some((q) => q.front || q.back);
    const topY = sFloor(g, s.floors, s.index).y0;
    if (!cut) wall.add(xc, s.height / 2, 0, len, s.height, D);
    else {
      wall.add(xc, topY / 2, 0, len, topY, D);
      for (const q of bands) wall.add((q.x0 + q.x1) / 2, (topY + s.height) / 2, (q.back - q.front) / 2, q.x1 - q.x0, s.height - topY, D - q.front - q.back);
    }
    // цокольный облицованный этаж (на фасадах front/back)
    plinth.add(xc, gh / 2, D / 2 + 0.03, len, gh, 0.06);
    plinth.add(xc, gh / 2, -D / 2 - 0.03, len, gh, 0.06);
    // межэтажные пояса
    for (let n = 2; n <= s.floors; n++) {
      const y = sFloor(g, n, s.index).y0;
      trim.add(xc, y, D / 2 + 0.04, len, 0.22, 0.09);
      trim.add(xc, y, -D / 2 - 0.04, len, 0.22, 0.09);
    }
    // стыки секций: пилястры по краям секции
    for (const e of [s.x0 + 0.22, s.x1 - 0.22]) {
      const interior = (e < xc ? i > 0 : i < secs.length - 1);
      if (!interior) continue;
      trim.add(e, s.height / 2, D / 2 + 0.06, 0.44, s.height, 0.12);
      trim.add(e, s.height / 2, -D / 2 - 0.06, 0.44, s.height, 0.12);
    }
    // кровля и парапет (там, где сосед ниже или его нет)
    for (const q of bands) roof.add((q.x0 + q.x1) / 2, s.height + 0.03, (q.back - q.front) / 2, q.x1 - q.x0, 0.08, D - 0.3 - q.front - q.back);
    const lower = (nb?: { height: number }) => !nb || nb.height < s.height;
    const ph = 0.75;
    for (const q of bands) {
      const bx = (q.x0 + q.x1) / 2, bw = q.x1 - q.x0, zf = D / 2 - q.front - 0.14, zb = -D / 2 + q.back + 0.14;
      trim.add(bx, s.height + ph / 2, zf, bw, ph, 0.28);
      trim.add(bx, s.height + ph / 2, zb, bw, ph, 0.28);
      trim.add(bx, s.height + ph + 0.04, zf, bw + 0.1, 0.08, 0.4);
      trim.add(bx, s.height + ph + 0.04, zb, bw + 0.1, 0.08, 0.4);
    }
    if (lower(secs[i - 1])) {
      trim.add(s.x0 + 0.14, s.height + ph / 2, 0, 0.28, ph, D - 0.5);
      trim.add(s.x0 + 0.1, s.height + ph + 0.04, 0, 0.4, 0.08, D - 0.3);
    }
    if (lower(secs[i + 1])) {
      trim.add(s.x1 - 0.14, s.height + ph / 2, 0, 0.28, ph, D - 0.5);
      trim.add(s.x1 - 0.1, s.height + ph + 0.04, 0, 0.4, 0.08, D - 0.3);
    }
    // ядро: машинное помещение лифтов, выход на кровлю, вентшахты
    const c = cores.find((k) => k.section === s.index);
    if (c) {
      const cx = (c.x0 + c.x1) / 2;
      const cz = (c.z0 + c.z1) / 2;
      wall.add(cx, s.height + 1.4, cz, c.x1 - c.x0 - 0.8, 2.8, c.z1 - c.z0 - 1.0);
      trim.add(cx, s.height + 2.85, cz, c.x1 - c.x0 - 0.5, 0.18, c.z1 - c.z0 - 0.7);
      dark.add(cx + 1.2, s.height + 0.9, c.z1 - 0.5 - 0.5 + 0.03, 1.0, 1.8, 0.06);
      const busy = (x: number) => units.some((u) => u.terrace?.kind === 'roof' && u.section === s.index && u.side !== 'back' && x > u.terrace.plan[0][0] - 1 && x < u.terrace.plan[1][0] + 1);
      if (!busy(s.x0 + len * 0.2)) trim.add(s.x0 + len * 0.2, s.height + 0.55, D * 0.2, 0.9, 1.1, 0.9);
      if (!busy(s.x0 + len * 0.78)) trim.add(s.x0 + len * 0.78, s.height + 0.55, D * 0.15, 1.4, 1.1, 0.9);
    }
  });

  // ---- ядра и входы со двора (фасад back) ----
  for (const c of cores) {
    const s = secs[c.section - 1];
    const w = c.x1 - c.x0;
    const cx = (c.x0 + c.x1) / 2;
    // вертикальный акцент лестнично-лифтового узла
    base.add(cx, s.height / 2, -D / 2 - 0.1, w, s.height, 0.2);
    // окна лестницы (по одному на межэтажной площадке)
    for (let n = 2; n <= s.floors; n++) {
      const f = sFloor(g, n, c.section);
      signs.add(cx, f.y0 + 1.55, -D / 2 - 0.2 - 0.01, 1.7, 1.3, 0.04, STAIR_GLASS);
      trim.add(cx, f.y0 + 1.55, -D / 2 - 0.2 + 0.0, 1.9, 1.5, 0.04);
    }
  }
  for (const e of entrances) {
    const cx = (e.from + e.to) / 2;
    // дверь, остеклённый тамбур, козырёк, ступени, фонарь
    dark.add(cx, 1.3, -D / 2 - 0.22, 2.6, 2.6, 0.08);
    trim.add(cx, 1.3, -D / 2 - 0.25, 3.0, 2.8, 0.05);
    glass.add(cx, 1.4, -D / 2 - 0.27, 2.4, 2.3, 0.03);
    trim.add(cx, 1.4, -D / 2 - 0.285, 0.1, 2.3, 0.05);
    trim.add(cx, 3.1, -D / 2 - 1.1, 4.8, 0.22, 2.2);
    trim.add(cx - 2.3, 1.55, -D / 2 - 2.05, 0.14, 3.1, 0.14);
    trim.add(cx + 2.3, 1.55, -D / 2 - 2.05, 0.14, 3.1, 0.14);
    trim.add(cx, 0.1, -D / 2 - 0.9, 3.6, 0.2, 1.2);
    trim.add(cx, 0.05, -D / 2 - 1.8, 4.2, 0.1, 0.6);
    // входные окна тыла между подъездами (кладовые, колясочные)
  }
  // тыл первого этажа вне входов: небольшие окна (если на дворе нет коммерции второй линии с витражами)
  const backShops = units.some((u) => u.floor === 1 && u.facade?.some((q) => q.side === 'back')); // коммерция или (v1.11) квартиры
  for (const s of backShops ? [] : secs) {
    for (let x = s.x0 + 1.8; x < s.x1 - 1.0; x += 3.6) {
      if (entrances.some((e) => x > e.from - 1.4 && x < e.to + 1.4)) continue;
      if (units.some((u) => u.floor === 1 && u.category === 'commercial')) {
        signs.add(x, 2.7, -D / 2 - 0.08, 1.2, 0.8, 0.04, STAIR_GLASS);
        trim.add(x, 2.7, -D / 2 - 0.065, 1.4, 1.0, 0.04);
      }
    }
  }

  // ---- квартиры и коммерция: окна по участкам facade ----
  units.forEach((u, ui) => {
    if (!u.facade?.length || u.category === 'parking') return;
    const f = sFloor(g, u.floor, u.section);
    if (u.category === 'commercial') {
      const sp = u.facade[0];
      const side = (sp.side === 'back' ? 'back' : 'front') as FacadeSide;
      const fr = frame(g, side);
      const w = sp.to - sp.from;
      const tc = (sp.from + sp.to) / 2;
      const colr = SIGN_COLORS[Math.floor(hash01(u.id) * SIGN_COLORS.length)];
      if (u.ceiling != null) {
        // контракт 1.6: витраж на всю высоту помещения — от цоколя 0,3 м до потолка; над ним перекрытие с вывеской
        const gTop = u.ceiling - 0.3;
        const gl = gTop - 0.35;
        const y = 0.35 + gl / 2;
        const [px, pz] = fr.point(tc, 0.1);
        panes.push({ unit: ui, position: [px, y, pz], scale: [w - 0.5, gl, 0.16] });
        fr.put(trim, tc, 0.3, 0.07, w - 0.3, 0.2, 0.14);
        fr.put(trim, tc, gTop + 0.05, 0.07, w - 0.3, 0.16, 0.14);
        // импосты через ~1,5 м
        const bays = Math.max(2, Math.round((w - 0.5) / 1.5));
        for (let k = 0; k <= bays; k++) fr.put(trim, sp.from + 0.25 + ((w - 0.5) * k) / bays, y, 0.11, 0.08, gl, 0.2);
        // горизонтальный импост-ригель на 2,4 м
        fr.put(trim, tc, 2.4, 0.1, w - 0.5, 0.06, 0.14);
        const gh1 = gh - u.ceiling;
        fr.put(signs, tc, gTop + 0.3 + gh1 / 2 - 0.05, 0.14, w - 1.4, Math.max(0.35, gh1 + 0.1), 0.16, colr);
        // вход: дверь шириной одного пролёта между импостами
        const bw = (w - 0.5) / bays;
        const dk = Math.floor(bays / 2);
        fr.put(dark, sp.from + 0.25 + bw * (dk + 0.5), 1.15, 0.17, bw * 0.78, 2.3, 0.05);
        return;
      }
      const gl = 3.0;
      const y = 0.5 + gl / 2;
      // витрина: стекло-панель (интерактивная), рама, импосты по ~3 м, вывеска, дверь
      const [px, pz] = fr.point(tc, 0.1);
      panes.push({ unit: ui, position: [px, y, pz], scale: [w - 0.8, gl, 0.16] });
      fr.put(trim, tc, 0.4, 0.07, w - 0.6, 0.2, 0.14);
      fr.put(trim, tc, 0.5 + gl + 0.1, 0.07, w - 0.6, 0.2, 0.14);
      const bays = Math.max(2, Math.round((w - 0.8) / 3));
      for (let k = 0; k <= bays; k++) fr.put(trim, sp.from + 0.4 + ((w - 0.8) * k) / bays, y, 0.11, 0.1, gl, 0.2);
      fr.put(signs, tc, gh - 0.55, 0.14, w - 1.4, 0.7, 0.16, colr);
      fr.put(dark, sp.from + 0.4 + ((w - 0.8) * 0.5) / bays, 1.3, 0.17, ((w - 0.8) / bays) * 0.6, 2.2, 0.05);
      return;
    }
    const winH = Math.min(2.3, f.h - 1.4);
    const ter = u.terrace, terSide = u.side === 'back' ? 'back' : 'front';
    if (ter) {
      const sec = secs[(u.section ?? 1) - 1];
      const y = ter.kind === 'roof' ? sec.height + 0.07 : ter.kind === 'garden' ? 0 : f.y0 + 0.05;
      for (const q of terraces().boxes(ter, { side: u.side, y, seed: u.number })) {
        let buf = q.glass ? glass : terrace;
        if (q.tex) { buf = terTex.get(q.tex) ?? new BoxBuf(); terTex.set(q.tex, buf); }
        // у текстурных частей цвет вершины — оттенок относительно цвета материала
        buf.add((q.x0 + q.x1) / 2, (q.y0 + q.y1) / 2, (q.z0 + q.z1) / 2, q.x1 - q.x0, q.y1 - q.y0, q.z1 - q.z0, q.glass ? null : q.tex ? shadeOf(q.c!, terraces().TEX_REF[q.tex]) : lin(q.c!));
      }
    }
    for (const sp of u.facade) {
      const side = sp.side as FacadeSide;
      const inset = ter?.kind === 'setback' && side === terSide ? ter.depth : 0;
      const fr = frame(g, side, inset);
      const terDoor = ter && ter.kind !== 'roof' && side === terSide ? Math.floor((windowLayout(sp.to - sp.from).centers.length - 1) / 2) : -1;
      const width = sp.to - sp.from;
      const lay = windowLayout(width);
      // лоджия на одном из окон: в квартирах от двух окон, чередуется край по номеру квартиры
      const logIdx = u.floor === 1 || terDoor >= 0 ? -1 : (loggiaIndex(u, width) ?? -1);
      lay.centers.forEach((ct, k) => {
        const t = sp.from + ct;
        const loggia = k === logIdx;
        const door = k === terDoor; // выход на террасу
        const h = door ? 2.35 : loggia ? f.h - 0.7 : winH;
        const yc = door ? f.y0 + 0.12 + h / 2 : loggia ? f.y0 + 0.2 + h / 2 : f.y0 + 0.95 + h / 2;
        const ww = loggia ? Math.min(lay.w, 1.9) : lay.w;
        const [px, pz] = fr.point(t, 0.045);
        panes.push({ unit: ui, position: [px, yc, pz], scale: fr.alongX ? [ww, h, 0.14] : [0.14, h, ww] });
        fr.put(trim, t, yc, 0.05, ww + 0.22, h + 0.22, 0.1);
        const sashes = Math.max(1, Math.round(ww / 1.0));
        for (let m = 1; m < sashes; m++) fr.put(trim, t - ww / 2 + (ww * m) / sashes, yc, 0.1, 0.07, h, 0.12);
        if (!loggia && !door) fr.put(trim, t, yc - h / 2 - 0.1, 0.12, ww + 0.5, 0.08, 0.26);
        if (loggia) {
          const lw = ww + 0.9;
          const depth = 1.3;
          fr.put(base, t, f.y0 + 0.08, depth / 2, lw, 0.16, depth);
          fr.put(base, t, f.y0 + f.h - 0.05, depth / 2, lw, 0.1, depth);
          fr.put(base, t - lw / 2 + 0.07, f.y0 + f.h / 2, depth / 2, 0.14, f.h - 0.16, depth);
          fr.put(base, t + lw / 2 - 0.07, f.y0 + f.h / 2, depth / 2, 0.14, f.h - 0.16, depth);
          fr.put(glass, t, f.y0 + 0.16 + 0.5, depth - 0.02, lw - 0.28, 1.0, 0.04);
          fr.put(trim, t, f.y0 + 1.18, depth - 0.02, lw - 0.1, 0.06, 0.08);
        }
      });
    }
  });

  return {
    wall: wall.build(),
    base: base.build(),
    plinth: plinth.build(),
    trim: trim.build(),
    dark: dark.build(),
    glass: glass.build(),
    roof: roof.build(),
    signs: signs.build(),
    terrace: terrace.build(),
    terraceTex: TERRACE_TEX.filter((k) => terTex.has(k)).map((k) => ({ tex: k, geometry: terTex.get(k)!.build() })),
    panes,
  };
}

/** Рамки подсветки квартиры: по одному боксу на участок фасада (угловая — на двух фасадах). */
export function unitSpanBoxes(g: BuildingGeometry, u: Unit): { pos: [number, number, number]; size: [number, number, number] }[] {
  const f = sFloor(g, u.floor, u.section);
  const out: { pos: [number, number, number]; size: [number, number, number] }[] = [];
  for (const sp of u.facade ?? []) {
    const side = sp.side as FacadeSide;
    const mid = (sp.from + sp.to) / 2;
    const w = sp.to - sp.from - 0.2;
    const h = f.h - 0.3;
    const y = f.y0 + f.h / 2;
    const sgn = side === 'front' || side === 'end' ? 1 : -1;
    if (side === 'front' || side === 'back') out.push({ pos: [mid, y, sgn * (g.depth / 2 - (u.terrace?.kind === 'setback' && (u.side === 'back' ? 'back' : 'front') === side ? u.terrace.depth : 0) + 0.1)], size: [w, h, 0.25] });
    else out.push({ pos: [sgn * (g.length / 2 + 0.1), y, mid], size: [0.25, h, w] });
  }
  return out;
}

