/* Сборка статической геометрии корпусов (слияние в одну сетку на материал): оболочка, обрамление, остекление тыла. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Building } from '../../api/client';
import { FH, GFH, dims, floorBand, lshapeWing, residentialHeight, shellWidth, shrinkAt, SLOT } from '../../lib/layout';
import { scaleBoxUV } from '../../lib/textures';

function box(w: number, h: number, d: number, x: number, y: number, z: number, uv = false): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  if (uv) scaleBoxUV(g, w, h, d);
  g.translate(x, y, z);
  return g;
}

export interface ResidentialGeometry {
  wall: THREE.BufferGeometry;
  trim: THREE.BufferGeometry;
  glass: THREE.BufferGeometry;
  door: THREE.BufferGeometry;
}

/** Корпус в локальных координатах (pivot на отметке PIVOT_Y). Размеры и позиции — как residential.js прототипа. */
export function buildResidential(b: Building): ResidentialGeometry {
  const { bd } = dims(b);
  const bw = shellWidth(b);
  const h = residentialHeight(b);
  const wall: THREE.BufferGeometry[] = [];
  const trim: THREE.BufferGeometry[] = [];
  const glass: THREE.BufferGeometry[] = [];

  trim.push(box(bw + 1.4, 0.6, bd + 1.4, 0, 0.3, 0)); // цоколь-плита

  // оболочка: у террасного каркаса этажи отступают от фасада ступенями
  if (b.frame === 'terraced') {
    for (let f = 1; f <= b.floors; f++) {
      const band = floorBand(f);
      const s = shrinkAt(b, f);
      wall.push(box(bw - 0.4, band.h, bd - 0.4 - s, 0, band.yc, -s / 2, true));
    }
  } else {
    wall.push(box(bw - 0.4, h, bd - 0.4, 0, h / 2 + 0.3, 0, true));
  }
  if (b.frame === 'lshape') {
    const wing = lshapeWing(b);
    wall.push(box(wing.w, h * 0.62, wing.d, wing.x, (h * 0.62) / 2 + 0.3, wing.z, true));
    trim.push(box(wing.w + 0.5, 0.4, wing.d + 0.5, wing.x, h * 0.62 + 0.4, wing.z));
  }

  // пилястры между секциями
  for (let i = 0; i <= (b.perFloor ?? 1); i++) {
    const px = -((b.perFloor ?? 1) * SLOT) / 2 + i * SLOT;
    if (b.frame === 'terraced') {
      for (let f = 1; f <= b.floors; f++) {
        const band = floorBand(f);
        const s = shrinkAt(b, f);
        trim.push(box(0.34, band.h, bd + 0.1 - s, px, band.yc, -s / 2));
      }
    } else {
      trim.push(box(0.34, h, bd + 0.1, px, h / 2 + 0.3, 0));
    }
  }
  // межэтажные пояса
  for (let f = 1; f < b.floors; f++) {
    const y = 0.3 + GFH + (f - 1) * FH;
    const s = shrinkAt(b, f + 1);
    trim.push(box(bw + 0.3, 0.18, bd + 0.3 - s, 0, y, -s / 2));
  }
  const top = shrinkAt(b, b.floors);
  trim.push(box(bw + 0.6, 0.5, bd + 0.6 - top, 0, h + 0.3, -top / 2)); // карниз кровли
  wall.push(box(bw * 0.4, 1.2, (bd - top) * 0.4, bw * 0.2, h + 1.1, -top / 2, true)); // технический этаж
  trim.push(box(3.4, 0.2, 1.6, 0, 3, bd / 2 + 0.7)); // козырёк входа

  // остекление тыла
  for (let f = 1; f <= b.floors; f++) {
    const band = floorBand(f);
    glass.push(box(bw * 0.82, band.h * 0.52, 0.1, 0, band.yc, -bd / 2 - 0.02));
  }

  const door = box(2.2, 2.6, 0.3, 0, 1.6, bd / 2 + 0.05);
  const merge = (list: THREE.BufferGeometry[]) => {
    const m = mergeGeometries(list, false)!;
    list.forEach((g) => g.dispose());
    return m;
  };
  return { wall: merge(wall), trim: merge(trim), glass: merge(glass), door };
}
