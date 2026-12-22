/** Контракт 1.9: расчёт способов покупки — порт contract/tools/finance.py один к одному. Доли (0.165), месяцы, тенге. */
export type Obj = Record<string, any>;
import { unitFinish, offered, FINISH_IDS } from './finishes.ts';
const EPS = 1e-9;
const CITY = 'Алматы'; // все ЖК витрины — в Алматы; у ЖК пока нет поля «город»

/** Ежемесячный взнос по жилищному займу Отбасы, % от договорной суммы (лист «50-50», строка 16). */
const HOUSING_PCT: Record<number, number> = { 6: 0.0081, 7: 0.007, 8: 0.0062, 9: 0.0056, 10: 0.0051, 11: 0.0046, 12: 0.0043,
  14: 0.0038, 16: 0.0034, 18: 0.0031, 21: 0.0028, 23: 0.0026, 25: 0.0025 };

/** Округление денег до тенге: половина — вверх. */
export const rnd = (x: number) => Math.floor(x + 0.5);
const spaced = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

export function annuity(loan: number, rate: number, n: number) {
  if (n <= 0) return 0;
  if (rate <= 0) return rnd(loan / n);
  const i = rate / 12, k = (1 + i) ** n;
  return rnd(loan * i * k / (k - 1));
}
const balloonAnnuity = (principal: number, balloon: number, rate: number, n: number) => {
  const i = rate / 12, k = (1 + i) ** n;
  return (principal * k - balloon) * i / (k - 1);
};

function cell(g: Obj, dp: number, term: number): number | null {
  const row = g.terms.findIndex((t: number) => term <= t);
  let col = -1;
  g.dp.forEach((d: number, c: number) => { if (dp + EPS >= d) col = c; });
  if (row < 0 || col < 0) return null;
  return g.rates[row][col] ?? null;
}

function pickGrid(p: Obj, income = 'confirmed', object?: string | null, variant = 'standard'): Obj | null {
  let c = (p.grids as Obj[]).filter((g) => (g.income ?? 'confirmed') === income && (g.variant ?? 'standard') === variant);
  if (object) { const f = c.filter((g) => (g.object ?? object) === object); if (f.length) c = f; }
  return c[0] ?? null;
}

/** Минимальный взнос: по доходу (dpMinUnconfirmed) и по отделке (dpMinByFinish, v1.10 — Наурыз: чистовая 10 %, иначе 20 %). */
export function dpMinFor(p: Obj, income = 'confirmed', finish: string | null = null): number {
  let d: number = income === 'unconfirmed' ? (p.dpMinUnconfirmed ?? p.dpMin ?? 0) : (p.dpMin ?? 0);
  const byF = p.dpMinByFinish as Record<string, number> | undefined;
  if (finish && byF && finish in byF) d = income === 'unconfirmed' ? Math.max(d, byF[finish]) : byF[finish];
  return d;
}

export type QuoteOpts = { finish?: string | null; income?: string; object?: string; variant?: string; op?: number; social?: boolean; deposit?: number | null };

export function quote(p: Obj, price: number, dp: number, term: number, o: QuoteOpts = {}): Obj {
  const { finish = null, income = 'confirmed', object = 'ddu', variant = 'standard', op = 5.0, social = false, deposit = null } = o;
  const kind = p.kind;
  const res: Obj = { program: p.id, errors: [] as string[] };
  const err: string[] = res.errors;
  if (kind === 'todo') { err.push('условия не заданы'); return res; }
  const dpMin = dpMinFor(p, income, finish);
  if (dp + EPS < dpMin) err.push(`взнос меньше ${rnd(dpMin * 100)} %`);
  if (p.dpMax != null && dp > p.dpMax + EPS) err.push(`взнос больше ${rnd(p.dpMax * 100)} %`);
  const tmax = income === 'unconfirmed' ? (p.termMaxUnconfirmed ?? p.termMax) : p.termMax;
  if (tmax && term > tmax) err.push(`срок больше ${tmax} мес.`);
  const full = price * (1 + (p.markup ?? 0)), down = full * dp, loan = full - down;
  Object.assign(res, { priceFull: rnd(full), down: rnd(down), loan: rnd(loan) });
  const lmax = object === 'ready' && p.loanMaxReady ? p.loanMaxReady : p.loanMax;
  if (lmax && loan > lmax) err.push(`заём больше ${spaced(lmax)} ₸`);
  if (p.loanMin && loan < p.loanMin) err.push(`заём меньше ${spaced(p.loanMin)} ₸`);

  if (kind === 'grid') {
    const g = pickGrid(p, income, object, variant);
    const rate = g ? cell(g, dp, term) : null;
    if (rate == null) { err.push('нет ставки для такого взноса и срока'); return res; }
    const m = annuity(loan, rate, term);
    Object.assign(res, { rate, monthly: m, overpay: m * term - rnd(loan), grid: g!.label });
  } else if (kind === 'cascade') {
    const c = (p.cascades as Obj[]).find((x) => x.object === object) ?? (p.cascades as Obj[])[0];
    if (!c) { err.push('нет ставок для такой стадии'); return res; }
    let col = -1;
    if (dp + EPS >= c.dp[0]) c.dp.forEach((d: number, i: number) => { if (dp + EPS >= d) col = i; });
    if (col < 0) return res;
    const rates: number[] = c.rates.map((r: number[]) => r[col]);
    const base = rates[rates.length - 1];
    const a = loan * (base / 12) * (1 + base / 12) ** term / ((1 + base / 12) ** term - 1);
    let bal = loan; const pays: number[] = [];
    for (let k = 1; k <= term; k++) {
      const prin = a - bal * base / 12;
      let idx = (c.periods as number[]).findIndex((lim) => k <= lim);
      if (idx < 0) idx = rates.length - 1;
      pays.push(prin + bal * rates[idx] / 12);
      bal -= prin;
    }
    const steps: Obj[] = [];
    let lo = 1;
    (c.periods as number[]).forEach((lim, i) => {
      const hi = Math.min(lim, term);
      if (hi >= lo) {
        const seg = pays.slice(lo - 1, hi);
        steps.push({ from: lo, to: hi, rate: rates[i], monthly: rnd(seg.reduce((s, x) => s + x, 0) / seg.length) });
      }
      lo = lim + 1;
    });
    Object.assign(res, { rate: rates[0], steps, monthly: steps[0].monthly, overpay: rnd(pays.reduce((s, x) => s + x, 0) - loan) });
  } else if (kind === 'deposit') { // Алтын ұя: заём на полную цену, часть — на депозите-закладе
    const dep = full * p.depositShare;
    const m = balloonAnnuity(full, dep, p.rate, term);
    Object.assign(res, { rate: p.rate, loan: rnd(full), down: 0, deposit: rnd(dep), monthly: rnd(m), overpay: rnd(m * term - (full - dep)) });
    res.errors = err.filter((e) => !e.startsWith('взнос'));
  } else if (kind === 'savings') { // Көркем
    const want = deposit || 96;
    const st = (p.steps as Obj[]).find((s) => s.deposit === want);
    if (!st) { err.push('нет такого срока депозита'); return res; }
    const m1 = annuity(full, st.rate, 240);
    const m2 = annuity(full / 2, st.after, st.afterMonths);
    Object.assign(res, { rate: st.rate, monthly: m1, steps: [
      { from: 1, to: st.deposit, rate: st.rate, monthly: m1, note: `копите на депозите до ${rnd(p.depositTarget * 100)} %` },
      { from: st.deposit + 1, to: st.deposit + st.afterMonths, rate: st.after, monthly: m2 }],
    overpay: rnd(m1 * st.deposit + m2 * st.afterMonths + full * dp - full) });
  } else if (kind === 'otbasy') {
    if (op + EPS < (p.opMin ?? 0)) err.push(`оценочный показатель меньше ${p.opMin}`);
    const ok = (p.bridgeRateByOP as Obj[]).filter((x) => op + EPS >= x.op);
    const r1: number = ok.length ? ok[ok.length - 1].rate : p.bridgeRateByOP[0].rate;
    const hy: number = p.housingYears;
    const r2 = (p.housingRateByTerm as Obj[]).find((x) => x.years >= hy)!.rate;
    const pct = HOUSING_PCT[hy];
    if (pct == null) { err.push(`нет взноса по жилищному займу на ${hy} лет`); return res; }
    // как в калькуляторе: 30/70 считается от цены с надбавкой плюс 20 %, 50/50 — от цены
    const b = p.id === 'otbasy-30-70' ? full * 1.2 : full;
    const m1 = b * r1 / 12, m2 = b * pct, by: number = p.bridgeYears;
    Object.assign(res, { rate: r1, monthly: rnd(m1), steps: [
      { from: 1, to: by * 12, rate: r1, monthly: rnd(m1), note: 'промежуточный заём, только вознаграждение' },
      { from: by * 12 + 1, to: (by + hy) * 12, rate: r2, monthly: rnd(m2), note: 'жилищный заём' }],
    overpay: rnd(m1 * by * 12 + m2 * hy * 12 - loan / 2) });
  } else if (kind === 'nauryz') {
    const r1 = p.rates[social ? 'social' : 'other'];
    const lm = p.loanMaxByCity[CITY] ?? p.loanMaxByCity['*'];
    if (loan > lm) err.push(`заём больше ${spaced(lm)} ₸`);
    const m = annuity(loan, r1, term);
    Object.assign(res, { rate: r1, monthly: m, overpay: m * term - rnd(loan),
      note: 'первые 8 лет — предварительный заём, затем жилищный от 3,5 %; платёж упрощённо по ставке предзайма' });
  }
  return res;
}

function loanLimit(p: Obj, object: string) {
  if (object === 'ready' && p.loanMaxReady) return p.loanMaxReady;
  if (p.loanMaxByCity) return p.loanMaxByCity[CITY] ?? p.loanMaxByCity['*'];
  return p.loanMax;
}

/** Проходит ли объект по программе (Unit.financing.programs). unit.price — млн ₸. */
/** Отделка, в которой продаётся объект по умолчанию (Unit.price): unitFinish или первая отделка корпуса; не квартира — null. */
export function defaultFinish(unit: Obj, building: Obj): string | null {
  if (unit.category !== 'apartment') return null;
  return unitFinish(building, unit.floor, unit.idx) ?? offered(building)[0] ?? null;
}

export function eligible(p: Obj, unit: Obj, building: Obj, complex: Obj): boolean {
  const stage = building.salesStage || 'ddu';
  const fin = complex.finance || {};
  if (p.kind === 'todo' || p.enabled === false) return false;
  if (!p.stages.includes(stage)) return false;
  if (unit.category !== (p.category ?? 'apartment')) return false;
  if (p.quota && !(unit.quotas || []).includes(p.quota)) return false;
  if (fin.programs != null && !fin.programs.includes(p.id)) return false;
  const full = unit.price * 1e6 * (1 + (p.markup ?? 0));
  const dmin = dpMinFor(p, 'confirmed', defaultFinish(unit, building));
  const loan = full * (1 - dmin); // заём при минимальном взносе (в отделке объекта по умолчанию)
  const lmax = loanLimit(p, stage === 'ready' ? 'ready' : 'ddu');
  if (lmax && loan > lmax + 0.5) return false;
  if (p.loanMin) {
    const top = full * (1 - (p.dpMax ?? p.dpMin ?? 0)); // самый маленький заём при допустимом взносе
    if (full * (1 - dmin) < p.loanMin - 0.5 && top < p.loanMin - 0.5) return false;
  }
  if (p.priceMax && full > p.priceMax + 0.5) return false;
  return true;
}

export type UnitFinancing = { programs: string[]; methods: ('full' | 'installment' | 'tradein' | 'mortgage')[] };

export function financing(catalog: Obj, unit: Obj, building: Obj, complex: Obj): UnitFinancing {
  const stage = building.salesStage || 'ddu';
  const pay = catalog.payment;
  const progs = (catalog.programs as Obj[]).filter((p) => eligible(p, unit, building, complex)).map((p) => p.id as string);
  const methods: UnitFinancing['methods'] = ['full'];
  if (pay.installment.stages.includes(stage)) methods.push('installment');
  if (pay.tradein.categories.includes(unit.category)) methods.push('tradein');
  if (progs.length) methods.push('mortgage');
  return { programs: progs, methods };
}

/** Рассрочка: взнос dp от цены, остаток равными платежами months месяцев, без переплаты. */
export function installment(catalog: Obj, priceMln: number, dp: number, months: number) {
  const c = catalog.payment.installment;
  const full = priceMln * 1e6 * (1 + (c.markup ?? 0));
  const errors: string[] = [];
  if (dp + EPS < c.dpMin) errors.push(`взнос меньше ${rnd(c.dpMin * 100)} %`);
  months = Math.max(Math.trunc(months), c.minMonths);
  const down = rnd(full * dp);
  return { program: 'installment', down, months, monthly: rnd((full - down) / months), overpay: 0, errors };
}

/** Проверки PUT /finance сверх JSON-схемы (нарушение — сообщение причины). */
export function validateCatalog(cat: Obj): string | null {
  try {
    const inc = (xs: number[]) => xs.every((a, i) => i === 0 || xs[i - 1] < a);
    const banks = (cat.banks as Obj[]).map((b) => b.id);
    if (new Set(banks).size !== banks.length) return 'повторяется id банка';
    const ids = (cat.programs as Obj[]).map((p) => p.id);
    if (new Set(ids).size !== ids.length) return 'повторяется id программы';
    if (ids.includes('installment')) return 'id installment занят рассрочкой';
    const quotas = new Set((cat.quotas as Obj[]).map((q) => q.id));
    for (const p of cat.programs as Obj[]) {
      if (!banks.includes(p.bank)) return `${p.id}: нет банка ${p.bank}`;
      if (p.quota && !quotas.has(p.quota)) return `${p.id}: нет квоты ${p.quota}`;
      for (const g of (p.grids ?? []) as Obj[]) {
        if (!(inc(g.dp) && inc(g.terms))) return `${p.id}: dp и terms сетки должны возрастать`;
        if (!(g.rates.length === g.terms.length && g.rates.every((r: unknown[]) => r.length === g.dp.length))) return `${p.id}: размер rates не совпадает с terms × dp`;
      }
      if (p.kind === 'grid' && !(p.grids && p.grids.length)) return `${p.id}: у grid нет сеток`;
      for (const c of (p.cascades ?? []) as Obj[]) {
        if (!(inc(c.periods) && (!p.termMax || c.periods[c.periods.length - 1] >= p.termMax))) return `${p.id}: periods должны возрастать и покрывать termMax`;
        if (!(c.rates.length === c.periods.length && c.rates.every((r: unknown[]) => r.length === c.dp.length))) return `${p.id}: размер rates каскада`;
      }
    }
    return null;
  } catch { return 'некорректная структура каталога'; }
}

// ---- JSON-схема FinanceCatalog (contract/openapi.yaml); без default — каталог сохраняется как прислан ----
const nul = (t: string, extra: object = {}) => ({ type: [t, 'null'], ...extra });
const ID = { type: 'string', pattern: '^[a-z0-9][a-z0-9-]*$' };
const STAGE = { enum: ['presale', 'ddu', 'ready'] };
const GRID = {
  type: 'object', required: ['label', 'dp', 'terms', 'rates'],
  properties: {
    label: { type: 'string' }, variant: { type: 'string' }, income: { enum: ['confirmed', 'unconfirmed'] }, object: { enum: ['ddu', 'ready'] },
    dp: { type: 'array', minItems: 1, items: { type: 'number', minimum: 0, maximum: 1 } },
    terms: { type: 'array', minItems: 1, items: { type: 'integer', minimum: 1, maximum: 360 } },
    rates: { type: 'array', items: { type: 'array', items: nul('number', { minimum: 0, maximum: 1 }) } },
    note: { type: 'string' },
  },
};
const PROGRAM = {
  type: 'object', required: ['id', 'bank', 'name', 'kind', 'stages'], additionalProperties: true,
  properties: {
    id: { ...ID, maxLength: 40 }, bank: { type: 'string' }, name: { type: 'string', minLength: 1, maxLength: 120 },
    kind: { enum: ['grid', 'cascade', 'deposit', 'savings', 'otbasy', 'nauryz', 'todo'] },
    enabled: { type: 'boolean' }, category: { enum: ['apartment', 'commercial'] },
    stages: { type: 'array', minItems: 1, uniqueItems: true, items: STAGE },
    quota: nul('string'), markup: { type: 'number', minimum: 0, maximum: 0.5 },
    dpMinByFinish: { type: 'object', additionalProperties: { type: 'number', minimum: 0, maximum: 1 } },
    dpMin: { type: 'number', minimum: 0, maximum: 1 }, dpMax: { type: 'number', minimum: 0, maximum: 1 },
    termMax: { type: 'integer', minimum: 1, maximum: 360 }, loanMin: { type: 'number', minimum: 0 }, loanMax: { type: 'number', minimum: 0 },
    priceMax: { type: 'number', minimum: 0 }, extra: { type: 'array', items: { type: 'string' } },
    grids: { type: 'array', items: GRID },
  },
};
export const FINANCE_CATALOG_SCHEMA = {
  type: 'object', required: ['version', 'banks', 'programs', 'quotas', 'payment'],
  properties: {
    version: { type: 'integer' }, asOf: { type: 'string' }, note: { type: 'string' }, stages: { type: 'object', additionalProperties: { type: 'string' } },
    banks: { type: 'array', items: { type: 'object', required: ['id', 'name'], properties: { id: ID, name: { type: 'string', minLength: 1 } } } },
    programs: { type: 'array', items: PROGRAM },
    quotas: { type: 'array', items: { type: 'object', required: ['id', 'name'], properties: { id: ID, name: { type: 'string' }, note: { type: 'string' } } } },
    payment: {
      type: 'object', required: ['full', 'installment', 'tradein'],
      properties: {
        full: { type: 'object', required: ['discount'], properties: { discount: { type: 'number', minimum: 0, maximum: 0.5 }, note: { type: 'string' } } },
        installment: { type: 'object', required: ['dpMin', 'stages', 'minMonths', 'defaultMonths'], properties: {
          dpMin: { type: 'number', minimum: 0, maximum: 1 }, markup: { type: 'number', minimum: 0, maximum: 0.5 }, stages: { type: 'array', items: STAGE },
          minMonths: { type: 'integer', minimum: 1 }, defaultMonths: { type: 'integer', minimum: 1 }, note: { type: 'string' } } },
        tradein: { type: 'object', required: ['categories'], properties: {
          categories: { type: 'array', items: { enum: ['apartment', 'commercial', 'parking', 'storage'] } }, note: { type: 'string' } } },
      },
    },
  },
};
export const QUOTE_BODY = {
  type: 'object', required: ['programId', 'dp', 'term'],
  properties: {
    programId: { type: 'string' }, unitId: nul('string'), finish: { enum: [...FINISH_IDS, null] }, price: nul('number', { exclusiveMinimum: 0 }),
    dp: { type: 'number', minimum: 0, maximum: 1 }, term: { type: 'integer', minimum: 1, maximum: 360 },
    income: { enum: ['confirmed', 'unconfirmed'] }, object: { enum: ['ddu', 'ready', null] }, variant: { type: 'string' },
    op: { type: 'number', minimum: 0, maximum: 30 }, social: { type: 'boolean' }, deposit: nul('integer'),
  },
};
export const COMPLEX_FINANCE = {
  type: ['object', 'null'], additionalProperties: false,
  properties: { programs: { type: ['array', 'null'], uniqueItems: true, items: { type: 'string' } }, variants: { type: 'object', additionalProperties: { type: 'string' } } },
};
export const LEAD_FINANCE = {
  type: ['object', 'null'],
  properties: {
    method: { enum: ['full', 'installment', 'tradein', 'mortgage'] }, programId: nul('string'),
    dp: nul('number', { minimum: 0, maximum: 1 }), term: nul('integer', { minimum: 1, maximum: 360 }), monthly: nul('integer', { minimum: 0 }),
  },
};
export const SALES_STAGES = ['presale', 'ddu', 'ready'];
export const HANDOVER_RE = /^20[0-9]{2}-Q[1-4]$/;
