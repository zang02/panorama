/// <reference lib="webworker" />
/* Web Worker расчёта инсоляции квартир ЖК: общий модуль ZHK3D.sun (через sunCore), прогресс кусками. */
import { sunBoxes, sunInsolation, sunClassOf } from './sunCore';

export interface SunJob {
  buildings: unknown[];
  units: { id: string; buildingId: string; section: number; floor: number; facade: unknown }[];
  geo: { lat: number; lon: number; northDeg: number; utcOffset: number };
  day: string;
  /** Ограничение на число квартир за кусок для сообщений о ходе работы. */
  chunk?: number;
}
export type SunMsg = { type: 'progress'; done: number; total: number } | { type: 'done'; hours: [string, number][]; classes: [string, string][]; ms: number };

const ctx = self as unknown as DedicatedWorkerGlobalScope;
ctx.onmessage = (e: MessageEvent<SunJob>) => {
  const t0 = performance.now();
  const { buildings, units, geo, day } = e.data;
  const boxes = sunBoxes(buildings);
  const byId = new Map((buildings as { id: string }[]).map((b) => [b.id, b]));
  const hours: [string, number][] = [];
  const classes: [string, string][] = [];
  const step = e.data.chunk ?? 60;
  units.forEach((u, i) => {
    const b = byId.get(u.buildingId);
    if (b) {
      const h = sunInsolation(u, b, boxes, geo, day);
      hours.push([u.id, h]);
      classes.push([u.id, sunClassOf(h)]);
    }
    if ((i + 1) % step === 0) ctx.postMessage({ type: 'progress', done: i + 1, total: units.length } satisfies SunMsg);
  });
  ctx.postMessage({ type: 'done', hours, classes, ms: performance.now() - t0 } satisfies SunMsg);
};
