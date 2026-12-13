/* Форматирование чисел и подписей для витрины и админки. Цены в контракте — млн ₸, площадь — м². */
import type { Unit } from '../api/client';

const nf0 = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });

/** Короткая цена: «14,2 млн ₸», меньше миллиона — «850 тыс. ₸». */
export function formatPriceShort(mln: number): string {
  if (mln < 1) return `${nf0.format(Math.round(mln * 1000))} тыс. ₸`;
  return `${nf2.format(Math.round(mln * 100) / 100)} млн ₸`;
}

/** Полная цена в тенге: «14 200 000 ₸». */
export function formatRub(mln: number): string {
  return `${nf0.format(Math.round(mln * 1e6))} ₸`;
}

/** Цена за м² в тыс. ₸: «520 тыс. ₸/м²». */
export function formatPerSqm(mln: number, area: number): string {
  if (!area) return '—';
  return `${nf0.format(Math.round((mln * 1000) / area))} тыс. ₸/м²`;
}

export function formatArea(area: number): string {
  return `${nf1.format(area)} м²`;
}

export function formatNumber(n: number, digits = 1): string {
  return new Intl.NumberFormat('ru-RU', { maximumFractionDigits: digits }).format(n);
}

/** Склонение: plural(3, ['комната', 'комнаты', 'комнат']) → «комнаты». */
export function plural(n: number, forms: readonly [string, string, string]): string {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return forms[2];
  if (b > 1 && b < 5) return forms[1];
  if (b === 1) return forms[0];
  return forms[2];
}

/** Тип объекта человеческим языком: «2-комнатная квартира», «Студия», «Кофейня», «Машино-место». */
export function unitKind(u: Pick<Unit, 'category' | 'rooms' | 'purpose'>): string {
  if (u.category === 'parking') return 'Машино-место';
  if (u.category === 'storage') return 'Кладовая';
  if (u.category === 'commercial') return u.purpose?.trim() || 'Коммерческое помещение';
  if (u.rooms === 0) return 'Студия';
  return `${u.rooms}-комнатная квартира`;
}

/** Короткий тип для списков: «2К», «Студия», «Комм.», «Место». */
export function unitKindShort(u: Pick<Unit, 'category' | 'rooms'>): string {
  if (u.category === 'parking') return 'Место';
  if (u.category === 'storage') return 'Кладовая';
  if (u.category === 'commercial') return 'Комм.';
  return u.rooms === 0 ? 'Студия' : `${u.rooms}К`;
}
