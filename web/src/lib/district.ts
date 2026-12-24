/* Район (контракт 1.7): ЖК с одинаковым district стоят в одной системе координат. Соседи рисуются контекстом,
   внешние улицы и газон считаются по всему району, повторяющиеся объекты района — один раз. */
import type { Building, Complex, EnvObject } from '../api/client';
import { siteBounds } from './layout';
import { phaseBounds, phasesOf } from './phases';

/** Ключ объекта района: совпадают type, x, z, rot, w, d. */
export const envKey = (e: EnvObject) => `${e.type}|${e.x}|${e.z}|${e.rot ?? 0}|${e.w ?? ''}|${e.d ?? ''}`;

/** Типы объектов района соседей, которые видны снаружи (улицы, аллеи, общие здания, скверы); дворовые площадки соседей не рисуются. */
export const NEIGHBOR_ENV = new Set<string>(['lane', 'promenade', 'alley', 'stop', 'shop', 'kindergarten', 'clinic', 'hospital', 'school', 'park', 'lake_park', 'sports', 'house', 'ev_charger', 'guest_parking']);

/** Объекты соседей без повторов: то, что уже есть у активного ЖК или у предыдущего соседа, пропускается. */
export function neighborEnv(active: EnvObject[], neighbors: Complex[]): EnvObject[] {
  const seen = new Set(active.map(envKey));
  const out: EnvObject[] = [];
  for (const n of neighbors) {
    for (const e of n.env) {
      if (!NEIGHBOR_ENV.has(e.type)) continue;
      const k = envKey(e);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push({ ...e, id: `${n.id}/${e.id}` });
    }
  }
  return out;
}

/** Границы района по корпусам активного ЖК и соседей (без подземных паркингов) — для теней, тумана и камеры. */
export function districtBounds(buildings: Building[], neighbors: Complex[]) {
  return siteBounds([...buildings, ...neighborBuildings(neighbors)], []);
}

/** Границы всего видимого района: корпуса и объекты активного ЖК, корпуса и объекты соседей (общие улицы и т. п.) — для камеры, тумана и дальней плоскости. */
export function districtExtent(buildings: Building[], env: Complex['env'], neighbors: Complex[]) {
  return siteBounds([...buildings, ...neighborBuildings(neighbors)], [...env, ...neighbors.flatMap((n) => n.env)]);
}

/** Корпуса всех соседей (жилые) одним списком. */
export const neighborBuildings = (neighbors: Complex[]): Building[] => neighbors.flatMap((n) => n.buildings.filter((b) => b.kind === 'residential'));

/** Прямоугольники квадратов очередей активного ЖК (для списка инфраструктуры: объекты внутри квадратов — дворовые). */
export function quarterRects(buildings: Building[]) {
  return phasesOf(buildings).map((p) => phaseBounds(buildings, p));
}

/** Лежит ли объект внутри одного из квадратов очередей. */
export function insideQuarter(e: { x: number; z: number }, quarters: { minX: number; maxX: number; minZ: number; maxZ: number }[]): boolean {
  return quarters.some((q) => e.x > q.minX && e.x < q.maxX && e.z > q.minZ && e.z < q.maxZ);
}
