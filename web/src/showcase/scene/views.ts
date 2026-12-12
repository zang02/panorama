/* Точки обзора 360°: камера на окружности вокруг центра застройки (параметры — как у камеры облёта рендера). */
import type { Building } from '../../api/client';
import { FH, GFH, buildingTop, flybyCamera, flybyRig, geoOf, unitAnchor, type Vec3 } from '../../lib/layout';
import type { Unit } from '../../api/client';

export const VIEW_STEP = 45;

export interface ViewPreset {
  id: string;
  label: string;
  az: number;
  el: number;
  k: number;
}

export const PRESETS: ViewPreset[] = [
  { id: 'overview', label: 'Обзор', az: 35, el: 21, k: 1.45 },
  { id: 'front', label: 'Фасады', az: 0, el: 12, k: 1.15 },
  { id: 'top', label: 'Сверху', az: 20, el: 72, k: 1.25 },
];

export function viewAt(buildings: Building[], az: number, el: number, k: number) {
  const rig = flybyRig(buildings);
  // узкий экран (телефон): отодвигаем камеру, чтобы квартал помещался по ширине
  const aspect = typeof window === 'undefined' ? 1.6 : window.innerWidth / Math.max(1, window.innerHeight);
  const wide = Math.min(1.9, Math.max(1, Math.pow(1.1 / aspect, 0.65)));
  const v = flybyCamera({ ...rig, R: rig.R * k * wide }, az, el);
  return v;
}

/** Камера для крупного плана ячейки: смотрим на неё с фасада. */
export function focusOn(b: Building, u: Unit): { pos: Vec3; target: Vec3 } {
  const { pos, normal } = unitAnchor(b, u);
  if (b.kind === 'parking' && b.ptype !== 'above') return { pos: [pos[0] + 10, pos[1] + 34, pos[2] + 18], target: [pos[0], 0, pos[2]] };
  // Квартира в центре кадра, корпус и соседи видны. Камера выше соседних зданий (~25° вниз),
  // чтобы низкие корпуса и паркинги перед фасадом не закрывали вид. Дистанция растёт с высотой корпуса.
  const height = geoOf(b) ? buildingTop(b) : GFH + b.floors * FH;
  const dist = b.kind === 'parking' ? 40 : Math.max(58, height * 1.5);
  const side = dist * 0.3; // ракурс в три четверти, а не в лоб
  return {
    pos: [pos[0] + normal[0] * dist + normal[2] * side, pos[1] + dist * 0.45, pos[2] + normal[2] * dist - normal[0] * side],
    target: pos,
  };
}
