/* Расчёт способов покупки: тонкая обёртка над общим модулем ZHK3D.finance (frontend-proto/js/shared/finance.js, порт contract/tools/finance.py).
   Подключён побочным импортом, как sun.js и env3d.js. */
import '@shared/finance.js';
import type { Building, Unit } from '../api/client';
import type { FinanceCatalog, Prog, Quote } from './finance';

export interface QuoteOpts {
  income?: 'confirmed' | 'unconfirmed';
  object?: 'ddu' | 'ready';
  variant?: string;
  op?: number;
  social?: boolean;
  deposit?: number | null;
  /** v1.10: отделка — от неё зависит минимальный взнос (dpMinByFinish). */
  finish?: string | null;
}
export interface InstallmentResult { down: number; months: number; monthly: number; overpay: number; errors: string[] }

interface FinanceApi {
  quote(p: Prog, price: number, dp: number, term: number, opts?: QuoteOpts): Quote;
  installment(catalog: FinanceCatalog, priceMln: number, dp: number, months: number): InstallmentResult;
  handoverMonths(handover: string, today: Date): number;
  financing(catalog: FinanceCatalog, unit: unknown, building: unknown, complex: unknown): { programs: string[]; methods: string[] };
  validateCatalog(cat: FinanceCatalog): boolean;
  rnd(x: number): number;
  /** v1.10: минимальный взнос по доходу и отделке. */
  dp_min_for(p: Prog, income: 'confirmed' | 'unconfirmed', finish?: string | null): number;
}

const api = (): FinanceApi => (globalThis as unknown as { ZHK3D: { finance: FinanceApi } }).ZHK3D.finance;

/** Расчёт ипотеки: цена — млн ₸ (как у объекта), результат — тенге и доли. */
export const calcQuote = (p: Prog, priceMln: number, dp: number, term: number, opts: QuoteOpts = {}): Quote => api().quote(p, priceMln * 1e6, dp, term, opts);
export const calcInstallment = (cat: FinanceCatalog, priceMln: number, dp: number, months: number): InstallmentResult => api().installment(cat, priceMln, dp, months);
export const calcFinancing = (cat: FinanceCatalog, unit: unknown, building: unknown, complex: unknown) => api().financing(cat, unit, building, complex);
/** Минимальный взнос (доля) с учётом дохода и отделки — ZHK3D.finance.dp_min_for. */
export const calcDpMin = (p: Prog, income: 'confirmed' | 'unconfirmed', finish?: string | null): number => api().dp_min_for(p, income, finish);
export const calcValidate = (cat: FinanceCatalog): boolean => api().validateCatalog(cat);
/** Сколько месяцев рассрочки до конца квартала сдачи (не меньше нуля); сдачи нет — null. */
export function monthsToHandover(b: Pick<Building, 'handover'> | undefined | null, today = new Date()): number | null {
  return b?.handover ? Math.max(0, api().handoverMonths(b.handover, today)) : null;
}
export const objectOf = (b: Pick<Building, 'salesStage'> | undefined | null): 'ddu' | 'ready' => (b?.salesStage === 'ready' ? 'ready' : 'ddu');
export type { Unit };
