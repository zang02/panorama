/* Реальная нумерация помещений (контракт 1.10): Unit.label — подпись для людей, Unit.number — внутренний код (A1-306).
   Поиск по номеру: «125», «кв 125», «паркинг 15», «кладовая 7», «коммерция 3». */
import type { Unit } from '../api/client';

type Cat = Unit['category'];
type Numbered = Pick<Unit, 'number' | 'category'> & Partial<Pick<Unit, 'no' | 'npNo' | 'label'>>;

const NAMES: Record<Exclude<Cat, 'apartment'>, string> = { commercial: 'Коммерческое помещение', storage: 'Кладовая', parking: 'Машино-место' };

/** Подпись объекта («кв. 125», «Машино-место № 15 (215)»); если сервер ещё не прислал label — собирается из no/npNo, в крайнем случае — код. */
export function unitLabel(u: Numbered): string {
  if (u.label) return u.label;
  if (u.no == null) return u.number;
  return u.category === 'apartment' ? `кв. ${u.no}` : `${NAMES[u.category as Exclude<Cat, 'apartment'>] ?? 'Помещение'} № ${u.no}${u.npNo != null ? ` (${u.npNo})` : ''}`;
}

/** Короткая подпись на плане: «№ 15» (квартира — «125»). */
export function unitShort(u: Numbered): string {
  return u.no == null ? u.number.replace(/^.*?-/, '') : u.category === 'apartment' ? String(u.no) : `№ ${u.no}`;
}

/** Компактная подпись на плане этажа/паркинга без «№»: «15». */
export const unitNo = (u: Numbered): string => (u.no == null ? u.number.replace(/^.*?-/, '') : String(u.no));

const KINDS: [RegExp, Cat][] = [
  [/^(кв|квар|квартир)/, 'apartment'],
  [/^(парк|маш|мм|мест)/, 'parking'],
  [/^(клад|кл$)/, 'storage'],
  [/^(ком|нежил|пом)/, 'commercial'],
];

export interface NumberQuery { kind: Cat | null; no: number }

/** Разбор строки поиска: число и необязательный вид помещения; не поиск по номеру — null. */
export function parseNumberQuery(s: string): NumberQuery | null {
  const t = s.trim().toLowerCase().replace(/[№#.,()]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t) return null;
  const m = /^(?:([а-яё]+)\s*)?(\d{1,6})$/.exec(t);
  if (!m) return null;
  const word = m[1];
  const no = Number(m[2]);
  if (!word) return { kind: null, no };
  const hit = KINDS.find(([re]) => re.test(word));
  return hit ? { kind: hit[1], no } : null;
}

/** Подходит ли объект под поиск: номер внутри типа или сквозной номер нежилого (в скобках). */
export function matchNumber(u: Pick<Unit, 'category' | 'no' | 'npNo'>, q: NumberQuery): boolean {
  if (q.kind && u.category !== q.kind) return false;
  return u.no === q.no || (!q.kind && u.npNo === q.no);
}
