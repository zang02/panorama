/* Внешний вид ячеек объектов в 3D: цвет и свечение по статусу, фильтрам, наведению и выбору. */
import * as THREE from 'three';
import type { Unit } from '../../api/client';
import { MATERIALS, type MaterialKey } from '../../lib/layout';
import { SELECT_COLOR, STATUS } from '../../lib/status';
import type { ColorMode } from '../store';
import { SUN_COLOR, type SunClass } from '../../lib/sun';

export interface Paint {
  color: THREE.Color;
  /** Свечение: цвет уже умножен на силу. */
  emit: THREE.Color;
}

export interface PaintContext {
  colorMode: ColorMode;
  matched: boolean;
  hovered: boolean;
  selected: boolean;
  material: MaterialKey;
  /** Режим «Солнце»: класс инсоляции квартиры (окраска вместо статуса). */
  sun?: SunClass | null;
}

const SELECT = new THREE.Color(SELECT_COLOR);
const DIM = new THREE.Color(0x1b2433);
const WHITE = new THREE.Color(0xffffff);
const SHOP = new THREE.Color(0xe8d2a8);
const PARK = new THREE.Color(0x5a6470);
const tmp = new THREE.Color();

/** Стабильный псевдослучайный 0..1 по строке (id объекта) — разнообразие «жизни» в окнах. */
export function hash01(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10000) / 10000;
}

export function paintUnit(u: Unit, c: PaintContext, out: Paint): void {
  const status = new THREE.Color(STATUS[u.status].hex);
  if (c.selected) {
    out.color.copy(SELECT);
    out.emit.copy(SELECT).multiplyScalar(0.55);
    return;
  }
  if (c.hovered) {
    out.color.copy(status).lerp(WHITE, 0.15);
    out.emit.copy(status).multiplyScalar(0.6);
    return;
  }
  const j = hash01(u.id);
  if (c.sun && c.matched) {
    tmp.set(SUN_COLOR[c.sun]);
    out.color.copy(tmp).multiplyScalar(0.92 + j * 0.08);
    out.emit.copy(tmp).multiplyScalar(c.sun === 'shade' ? 0.12 : 0.3);
    return;
  }
  if (c.colorMode === 'status' && c.matched) {
    out.color.copy(status).multiplyScalar(0.8 + j * 0.12);
    out.emit.copy(status).multiplyScalar(0.2);
    return;
  }
  // стекло: тёмное, с отражением неба из окружения; по статусу — приглушённое
  if (u.category === 'parking') out.color.copy(PARK);
  else if (u.category === 'commercial') out.color.copy(SHOP).lerp(DIM, 0.45).multiplyScalar(0.7 + j * 0.2);
  else {
    tmp.setHex(c.material === 'glass' ? MATERIALS.glass.glass : 0x7d98ae);
    out.color.copy(tmp).multiplyScalar(0.3 + j * 0.2);
    if (c.colorMode === 'status') out.color.lerp(DIM, 0.45);
  }
  out.emit.setRGB(0, 0, 0);
}
