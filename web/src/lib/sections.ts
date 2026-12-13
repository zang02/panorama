/* Планировки по реальным контурам квартир (контракт 1.2): раскладка комнат в прямоугольнике плана и окон на фасаде.
   Единая для 3D (окна), карточки и вида этажа. Координаты — метры в системе корпуса. */
import type { Unit } from '../api/client';

export interface WinLayout {
  n: number;
  w: number;
  /** Центры окон от начала участка, м. */
  centers: number[];
}

/** Раскладка окон квартиры на участке фасада: поля 0,35 м у границ, окно до 2,7 м, просвет между окнами ≥ 0,75 м. */
export function windowLayout(width: number): WinLayout {
  const usable = width - 0.7;
  const n = Math.max(1, Math.round(usable / 2.7));
  const cell = usable / n;
  const w = Math.min(2.7, cell - 0.75);
  return { n, w, centers: Array.from({ length: n }, (_, i) => 0.35 + cell * (i + 0.5)) };
}

/** Есть ли у квартиры лоджия на окне с номером; правило общее для 3D и планов. */
export function loggiaIndex(u: Pick<Unit, 'rooms' | 'idx' | 'side' | 'category'>, spanWidth: number): number | null {
  if (u.category !== 'apartment' || (u.side !== 'front' && u.side !== 'back')) return null;
  const lay = windowLayout(spanWidth);
  if (lay.n < 2 || !(u.rooms >= 2 || u.idx % 2 === 0)) return null;
  return u.idx % 2 === 0 ? lay.n - 1 : 0;
}

export interface Room {
  /** Прямоугольник в долях ширины u (0..1) вдоль фасада и глубины v от фасада (0) к коридору (1). */
  u0: number;
  u1: number;
  v0: number;
  v1: number;
  name: string;
}

/** Комнаты в долях: фасадная зона (жилые комнаты и кухня) и входная (прихожая, санузлы) у коридора. */
export function roomLayout(rooms: number, through: boolean): Room[] {
  const mk = (list: [number, number, number, number, string][]): Room[] => list.map(([u0, u1, v0, v1, name]) => ({ u0, u1, v0, v1, name }));
  if (through) {
    // сквозная: фасад front сверху, back снизу, посередине холл и санузлы
    return mk([
      [0, 0.42, 0, 0.4, 'Гостиная'], [0.42, 0.72, 0, 0.4, 'Кухня'], [0.72, 1, 0, 0.4, 'Кабинет'],
      [0, 0.34, 0.4, 0.62, 'Холл'], [0.34, 0.67, 0.4, 0.62, 'С/у'], [0.67, 1, 0.4, 0.62, 'Гардероб'],
      [0, 0.34, 0.62, 1, 'Спальня'], [0.34, 0.68, 0.62, 1, 'Спальня'], [0.68, 1, 0.62, 1, 'Мастер'],
    ]);
  }
  const df = 0.62;
  switch (rooms) {
    case 0: return mk([[0, 1, 0, df, 'Студия'], [0, 0.4, df, 1, 'Прихожая'], [0.4, 0.7, df, 1, 'С/у'], [0.7, 1, df, 1, 'Кухня']]);
    case 1: return mk([[0, 0.58, 0, df, 'Комната'], [0.58, 1, 0, df, 'Кухня'], [0, 0.5, df, 1, 'Прихожая'], [0.5, 1, df, 1, 'С/у']]);
    case 2: return mk([[0, 0.34, 0, df, 'Спальня'], [0.34, 0.76, 0, df, 'Гостиная'], [0.76, 1, 0, df, 'Кухня'], [0, 0.45, df, 1, 'Прихожая'], [0.45, 1, df, 1, 'С/у']]);
    case 3: return mk([[0, 0.26, 0, df, 'Спальня'], [0.26, 0.52, 0, df, 'Спальня'], [0.52, 0.8, 0, df, 'Гостиная'], [0.8, 1, 0, df, 'Кухня'], [0, 0.4, df, 1, 'Прихожая'], [0.4, 0.7, df, 1, 'Ванная'], [0.7, 1, df, 1, 'Гардероб']]);
    default: return mk([[0, 0.24, 0, df, 'Спальня'], [0.24, 0.48, 0, df, 'Спальня'], [0.48, 0.76, 0, df, 'Гостиная'], [0.76, 1, 0, df, 'Кухня'], [0, 0.27, df, 1, 'Прихожая'], [0.27, 0.47, df, 1, 'С/у'], [0.47, 1, df, 1, 'Мастер']]);
  }
}

export interface PlanBox {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  w: number;
  d: number;
}

/** Габарит контура плана квартиры (прямоугольник по полю plan) или null. */
export function planBox(u: Pick<Unit, 'plan'>): PlanBox | null {
  const p = u.plan;
  if (!p || p.length < 3) return null;
  const xs = p.map((q) => q[0]);
  const zs = p.map((q) => q[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  return { x0, x1, z0, z1, w: x1 - x0, d: z1 - z0 };
}
