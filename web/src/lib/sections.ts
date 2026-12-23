/* Планировки по реальным контурам квартир (контракт 1.2): раскладка комнат в прямоугольнике плана и окон на фасаде.
   Единая для 3D (окна), карточки и вида этажа. Координаты — метры в системе корпуса. */
import '@shared/roomlayout.js';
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


type RawRoom = [x0: number, z0: number, x1: number, z1: number, name: string];
export interface PlanDoor { a: number; b: number; axis: 'x' | 'z'; fixed: number; c: number; w: number; open: boolean }
interface RoomLayoutApi {
  roomsFor(u: { kitchen?: string | null; rooms: number; side?: string | null; category: string }, W: number, Dp: number): RawRoom[];
  doorsFor(rooms: RawRoom[]): PlanDoor[];
  windowsFor(rooms: RawRoom[], v: number, a: number, b: number): [number, number][];
  entranceFor(rooms: RawRoom[]): { wall: 'z0' | 'x0' | 'x1'; c: number } | null;
}
/** Раскладка комнат, общая с прототипом и 3D-видом (frontend-proto/js/shared/roomlayout.js), м: вход при z = 0, фасад при z = d; все двери — из коридора. */
export function roomPlan(u: { kitchen?: string | null; rooms: number; side?: string | null; category: string }, w: number, d: number) {
  const api = (globalThis as unknown as { ZHK3D: { roomLayout: RoomLayoutApi } }).ZHK3D.roomLayout;
  const rooms = api.roomsFor(u, w, d);
  const windows = (v: number) => api.windowsFor(rooms, v, 0, w);
  return { rooms, windows, doors: api.doorsFor(rooms), entrance: api.entranceFor(rooms) };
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
