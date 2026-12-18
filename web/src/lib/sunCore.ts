/* Ядро солнца: общий модуль ZHK3D.sun (frontend-proto/js/shared/sun.js, порт contract/tools/sun.py). Не тянет three и env3d — работает и в Web Worker. */
import '@shared/sun.js';

const S = () => (globalThis as unknown as { ZHK3D: { sun: Record<string, (...a: never[]) => unknown> } }).ZHK3D.sun;

export const sunBoxes = (buildings: unknown[]): unknown => S().boxes(buildings as never);
export const sunInsolation = (unit: unknown, building: unknown, boxes: unknown, geo: unknown, day: string): number => S().insolation(unit as never, building as never, boxes as never, geo as never, day as never) as number;
export const sunClassOf = (h: number): string => S().klass(h as never) as string;

export const sunDayMinutes = (geo: unknown, day: string): { rise: number; set: number } => {
  const t = S().times(geo as never, day as never) as unknown as { sunrise: number; sunset: number };
  return { rise: t.sunrise, set: t.sunset };
};
export const sunPositionAt = (geo: unknown, day: string, minutes: number): { az: number; alt: number } => {
  const [y, mo, d] = day.split('-').map(Number);
  const p = S().position(geo as never, { y, mo, d, h: 0, mi: minutes, s: 0 } as never) as unknown as { azimuth: number; altitude: number };
  return { az: p.azimuth, alt: p.altitude };
};
export const sunSceneDir = (az: number, alt: number, northDeg: number): [number, number, number] => S().sceneDir(az as never, alt as never, northDeg as never) as never;
