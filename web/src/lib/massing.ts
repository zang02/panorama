/* Упрощённые объёмы корпусов соседних ЖК района: стена секции с цветом фасада, цоколь, ленты окон по этажам, парапет.
   Всё одной геометрией на ЖК (цвет — вершинами), без балконов, входных групп и деталей. */
import * as THREE from 'three';
import type { Building } from '../api/client';
import { MATERIALS, PIVOT_Y, geoOf, rotAngle } from './layout';

class Boxes {
  pos: number[] = [];
  nor: number[] = [];
  col: number[] = [];
  idx: number[] = [];
  n = 0;
  constructor(private readonly rot: number, private readonly ox: number, private readonly oy: number, private readonly oz: number) {}

  /** Бокс в системе корпуса: центр (cx, cy, cz) и размеры, цвет 0xRRGGBB; faces — какие грани писать (экономия: низ не нужен). */
  add(cx: number, cy: number, cz: number, w: number, h: number, d: number, color: number, skipBottom = true) {
    const c = Math.cos(this.rot);
    const s = Math.sin(this.rot);
    const r = ((color >> 16) & 255) / 255;
    const g = ((color >> 8) & 255) / 255;
    const b = (color & 255) / 255;
    const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - h / 2, y1 = cy + h / 2, z0 = cz - d / 2, z1 = cz + d / 2;
    const faces: [number[][], [number, number, number]][] = [
      [[[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0]],
      [[[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0]],
      [[[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0]],
      [[[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1]],
      [[[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1]],
    ];
    if (!skipBottom) faces.push([[[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0]]);
    for (const [vs, nrm] of faces) {
      for (const v of vs) {
        // поворот вокруг Y как у Object3D.rotation.y: x' = x·cos + z·sin, z' = −x·sin + z·cos
        this.pos.push(this.ox + v[0] * c + v[2] * s, this.oy + v[1], this.oz - v[0] * s + v[2] * c);
        this.nor.push(nrm[0] * c + nrm[2] * s, nrm[1], -nrm[0] * s + nrm[2] * c);
        this.col.push(r, g, b);
      }
      const o = this.n;
      this.idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
      this.n += 4;
    }
  }
}

export interface MassingOptions {
  /** false — только ленты окон (стены рисует подробная модель). */
  walls?: boolean;
}

const mix = (a: number, b: number, t: number) => new THREE.Color(a).lerp(new THREE.Color(b), t).getHex();

/** Объёмы корпусов (жилых, с geometry) одним мешем в мировых координатах. null — нечего рисовать. */
export function buildMassing(buildings: Building[], opts: MassingOptions = {}): THREE.BufferGeometry | null {
  const walls = opts.walls !== false;
  const all: Boxes[] = [];
  for (const b of buildings) {
    const g = geoOf(b);
    if (!g) continue;
    const m = MATERIALS[b.material] ?? MATERIALS.glass;
    const core = b.color ?? m.core;
    const plinth = mix(core, m.trim, 0.45);
    const glass = mix(m.glass, 0x1f2a3a, 0.62);
    const roof = mix(core, 0x4a4f55, 0.55);
    const bx = new Boxes(rotAngle(b.rot), b.x, PIVOT_Y, b.z);
    const D = g.depth;
    for (const sec of g.sections) {
      const L = sec.x1 - sec.x0;
      const cx = (sec.x0 + sec.x1) / 2;
      const H = sec.height;
      const ys = sec.floorY?.length ? sec.floorY : Array.from({ length: sec.floors + 1 }, (_, i) => (i === 0 ? 0 : g.groundFloorHeight + (i - 1) * g.floorHeight));
      if (walls) {
        bx.add(cx, H / 2, 0, L, H, D, core);
        bx.add(cx, 0.6, 0, L + 0.3, 1.2, D + 0.3, plinth);
        bx.add(cx, H + 0.2, 0, L + 0.3, 0.4, D + 0.3, roof);
      }
      for (let f = 1; f <= sec.floors; f++) {
        const y0 = ys[f - 1];
        const y1 = ys[f] ?? y0 + g.floorHeight;
        const h = y1 - y0;
        const shop = f === 1 && g.groundCommercial;
        const bh = h * (shop ? 0.66 : 0.46);
        const bw = Math.max(2, L - (shop ? 2 : 3.2));
        const yc = y0 + h * (shop ? 0.5 : 0.56);
        for (const sgn of [1, -1]) bx.add(cx, yc, sgn * (D / 2 + 0.05), bw, bh, 0.12, glass);
      }
    }
    all.push(bx);
  }
  const pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [];
  let off = 0;
  for (const bx of all) {
    pos.push(...bx.pos);
    nor.push(...bx.nor);
    col.push(...bx.col);
    for (const i of bx.idx) idx.push(i + off);
    off += bx.n;
  }
  if (!pos.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  return geo;
}
