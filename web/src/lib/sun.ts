/* Солнце в витрине: тонкая обёртка над общим модулем ZHK3D.sun (frontend-proto/js/shared/sun.js, порт contract/tools/sun.py),
   даты и время суток как строки/минуты, стороны света окон, классы инсоляции, цвета. */
import type { Building, Complex, Geo, Unit } from '../api/client';
import { sunClassOf, sunDayMinutes, sunPositionAt, sunSceneDir } from './sunCore';

/** Если у ЖК geo = null: Алматы, север = −z, UTC+5. */
export const ALMATY: NonNullable<Geo> = { lat: 43.238, lon: 76.889, northDeg: 0, utcOffset: 5 };
export const geoOfComplex = (c: Pick<Complex, 'geo'> | null | undefined): NonNullable<Geo> => c?.geo ?? ALMATY;

export type SunClass = 'sunny' | 'partial' | 'shade';
export const SUN_CLASSES: SunClass[] = ['sunny', 'partial', 'shade'];
export const SUN_LABEL: Record<SunClass, string> = { sunny: 'Солнечная', partial: 'Частично', shade: 'Теневая' };
/** Окраска квартир в режиме «Солнце»: тёплый жёлтый, светлый, голубовато-серый. */
export const SUN_COLOR: Record<SunClass, string> = { sunny: '#ffc233', partial: '#f3e8c4', shade: '#7e93ab' };

/** Тип расчёта: часы прямого солнца по id квартиры. */
export type Insolation = Map<string, number>;

export const klassOf = (hours: number): SunClass => sunClassOf(hours) as SunClass;

// ---- даты: «YYYY-MM-DD» ----
const p2 = (n: number) => String(n).padStart(2, '0');
export const todayStr = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
};
export const parseDay = (s: string): { y: number; m: number; d: number } => {
  const [y, m, d] = s.split('-').map(Number);
  return { y, m, d };
};
/** Быстрые даты: 21 марта, 22 июня, 22 декабря — того года, что у выбранной даты. */
export const quickDates = (day: string): { id: string; label: string; date: string }[] => {
  const y = parseDay(day).y;
  return [
    { id: 'mar21', label: '21 марта', date: `${y}-03-21` },
    { id: 'jun22', label: '22 июня', date: `${y}-06-22` },
    { id: 'dec22', label: '22 декабря', date: `${y}-12-22` },
  ];
};
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
export const dayLabel = (day: string): string => {
  const { d, m } = parseDay(day);
  return `${d} ${MONTHS[m - 1]}`;
};
export const clock = (minutes: number): string => {
  const m = Math.round(minutes);
  return `${p2(Math.floor(m / 60))}:${p2(m % 60)}`;
};

// ---- вызовы общего модуля ----
/** Восход и закат, минуты от местной полуночи. */
export function dayTimes(geo: NonNullable<Geo>, day: string): { rise: number; set: number } {
  return sunDayMinutes(geo, day);
}
/** Азимут (° от севера по часовой) и высота (°) для местного времени. */
export function sunAt(geo: NonNullable<Geo>, day: string, minutes: number): { az: number; alt: number } {
  return sunPositionAt(geo, day, minutes);
}
/** Направление на солнце в сцене (единичный вектор; x — восток, z — юг, север = −z с учётом northDeg). */
export function sunVector(az: number, alt: number, northDeg: number): [number, number, number] {
  return sunSceneDir(az, alt, northDeg);
}

// ---- стороны света окон ----
const SIDES8 = ['С', 'СВ', 'В', 'ЮВ', 'Ю', 'ЮЗ', 'З', 'СЗ'];
const SIDE_NAME: Record<string, string> = { 'С': 'север', 'СВ': 'северо-восток', 'В': 'восток', 'ЮВ': 'юго-восток', 'Ю': 'юг', 'ЮЗ': 'юго-запад', 'З': 'запад', 'СЗ': 'северо-запад' };
export { SIDE_NAME };

/** Азимут (° от севера по часовой) внешней нормали стороны фасада корпуса. */
export function facadeAzimuth(side: 'front' | 'back' | 'start' | 'end', rot: number, northDeg: number): number {
  const [nx, nz] = side === 'front' ? [0, 1] : side === 'back' ? [0, -1] : side === 'start' ? [-1, 0] : [1, 0];
  const r = (rot * Math.PI) / 180;
  const wx = nx * Math.cos(r) + nz * Math.sin(r);
  const wz = -nx * Math.sin(r) + nz * Math.cos(r);
  const a = (Math.atan2(wx, -wz) * 180) / Math.PI + northDeg; // az' = az − northDeg
  return ((a % 360) + 360) % 360;
}
export const sideOfAzimuth = (az: number): string => SIDES8[Math.round(az / 45) % 8];

/** «на юг и восток» по окнам квартиры; null — у квартиры нет фасадов. */
export function windowsText(u: Pick<Unit, 'facade'>, b: Pick<Building, 'rot'> | undefined, northDeg: number): string | null {
  const seen: string[] = [];
  for (const f of u.facade ?? []) {
    const s = sideOfAzimuth(facadeAzimuth(f.side as 'front', b?.rot ?? 0, northDeg));
    if (!seen.includes(s)) seen.push(s);
  }
  if (!seen.length) return null;
  const names = seen.map((x) => SIDE_NAME[x]);
  return `окна на ${names.length > 1 ? `${names.slice(0, -1).join(', ')} и ${names[names.length - 1]}` : names[0]}`;
}

export const hoursText = (h: number): string => `${h.toFixed(1).replace('.', ',')}`;
