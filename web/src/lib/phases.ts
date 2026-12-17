/* Очереди ЖК (контракт 1.7): очередь — отдельный квадрат корпусов вокруг своего двора, Building.phase — её буква. */
import type { Building, Complex, Unit } from '../api/client';
import { geoOf, siteBounds } from './layout';

type Bounds = ReturnType<typeof siteBounds>;

/** «ЖК «Arena City Park»» → «Arena City Park». */
export function shortComplexName(name: string): string {
  return name.replace(/[«»"“”]/g, '').replace(/^\s*ЖК\s+/i, '').trim();
}

/** Подпись очереди: «Arena City Park A». */
export const phaseTitle = (complexName: string, phase: string) => `${shortComplexName(complexName)} ${phase}`;

/** Очереди жилых корпусов по алфавиту (пусто — у ЖК без очередей, например «Аврора»). */
export function phasesOf(buildings: Pick<Building, 'kind' | 'phase'>[]): string[] {
  const s = new Set<string>();
  for (const b of buildings) if (b.kind === 'residential' && b.phase) s.add(b.phase);
  return [...s].sort((a, b) => a.localeCompare(b, 'en'));
}

/** Жилые корпуса очереди. */
export const phaseBuildings = (buildings: Building[], phase: string) => buildings.filter((b) => b.kind === 'residential' && b.phase === phase);

/** Границы квадрата очереди по её жилым корпусам. */
export function phaseBounds(buildings: Building[], phase: string): Bounds {
  return siteBounds(phaseBuildings(buildings, phase), []);
}

/** Очередь по id корпуса (у паркинга — буква его очереди). */
export function phaseMap(buildings: Pick<Building, 'id' | 'phase'>[]): Map<string, string | null> {
  return new Map(buildings.map((b) => [b.id, b.phase ?? null]));
}

/** «Очередь A · корпус A1 · секция 2 · этаж 3 · потолок 3,0 м» (части без данных пропускаются). */
export function unitPlaceLine(u: Pick<Unit, 'floor' | 'section'>, b: Pick<Building, 'phase' | 'code' | 'name'> | undefined, ceiling: number | null): string {
  const parts: string[] = [];
  if (b?.phase) parts.push(`Очередь ${b.phase}`);
  if (b) parts.push(`корпус ${b.code || b.name}`);
  if (u.section != null) parts.push(`секция ${u.section}`);
  parts.push(`этаж ${u.floor}`);
  if (ceiling != null) parts.push(`потолок ${ceiling.toFixed(1).replace('.', ',')} м`);
  return parts.join(' · ');
}

export const hasPhases = (c: Pick<Complex, 'buildings'> | null | undefined) => !!c && phasesOf(c.buildings).length > 0;
export { geoOf };
