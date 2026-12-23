/* Способы покупки и ипотека (контракт 1.9): типы каталога, подписи стадий и сроков сдачи, правила полей калькулятора.
   Сам расчёт — общий модуль ZHK3D.finance (frontend-proto/js/shared/finance.js, порт contract/tools/finance.py), см. financeCalc.ts. */
import type { Building, Schemas } from '../api/client';
import { calcDpMin } from './financeCalc';

export type FinanceCatalog = Schemas['FinanceCatalog'];
export type FinanceProgram = Schemas['FinanceProgram'];
export type PayMethod = Schemas['PayMethod'];
export type SalesStage = Schemas['SalesStage'];
export type Quote = Schemas['Quote'];
export type LeadFinance = NonNullable<Schemas['LeadFinance']>;
export type ComplexFinance = Schemas['ComplexFinance'];

/** Поля программы, которые нужны интерфейсу (в контракте у программы additionalProperties: true). */
export interface Prog {
  id: string;
  bank: string;
  name: string;
  kind: 'grid' | 'cascade' | 'deposit' | 'savings' | 'otbasy' | 'nauryz' | 'todo';
  enabled?: boolean;
  category?: 'apartment' | 'commercial';
  stages: SalesStage[];
  quota?: string | null;
  markup?: number;
  dpMin?: number;
  /** v1.10: минимальный взнос по отделке (Наурыз: чистовая 10 %, иначе 20 %). */
  dpMinByFinish?: Record<string, number>;
  dpMax?: number;
  termMax?: number;
  loanMin?: number;
  loanMax?: number;
  priceMax?: number;
  extra?: string[];
  dpMinUnconfirmed?: number;
  termMaxUnconfirmed?: number;
  loanMaxUnconfirmed?: number;
  loanMaxReady?: number;
  ddExtraCollateral?: boolean;
  collateralCover?: number;
  opMin?: number;
  depositMonths?: number;
  bridgeYears?: number;
  housingYears?: number;
  dpMinRough?: number;
  depositTarget?: number;
  rate?: number;
  depositShare?: number;
  steps?: { deposit: number; rate: number; after: number; afterMonths: number }[];
  grids?: Grid[];
  cascades?: { object: 'ddu' | 'ready'; dp: number[]; periods: number[]; rates: number[][] }[];
  [k: string]: unknown;
}
export interface Grid { label: string; income?: 'confirmed' | 'unconfirmed'; object?: 'ddu' | 'ready'; variant?: string; dp: number[]; terms: number[]; rates: (number | null)[][]; note?: string }

export const PAY_LABEL: Record<PayMethod, string> = { full: '100 % оплата', installment: 'Рассрочка', tradein: 'Trade-in', mortgage: 'Ипотека' };
export const PAY_ORDER: PayMethod[] = ['full', 'installment', 'tradein', 'mortgage'];

export const STAGE_LABEL: Record<SalesStage, string> = { presale: 'Pre-sales', ddu: 'ДДУ', ready: 'Сдан' };
export const stageOf = (b: Pick<Building, 'salesStage'> | null | undefined): SalesStage => (b?.salesStage as SalesStage | undefined) ?? 'ddu';

const ROMAN = ['I', 'II', 'III', 'IV'];
/** «2027-Q4» → «IV кв. 2027»; пусто или неверный формат — null. */
export function quarterLabel(h: string | null | undefined): string | null {
  const m = /^(\d{4})-Q([1-4])$/.exec(h ?? '');
  return m ? `${ROMAN[Number(m[2]) - 1]} кв. ${m[1]}` : null;
}

/** «ДДУ · сдача IV кв. 2027», «Pre-sales · сдача II кв. 2029», «Сдан». */
export function stageLine(b: Pick<Building, 'salesStage' | 'handover'> | null | undefined): string {
  const st = stageOf(b);
  if (st === 'ready') return 'Сдан';
  const q = quarterLabel(b?.handover);
  return q ? `${STAGE_LABEL[st]} · сдача ${q}` : STAGE_LABEL[st];
}

const nf0 = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });
/** Деньги в ₸ с пробелами: «864 117 ₸». */
export const tenge = (n: number | null | undefined): string => (n == null || !Number.isFinite(n) ? '—' : `${nf0.format(Math.round(n))} ₸`);
/** Ставка в процентах с запятой: 0.126 → «12,6 %», 0.0723 → «7,23 %». */
export function pct(share: number | null | undefined, digits = 2): string {
  if (share == null || !Number.isFinite(share)) return '—';
  const v = Math.round(share * 100 * 10 ** digits) / 10 ** digits;
  return `${String(v).replace('.', ',')} %`;
}
/** Срок: 35 → «2 г. 11 мес.», 24 → «2 года», 6 → «6 мес.». */
export function termText(m: number): string {
  const y = Math.floor(m / 12);
  const r = m % 12;
  const yy = y ? `${y} ${y % 10 === 1 && y % 100 !== 11 ? 'год' : y % 10 >= 2 && y % 10 <= 4 && (y % 100 < 10 || y % 100 >= 20) ? 'года' : 'лет'}` : '';
  return [yy, r ? `${r} мес.` : ''].filter(Boolean).join(' ') || '0 мес.';
}

/** Правила полей калькулятора по виду программы и дохода. */
export interface Controls {
  dpMin: number;
  dpMax: number;
  /** Взнос фиксирован программой (Отбасы, Алтын ұя, Көркем). */
  dpFixed: boolean;
  termMin: number;
  termMax: number;
  termFixed: boolean;
  income: boolean;
  op: boolean;
  social: boolean;
  deposit: boolean;
}

export const hasUnconfirmed = (p: Prog): boolean => p.kind === 'grid' && !!p.grids?.some((g) => g.income === 'unconfirmed');

/** Минимальный взнос программы с учётом дохода и отделки (v1.10): общий модуль ZHK3D.finance.dp_min_for. */
export const dpMinFor = (p: Prog, income: 'confirmed' | 'unconfirmed', finish?: string | null): number => calcDpMin(p, income, finish);

export function controlsOf(p: Prog, income: 'confirmed' | 'unconfirmed', finish?: string | null): Controls {
  const unc = income === 'unconfirmed';
  const dpMin = dpMinFor(p, income, finish);
  const termMax = (unc ? p.termMaxUnconfirmed : undefined) ?? p.termMax ?? 240;
  const base: Controls = {
    dpMin,
    dpMax: Math.max(dpMin, p.dpMax ?? 0.9),
    dpFixed: false,
    termMin: 12,
    termMax,
    termFixed: false,
    income: hasUnconfirmed(p),
    op: false,
    social: false,
    deposit: false,
  };
  if (p.kind === 'otbasy') return { ...base, dpMax: dpMin, dpFixed: true, termMin: ((p.bridgeYears ?? 3) + (p.housingYears ?? 9)) * 12, termMax: ((p.bridgeYears ?? 3) + (p.housingYears ?? 9)) * 12, termFixed: true, op: true };
  if (p.kind === 'deposit') return { ...base, dpMin: 0, dpMax: 0, dpFixed: true };
  if (p.kind === 'savings') return { ...base, dpMax: Math.max(dpMin, p.depositTarget ?? 0.5), termMin: 240, termMax: 240, termFixed: true, deposit: true };
  if (p.kind === 'nauryz') return { ...base, social: true };
  const grid = p.grids?.[0];
  if (p.kind === 'grid' && grid && grid.terms.length === 1) return { ...base, termMin: grid.terms[0], termMax: grid.terms[0], termFixed: true };
  return base;
}

/** Взнос и срок по умолчанию для программы. */
export function defaultsOf(c: Controls): { dp: number; term: number } {
  return { dp: Math.min(c.dpMax, Math.max(c.dpMin, 0.3)), term: Math.min(c.termMax, Math.max(c.termMin, 180)) };
}

const FIN_GEN: Record<string, string> = { rough: 'черновой', whitebox: 'предчистовой', turnkey: 'чистовой' };
/** Подсказка у взноса: «по Наурызу для чистовой — от 10 %»; у программ без зависимости от отделки — null. */
export function dpHint(p: Prog, finish: string | null | undefined): string | null {
  if (!finish || !p.dpMinByFinish || p.dpMinByFinish[finish] == null) return null;
  const word = p.kind === 'nauryz' ? 'Наурызу' : p.name;
  return `по ${word} для ${FIN_GEN[finish] ?? finish} — от ${pct(p.dpMinByFinish[finish], 0)}`;
}

/** Банки каталога с программами из ids (в порядке каталога). */
export function groupByBank(cat: FinanceCatalog, ids: readonly string[]): { bank: { id: string; name: string }; programs: Prog[] }[] {
  const set = new Set(ids);
  return cat.banks
    .map((bank) => ({ bank, programs: (cat.programs as unknown as Prog[]).filter((p) => p.bank === bank.id && set.has(p.id) && p.enabled !== false) }))
    .filter((g) => g.programs.length > 0);
}

export const bankName = (cat: FinanceCatalog | undefined, id: string): string => cat?.banks.find((b) => b.id === id)?.name ?? id;
export const programName = (cat: FinanceCatalog | undefined, id: string): string => {
  const p = cat?.programs.find((x) => x.id === id);
  return p ? `${bankName(cat, p.bank)} · ${p.name}` : id === 'installment' ? 'Рассрочка' : id;
};
