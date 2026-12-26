/* Карта города с ориентирами и город вокруг района (этап 17): общие модули прототипа ZHK3D.cityMap и ZHK3D.cityModel.
   Данные карты (OpenStreetMap, ODbL) — отдельный файл: загружается, когда у ЖК есть координаты внутри карты. */
import { useEffect, useState } from 'react';
import type { Group } from 'three';
import type { Building, Complex, EnvObject, Unit } from '../api/client';
import './market';
import '@shared/citymap.js';
import '@shared/citymodel.js';
import type { Profile } from './quality';

export type Geo = Complex['geo'];
export interface CityData { city: string; detail: number; landmarks: [string, string, number, number][] }
export interface MapComplex { id: string; name: string; geo?: Geo; buildings: Building[]; env: EnvObject[] }
export interface MapHandle {
  ready: Promise<void>;
  state: { x: number; z: number; s: number; sel: number; ready: boolean };
  list: number[];
  select(i: number): void;
  close(): void;
}
interface MapApi {
  source: (() => Promise<unknown>) | null;
  data: CityData | null;
  covers(geo: Geo): boolean;
  load(): Promise<CityData>;
  open(o: {
    complexes: MapComplex[]; complexId: string; unit?: Unit | null; building?: Building | null; buildings?: Building[]; label?: string; sub?: string;
    counts?: Record<string, number>; stats?: (b: Building) => string; onOpen3d?: (complexId: string, buildingId: string | null) => void; onClose?: () => void;
  }): MapHandle;
}
interface ModelApi {
  build(three: unknown, o: { data: CityData; geo: Geo; buildings: Building[]; env: EnvObject[]; catalog: unknown; spur: number; ring: number; radius: number; y: number; pal?: Record<string, number | number[]> }): Group | null;
}
const zhk = () => (globalThis as unknown as { ZHK3D: { cityMap: MapApi; cityModel: ModelApi } }).ZHK3D;
zhk().cityMap.source = () => import('@shared/city-almaty.js');
export const cityMap = () => zhk().cityMap;
export const cityModel = () => zhk().cityModel;

/** Радиус города в сцене: телефон и слабая графика — ближе. */
export const cityRadius = (q: Pick<Profile, 'density'>, mobile: boolean, eco: boolean) => (eco ? 700 : mobile ? 950 : q.density < 0.5 ? 1100 : q.density < 1 ? 1400 : 1700);

/** Данные карты для ЖК: null — у ЖК нет координат, карты для этого места нет или файл ещё грузится. */
export function useCityData(geo: Geo): CityData | null {
  const on = cityMap().covers(geo);
  const [data, setData] = useState<CityData | null>(() => (on ? cityMap().data : null));
  useEffect(() => {
    if (!on) return setData(null);
    let alive = true;
    cityMap().load().then((d) => alive && setData(d), () => alive && setData(null));
    return () => { alive = false; };
  }, [on]);
  return on ? data : null;
}
