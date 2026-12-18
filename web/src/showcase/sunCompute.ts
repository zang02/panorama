/* Расчёт инсоляции квартир активного ЖК на дату режима «Солнце»: Web Worker, кэш по (ЖК, дата), ход расчёта в сторе. */
import { useEffect } from 'react';
import type { Building, Unit } from '../api/client';
import { geoOfComplex, type SunClass } from '../lib/sun';
import { sunBoxes, sunInsolation, sunClassOf } from '../lib/sunCore';
import type { SunJob, SunMsg } from '../lib/sunWorker';
import { useShowcase } from './store';

interface Result { hours: Map<string, number>; classes: Map<string, SunClass>; ms: number }
const cache = new Map<string, Result>();
export const sunCacheKey = (complexId: string, day: string, neighbors: number) => `${complexId}|${day}|${neighbors}`;

/** Квартиры, у которых считается инсоляция: жилые корпуса, есть фасады окон. */
function sunUnits(units: Unit[], buildings: Building[]) {
  const res = new Set(buildings.filter((b) => b.kind === 'residential' && b.geometry).map((b) => b.id));
  return units.filter((u) => u.category === 'apartment' && res.has(u.buildingId) && (u.facade?.length ?? 0) > 0).map((u) => ({ id: u.id, buildingId: u.buildingId, section: u.section ?? 1, floor: u.floor, facade: u.facade }));
}

/** Корпуса района для препятствий: активный ЖК + соседи (только жилые с секциями). */
export function districtBuildings(active: Building[], neighbors: { buildings: Building[] }[]): Building[] {
  const seen = new Set<string>();
  const out: Building[] = [];
  for (const b of [...active, ...neighbors.flatMap((n) => n.buildings)]) {
    if (b.kind !== 'residential' || seen.has(b.id)) continue;
    seen.add(b.id);
    out.push(b);
  }
  return out;
}

let worker: Worker | null = null;
let runKey: string | null = null;

/** Включает расчёт, когда нужен: режим «Солнце» или фильтр «Солнце». */
export function useSunInsolation(enabled: boolean) {
  const complexId = useShowcase((s) => s.complexId);
  const complexLoaded = useShowcase((s) => s.complex?.id);
  const date = useShowcase((s) => s.sun.date);
  const needed = useShowcase((s) => s.mode === 'sun' || s.filters.sun !== 'all');
  const neighbors = useShowcase((s) => s.neighbors);
  const unitsLen = useShowcase((s) => s.units.length);
  useEffect(() => {
    const st = useShowcase.getState();
    if (!enabled || !needed || !complexId || complexLoaded !== complexId || !unitsLen) return;
    const key = sunCacheKey(complexId, date, neighbors.length);
    const hit = cache.get(key);
    if (hit) {
      st.setSunResult({ key, hours: hit.hours, classes: hit.classes, progress: null });
      return;
    }
    if (runKey === key) return;
    worker?.terminate();
    runKey = key;
    st.setSunResult({ key: null, hours: null, classes: null, progress: 0 });
    const w = new Worker(new URL('../lib/sunWorker.ts', import.meta.url), { type: 'module' });
    worker = w;
    const job: SunJob = {
      buildings: districtBuildings(st.buildings, neighbors),
      units: sunUnits(st.units, st.buildings),
      geo: geoOfComplex(st.complex),
      day: date,
    };
    w.onmessage = (e: MessageEvent<SunMsg>) => {
      const m = e.data;
      if (m.type === 'progress') {
        useShowcase.getState().setSunResult({ key: null, hours: null, classes: null, progress: m.done / m.total });
        return;
      }
      const res: Result = { hours: new Map(m.hours), classes: new Map(m.classes as [string, SunClass][]), ms: m.ms };
      cache.set(key, res);
      (window as unknown as Record<string, unknown>).__sunMs = Math.round(m.ms);
      if (runKey === key) runKey = null;
      w.terminate();
      if (worker === w) worker = null;
      const cur = useShowcase.getState();
      // результат нужен, только если ЖК и дата всё ещё те же
      if (cur.complexId === complexId && cur.sun.date === date) cur.setSunResult({ key, hours: res.hours, classes: res.classes, progress: null });
    };
    w.onerror = () => {
      if (runKey === key) runKey = null;
      useShowcase.getState().setSunResult({ key: null, hours: null, classes: null, progress: null });
    };
    w.postMessage(job);
  }, [enabled, needed, complexId, complexLoaded, date, neighbors.length, unitsLen]);
  // смена ЖК или даты: отменяем расчёт, который уже не нужен
  useEffect(() => () => {
    if (runKey && !runKey.startsWith(`${complexId}|${date}|`)) {
      worker?.terminate();
      worker = null;
      runKey = null;
    }
  }, [complexId, date]);
}

const boxCache = new Map<string, unknown>();
/** Часы солнца для одной квартиры: из расчёта ЖК, иначе — сразу, в основном потоке (карточка квартиры). */
export function unitSunHours(u: Unit): number | null {
  const st = useShowcase.getState();
  const hit = st.sunHours?.get(u.id);
  if (hit !== undefined && st.sunKey?.startsWith(`${st.complexId}|${st.sun.date}|`)) return hit;
  const b = st.buildings.find((x) => x.id === u.buildingId);
  if (!b || b.kind !== 'residential' || !b.geometry || !(u.facade?.length)) return null;
  const k = `${st.complexId}|${st.neighbors.length}`;
  let boxes = boxCache.get(k);
  if (!boxes) {
    boxes = sunBoxes(districtBuildings(st.buildings, st.neighbors));
    boxCache.set(k, boxes);
  }
  return sunInsolation(u, b, boxes, geoOfComplex(st.complex), st.sun.date);
}
export { sunClassOf };
