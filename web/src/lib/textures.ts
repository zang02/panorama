/* Процедурные PBR-текстуры фасадов (canvas, без сети): серый узор albedo, он же карта рельефа.
   Цвет материала задаётся в material.color и умножается на узор, поэтому один набор текстур годится для любого цвета. */
import { useEffect, useState } from 'react';
import * as THREE from 'three';
import { invalidate } from '@react-three/fiber';
import type { MaterialKey } from './layout';
import { serverUrl } from './base';
import { currentProfile, useQuality } from './quality';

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

/** АКП: кассеты 1,2 × 3 м со швами 15 мм. Тайл — 6 × 6 м (5 × 2 кассеты), canvas 512 px, поэтому у текстуры repeat = 1/3. */
function acp(seed: number): [HTMLCanvasElement, HTMLCanvasElement] {
  const rand = rng(seed);
  const S = 512;
  const mk = (): [HTMLCanvasElement, CanvasRenderingContext2D] => {
    const c = document.createElement('canvas');
    c.width = c.height = S;
    return [c, c.getContext('2d')!];
  };
  const [c, g] = mk();
  const [h, hg] = mk();
  const cw = S / 5;
  const ch = S / 2;
  hg.fillStyle = gray(0.85);
  hg.fillRect(0, 0, S, S);
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < 2; j++) {
      // лёгкая разница тона кассет и продольный блик
      const tone = 0.9 + rand() * 0.08;
      const gr = g.createLinearGradient(i * cw, 0, (i + 1) * cw, 0);
      gr.addColorStop(0, gray(tone - 0.04));
      gr.addColorStop(0.5, gray(tone + 0.03));
      gr.addColorStop(1, gray(tone - 0.05));
      g.fillStyle = gr;
      g.fillRect(i * cw, j * ch, cw, ch);
    }
  }
  // швы 15 мм = 1,3 px при 85 px/м: рисуем 2 px тёмной линии
  g.fillStyle = gray(0.42);
  hg.fillStyle = gray(0.05);
  for (let i = 0; i <= 5; i++) { g.fillRect(i * cw - 1, 0, 2, S); hg.fillRect(i * cw - 1, 0, 2, S); }
  for (let j = 0; j <= 2; j++) { g.fillRect(0, j * ch - 1, S, 2); hg.fillRect(0, j * ch - 1, S, 2); }
  return [c, h];
}

/** Полированный гранит: мелкая крапчатость. */
function granite(seed: number): [HTMLCanvasElement, HTMLCanvasElement] {
  const rand = rng(seed);
  const [c, g] = canvas();
  const [h, hg] = canvas();
  g.fillStyle = gray(0.86);
  g.fillRect(0, 0, SIZE, SIZE);
  hg.fillStyle = gray(0.5);
  hg.fillRect(0, 0, SIZE, SIZE);
  for (let i = 0; i < 5200; i++) {
    const dark = rand() > 0.45;
    const v = dark ? 0.35 + rand() * 0.3 : 0.98;
    g.fillStyle = `rgba(${Math.round(v * 255)},${Math.round(v * 255)},${Math.round(v * 255)},${0.35 + rand() * 0.5})`;
    const r = 0.6 + rand() * 1.4;
    g.fillRect(rand() * SIZE, rand() * SIZE, r, r);
  }
  // плиты 1 × 1 м по 2-метровому тайлу: тонкие швы
  g.fillStyle = gray(0.55);
  hg.fillStyle = gray(0.25);
  for (const [x, y, w, hh] of [[0, 0, SIZE, 2], [0, SIZE / 2, SIZE, 2], [0, 0, 2, SIZE], [SIZE / 2, 0, 2, SIZE]]) { g.fillRect(x, y, w, hh); hg.fillRect(x, y, w, hh); }
  return [c, h];
}

/** Декоративная штукатурка «короед»: мелкая фактура и вертикальные борозды. */
function plaster(seed: number): [HTMLCanvasElement, HTMLCanvasElement] {
  const rand = rng(seed);
  const [c, g] = canvas();
  const [h, hg] = canvas();
  g.fillStyle = gray(0.88);
  g.fillRect(0, 0, SIZE, SIZE);
  hg.fillStyle = gray(0.5);
  hg.fillRect(0, 0, SIZE, SIZE);
  noise(g, rand, 0.14, 3000);
  for (let i = 0; i < 520; i++) {
    const x = rand() * SIZE;
    const y = rand() * SIZE;
    const len = 6 + rand() * 26;
    const dark = rand() > 0.4;
    g.strokeStyle = dark ? `rgba(60,50,40,${0.12 + rand() * 0.14})` : `rgba(255,255,255,${0.14 + rand() * 0.14})`;
    hg.strokeStyle = dark ? `rgba(0,0,0,${0.4 + rand() * 0.3})` : `rgba(255,255,255,${0.4 + rand() * 0.3})`;
    g.lineWidth = hg.lineWidth = 1 + rand() * 1.4;
    for (const ctx of [g, hg]) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rand() - 0.5) * 2, y + len); ctx.stroke(); }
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
    : key === 'acp' ? acp(61)
    : key === 'granite' ? granite(67)
    : key === 'plaster' ? plaster(73)
    : curtain(59);
  const tex = { map: toTex(c, true), bump: toTex(h, false) };
  // АКП: тайл 6 м при UV 2 м на единицу
  if (key === 'acp') { tex.map.repeat.set(1 / 3, 1 / 3); tex.bump.repeat.set(1 / 3, 1 / 3); }
  cache.set(key, tex);
  return tex;
}

/** Масштабирует UV граней BoxGeometry так, чтобы тайл текстуры занимал TILE_M метров на любой грани. */
export function scaleBoxUV(geo: THREE.BoxGeometry, w: number, h: number, d: number, tile = TILE_M): THREE.BoxGeometry {
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  // порядок граней BoxGeometry: +x, -x, +y, -y, +z, -z, по 4 вершины
  const dims: [number, number][] = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v;
      uv.setXY(i, (uv.getX(i) * dims[f][0]) / tile, (uv.getY(i) * dims[f][1]) / tile);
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

/* ---------- фото-текстуры CC0 (assets/textures, отдаются бэкендом по /static/textures/<id>/*.jpg) ---------- */

/** Сторона тайла в метрах по каталогу assets/textures/catalog.json (подогнано по виду). */
export const PHOTO_SIZE_M: Record<string, [number, number]> = {
  'brick-red': [1.8, 1.8], 'brick-dark': [2.0, 2.0], 'stone-masonry': [1.6, 1.6], 'stone-blocks': [2.0, 2.0],
  'concrete-smooth': [2.0, 1.0], 'concrete-rough': [1.5, 1.5], 'cladding-grey': [1.0, 1.0], 'asphalt-road': [6.0, 6.0],
  'paving-grey': [1.2, 1.2], 'tiles-sand': [1.5, 1.5], 'roof-tiles': [1.0, 1.0], 'steel-corrugated': [2.0, 1.0],
  grass: [2.0, 2.0], 'rubber-play': [1.0, 1.0],
  'garden-grass': [2.0, 2.0], 'terrace-wood': [1.6, 1.6], 'paving-cobble': [2.0, 2.0], 'hedge-leaves': [1.2, 1.2],
};

/** Фото-режим включён по умолчанию; «лёгкая графика» — параметр ?tex=0 (в строке запроса или после #). */
export function texturesOn(): boolean {
  if (typeof location === 'undefined') return false;
  const q = (location.search + '&' + (location.hash.split('?')[1] ?? '')).replace(/^\?/, '');
  return new URLSearchParams(q).get('tex') !== '0';
}

interface PhotoSet { map: THREE.Texture; normalMap?: THREE.Texture; roughnessMap?: THREE.Texture }
const photoSets = new Map<string, Promise<PhotoSet | null>>();
const clones = new Map<string, PhotoSet>();
const loader = new THREE.TextureLoader();
const BASE = serverUrl('/static/textures');

function loadTex(id: string, name: string, srgb: boolean): Promise<THREE.Texture | undefined> {
  // таймаут: на плохой сети текстура не должна навсегда оставлять сцену без фото-материалов (остаётся процедурный вариант)
  return new Promise((res) => {
    const timer = window.setTimeout(() => res(undefined), 25_000);
    loader.load(`${BASE}/${id}/${name}.jpg`, (t) => {
      window.clearTimeout(timer);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = currentProfile().dpr > 1.3 ? 8 : 2;
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      res(t);
    }, undefined, () => { window.clearTimeout(timer); res(undefined); });
  });
}

/** Ленивая загрузка набора color + normal + rough с кэшем по id; null — цвет не загрузился (остаётся процедурный материал). */
export function loadPhotoSet(id: string): Promise<PhotoSet | null> {
  let p = photoSets.get(id);
  if (!p) {
    p = Promise.all([loadTex(id, 'color', true), loadTex(id, 'normal', false), loadTex(id, 'rough', false)])
      .then(([map, normalMap, roughnessMap]) => (map ? { map, normalMap, roughnessMap } : null));
    photoSets.set(id, p);
  }
  return p;
}

/** Копия набора с повтором rx × ry на UV-единицу (изображение общее, у копии свой repeat). */
function withRepeat(id: string, set: PhotoSet, rx: number, ry: number): PhotoSet {
  const key = `${id}:${rx.toFixed(4)}:${ry.toFixed(4)}`;
  let hit = clones.get(key);
  if (hit) return hit;
  const c = (t?: THREE.Texture) => {
    if (!t) return undefined;
    const k = t.clone();
    k.repeat.set(rx, ry);
    k.needsUpdate = true;
    return k;
  };
  hit = { map: c(set.map)!, normalMap: c(set.normalMap), roughnessMap: c(set.roughnessMap) };
  clones.set(key, hit);
  return hit;
}

/** Материалы с картой нормалей: при смене качества («экономия», авто-снижение) нормали включаются и выключаются на лету. */
const normalized = new Set<WeakRef<{ mat: THREE.MeshStandardMaterial; map: THREE.Texture }>>();
function syncNormals(on: boolean) {
  for (const ref of normalized) {
    const it = ref.deref();
    if (!it) { normalized.delete(ref); continue; }
    const next = on ? it.map : null;
    if (it.mat.normalMap !== next) {
      it.mat.normalMap = next;
      it.mat.needsUpdate = true;
    }
  }
  invalidate();
}
let normalsOn = currentProfile().normals;
useQuality.subscribe((s) => {
  const on = currentProfile(s).normals;
  if (on !== normalsOn) {
    normalsOn = on;
    syncNormals(on);
  }
});

export interface PhotoOpts {
  /** Метров на единицу UV (по умолчанию 1 — UV уже в метрах); для граней со scaleBoxUV — TILE_M. */
  uvMeters?: number;
  /** Доля цвета материала в оттенке: color = lerp(белый, цвет, k). Не задана — цвет не меняется. */
  tint?: number;
  /** Нормали (в паркинге можно отключить). */
  normal?: boolean;
  normalScale?: number;
  /** Множитель шероховатости к карте. */
  roughness?: number;
}

/** Подменяет процедурные карты материала на фото-текстуру id, когда она загрузится. Без ?tex=0 и при сбое загрузки ничего не меняет. */
export function applyPhoto<M extends THREE.MeshStandardMaterial>(mat: M, id: string, o: PhotoOpts = {}): M {
  if (!texturesOn()) return mat;
  const sz = PHOTO_SIZE_M[id] ?? [2, 2];
  const um = o.uvMeters ?? 1;
  const base = mat.color.clone();
  loadPhotoSet(id).then((set) => {
    if (!set) return;
    const s = withRepeat(id, set, um / sz[0], um / sz[1]);
    mat.map = s.map;
    mat.bumpMap = null;
    if (o.normal !== false && s.normalMap) {
      mat.normalMap = currentProfile().normals ? s.normalMap : null;
      mat.normalScale.set(o.normalScale ?? 1, o.normalScale ?? 1);
      normalized.add(new WeakRef({ mat, map: s.normalMap }));
    }
    if (s.roughnessMap) {
      mat.roughnessMap = s.roughnessMap;
      mat.roughness = o.roughness ?? 1;
    }
    if (o.tint !== undefined) mat.color.set(0xffffff).lerp(base, o.tint);
    mat.needsUpdate = true;
    invalidate();
  });
  return mat;
}

/** Задаёт UV граней плоского прямоугольника в метрах (для PlaneGeometry w × h). */
export function planeMetersUV(geo: THREE.PlaneGeometry, w: number, h: number): THREE.PlaneGeometry {
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * h);
  uv.needsUpdate = true;
  return geo;
}

/** true, когда фото-набор id включён и загружен (например, чтобы скрыть процедурную разметку под фото-разметкой). */
export function usePhotoReady(id: string): boolean {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    let live = true;
    if (texturesOn()) loadPhotoSet(id).then((s) => live && setOk(!!s));
    return () => { live = false; };
  }, [id]);
  return ok;
}

/** UV верхней грани BoxGeometry в метрах: v — вдоль оси (axis 'x' или 'z'), u — поперёк; ширина width растягивается ровно на один тайл tile метров. */
export function roadTopUV(geo: THREE.BoxGeometry, axis: 'x' | 'z', width: number, tile: number): THREE.BoxGeometry {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 8; i < 12; i++) {
    const across = axis === 'z' ? pos.getX(i) : pos.getZ(i);
    const along = axis === 'z' ? pos.getZ(i) : pos.getX(i);
    uv.setXY(i, (across / width + 0.5) * tile, along);
  }
  uv.needsUpdate = true;
  return geo;
}
