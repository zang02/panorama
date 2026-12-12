/* Процедурные PBR-текстуры фасадов (canvas, без сети): серый узор albedo, он же карта рельефа.
   Цвет материала задаётся в material.color и умножается на узор, поэтому один набор текстур годится для любого цвета. */
import * as THREE from 'three';
import type { MaterialKey } from './layout';

/** Размер одного тайла текстуры в метрах. */
export const TILE_M = 2;
const SIZE = 256;

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const gray = (v: number) => {
  const c = Math.round(Math.max(0, Math.min(1, v)) * 255);
  return `rgb(${c},${c},${c})`;
};

function canvas(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = c.height = SIZE;
  return [c, c.getContext('2d')!];
}

function noise(g: CanvasRenderingContext2D, rand: () => number, amount: number, count: number) {
  for (let i = 0; i < count; i++) {
    const v = rand() > 0.5 ? 255 : 0;
    g.fillStyle = `rgba(${v},${v},${v},${amount * rand()})`;
    g.fillRect(rand() * SIZE, rand() * SIZE, 1 + rand() * 2, 1 + rand() * 2);
  }
}

/** Кладка: rows рядов на тайл, perRow элементов в ряду, joint — толщина шва (px), spread — разброс тона элементов. */
function masonry(rows: number, perRow: number, joint: number, spread: number, seed: number): [HTMLCanvasElement, HTMLCanvasElement] {
  const rand = rng(seed);
  const [c, g] = canvas();
  const [h, hg] = canvas();
  g.fillStyle = gray(0.5);
  g.fillRect(0, 0, SIZE, SIZE);
  hg.fillStyle = gray(0.1);
  hg.fillRect(0, 0, SIZE, SIZE);
  const rh = SIZE / rows;
  const bw = SIZE / perRow;
  for (let r = 0; r < rows; r++) {
    const off = r % 2 ? bw / 2 : 0;
    for (let i = -1; i <= perRow; i++) {
      const x = i * bw + off;
      const tone = 0.82 + rand() * spread;
      g.fillStyle = gray(tone);
      g.fillRect(x + joint / 2, r * rh + joint / 2, bw - joint, rh - joint);
      hg.fillStyle = gray(0.75 + rand() * 0.2);
      hg.fillRect(x + joint / 2, r * rh + joint / 2, bw - joint, rh - joint);
    }
  }
  noise(g, rand, 0.12, 900);
  return [c, h];
}

function concrete(seed: number): [HTMLCanvasElement, HTMLCanvasElement] {
  const rand = rng(seed);
  const [c, g] = canvas();
  const [h, hg] = canvas();
  g.fillStyle = gray(0.9);
  g.fillRect(0, 0, SIZE, SIZE);
  hg.fillStyle = gray(0.8);
  hg.fillRect(0, 0, SIZE, SIZE);
  noise(g, rand, 0.18, 2600);
  noise(hg, rand, 0.2, 1500);
  // швы панелей
  g.fillStyle = gray(0.55);
  hg.fillStyle = gray(0.2);
  for (const [x, y, w, hh] of [[0, 0, SIZE, 3], [0, SIZE / 2, SIZE, 3], [0, 0, 3, SIZE], [SIZE / 2, 0, 3, SIZE]]) {
    g.fillRect(x, y, w, hh);
    hg.fillRect(x, y, w, hh);
  }
  return [c, h];
}

function stone(seed: number): [HTMLCanvasElement, HTMLCanvasElement] {
  const [c, h] = masonry(6, 3, 3, 0.16, seed);
  const rand = rng(seed + 7);
  const g = c.getContext('2d')!;
  for (let i = 0; i < 18; i++) {
    g.strokeStyle = `rgba(0,0,0,${0.04 + rand() * 0.06})`;
    g.lineWidth = 1;
    g.beginPath();
    const x = rand() * SIZE;
    const y = rand() * SIZE;
    g.moveTo(x, y);
    g.lineTo(x + (rand() - 0.5) * 40, y + (rand() - 0.5) * 12);
    g.stroke();
  }
  return [c, h];
}

/** Навесной фасад: рамы-импосты и лёгкая неравномерность отражений. */
function curtain(seed: number): [HTMLCanvasElement, HTMLCanvasElement] {
  const rand = rng(seed);
  const [c, g] = canvas();
  const [h, hg] = canvas();
  hg.fillStyle = gray(0.7);
  hg.fillRect(0, 0, SIZE, SIZE);
  const n = 4;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      g.fillStyle = gray(0.78 + rand() * 0.2);
      g.fillRect((i * SIZE) / n + 2, (j * SIZE) / n + 2, SIZE / n - 4, SIZE / n - 4);
    }
  }
  g.fillStyle = gray(0.35);
  hg.fillStyle = gray(0.1);
  for (let i = 0; i <= n; i++) {
    g.fillRect((i * SIZE) / n - 2, 0, 4, SIZE);
    g.fillRect(0, (i * SIZE) / n - 2, SIZE, 4);
    hg.fillRect((i * SIZE) / n - 2, 0, 4, SIZE);
    hg.fillRect(0, (i * SIZE) / n - 2, SIZE, 4);
  }
  return [c, h];
}

export interface WallTextures {
  map: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
}

const cache = new Map<MaterialKey, WallTextures>();

function toTex(c: HTMLCanvasElement, srgb: boolean): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return t;
}

export function wallTextures(key: MaterialKey): WallTextures {
  const hit = cache.get(key);
  if (hit) return hit;
  const [c, h] =
    key === 'brick' ? masonry(13, 4, 3, 0.18, 11)
    : key === 'clinker' ? masonry(10, 3, 3, 0.22, 23)
    : key === 'stone' ? stone(31)
    : key === 'concrete' ? concrete(47)
    : curtain(59);
  const tex = { map: toTex(c, true), bump: toTex(h, false) };
  cache.set(key, tex);
  return tex;
}

/** Масштабирует UV граней BoxGeometry так, чтобы тайл текстуры занимал TILE_M метров на любой грани. */
export function scaleBoxUV(geo: THREE.BoxGeometry, w: number, h: number, d: number): THREE.BoxGeometry {
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  // порядок граней BoxGeometry: +x, -x, +y, -y, +z, -z, по 4 вершины
  const dims: [number, number][] = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v;
      uv.setXY(i, (uv.getX(i) * dims[f][0]) / TILE_M, (uv.getY(i) * dims[f][1]) / TILE_M);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

/** Радиальный градиент земли: газон в центре площадки переходит в светлое «макетное» основание. */
export function groundTexture(inner: string, outer: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(256, 256, 40, 256, 256, 256);
  gr.addColorStop(0, inner);
  gr.addColorStop(0.45, outer);
  gr.addColorStop(1, outer);
  g.fillStyle = gr;
  g.fillRect(0, 0, 512, 512);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
