/* Карточка объекта → «Способы покупки» (контракт 1.9): вкладки по Unit.financing.methods — 100 % оплата, рассрочка, trade-in, ипотека.
   Калькулятор ипотеки со ступенями и условиями, «Сравнить программы», заявка с расчётом (LeadInput.finance).
   Расчёт локальный — общий модуль ZHK3D.finance. На телефоне блок — аккордеон. */
import { useEffect, useMemo, useState } from 'react';
import clsx from 'clsx';
import { ChevronDown, Scale } from 'lucide-react';
import type { Building, Complex, Unit } from '../../api/client';
import { formatPriceShort } from '../../lib/format';
import {
  PAY_LABEL, PAY_ORDER, bankName, controlsOf, defaultsOf, groupByBank, dpHint, pct, quarterLabel, stageOf, tenge, termText,
  type Controls, type FinanceCatalog, type LeadFinance, type PayMethod, type Prog, type Quote,
} from '../../lib/finance';
import { calcInstallment, calcQuote, monthsToHandover, objectOf, type QuoteOpts } from '../../lib/financeCalc';
import { useFinanceCatalog } from '../data';
import { useIsMobile } from './common';

const asOfText = (s?: string) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s.split('-').reverse().join('.') : (s ?? ''));

/** Единица, в которой вводят значение: % или ₸ для взноса, месяцы или годы для срока. */
interface NumUnit { testId: string; suffix: string; aria: string; step: number; from: (v: number) => number; to: (n: number) => number; fmt: (n: number) => string }
const parseNum = (t: string): number | null => {
  const s = t.replace(/[^\d.,]/g, '').replace(',', '.');
  return s === '' || !Number.isFinite(Number(s)) ? null : Number(s);
};
const short = (v: number) => String(Math.round(v * 100) / 100).replace('.', ',');
const dpUnits = (testId: string, full: number): NumUnit[] => [
  { testId, suffix: '%', aria: 'проценты', step: 1, from: (v) => Math.round(v * 1e4) / 100, to: (n) => n / 100, fmt: short },
  { testId: `${testId}-sum`, suffix: '₸', aria: 'тенге', step: 100_000, from: (v) => Math.round(full * v), to: (n) => n / full, fmt: (n) => Math.round(n).toLocaleString('ru-RU') },
];
const monthUnit = (testId: string): NumUnit => ({ testId, suffix: 'мес.', aria: 'месяцев', step: 1, from: (v) => v, to: Math.round, fmt: (n) => String(Math.round(n)) });
const yearUnit = (testId: string): NumUnit => ({ testId, suffix: 'лет', aria: 'лет', step: 1, from: (v) => v / 12, to: (n) => Math.round(n * 12), fmt: short });

/** Ручной ввод одного значения в нескольких единицах. Пока печатают, текст не меняется: вне границ расчёт идёт по ближайшей границе
    и подсказка краснеет; при выходе из поля или Enter число встаёт в границы. Стрелки вверх и вниз меняют на шаг. */
function NumberField({ label, value, min, max, units, onChange, hint, testId, error }: {
  label: string; value: number; min: number; max: number; units: NumUnit[]; onChange: (v: number) => void; hint: string; testId: string; error?: string | null;
}) {
  const [draft, setDraft] = useState<{ i: number; text: string; bad: boolean } | null>(null);
  const clamp = (v: number) => Math.min(max, Math.max(min, v));
  const fixed = max <= min;
  return (
    <fieldset className="grid gap-1" data-testid={`${testId}-field`}>
      <legend className="mb-1 text-xs font-semibold text-slate-400">{label}</legend>
      <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${units.length}, minmax(0, 1fr))` }}>
        {units.map((u, i) => (
          <label key={u.testId} className={clsx('flex h-11 items-center gap-1.5 rounded-xl bg-ink-950/70 px-3 ring-1 focus-within:ring-2', draft?.bad ? 'ring-rose-400/60 focus-within:ring-rose-400' : 'ring-white/10 focus-within:ring-indigo-400', fixed && 'opacity-60')}>
            <input
              type="text" inputMode="decimal" autoComplete="off" disabled={fixed}
              aria-label={`${label}, ${u.aria}`} aria-invalid={draft?.bad || error ? true : undefined} aria-describedby={`${testId}-hint`}
              data-testid={u.testId} data-min={u.from(min)} data-max={u.from(max)}
              value={draft?.i === i ? draft.text : u.fmt(u.from(value))}
              onFocus={(e) => e.target.select()}
              onChange={(e) => {
                const n = parseNum(e.target.value), v = n === null ? null : u.to(n);
                setDraft({ i, text: e.target.value, bad: v !== null && (v < min - 1e-9 || v > max + 1e-9) });
                if (v !== null) onChange(clamp(v));
              }}
              onBlur={() => setDraft(null)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') { e.preventDefault(); setDraft(null); return; }
                const d = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0;
                if (!d) return;
                e.preventDefault();
                setDraft(null);
                onChange(clamp(u.to((parseNum(e.currentTarget.value) ?? 0) + d * u.step)));
              }}
              className="w-full min-w-0 bg-transparent text-base font-bold tabular-nums text-white outline-none sm:text-sm"
            />
            <span className="shrink-0 text-xs font-semibold text-slate-400" aria-hidden="true">{u.suffix}</span>
          </label>
        ))}
      </div>
      <p id={`${testId}-hint`} data-testid={`${testId}-hint-range`} className={clsx('text-[11px]', draft?.bad ? 'text-rose-300' : 'text-slate-500')}>{draft?.bad ? 'Допустимо ' : ''}{hint}</p>
      {error && <p className="text-xs text-rose-300" role="alert" data-testid={`${testId}-error`}>{error}</p>}
    </fieldset>
  );
}

function Row({ label, value, testId, strong }: { label: string; value: React.ReactNode; testId?: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-[13px]">
      <span className="text-slate-400">{label}</span>
      <span className={clsx('text-right tabular-nums', strong ? 'text-[17px] font-extrabold text-white' : 'font-bold text-slate-100')} data-testid={testId}>{value}</span>
    </div>
  );
}

const Chip = ({ children, tone = 'indigo', testId }: { children: React.ReactNode; tone?: 'indigo' | 'amber' | 'emerald'; testId?: string }) => (
  <span data-testid={testId} className={clsx('rounded-full px-2.5 py-0.5 text-[11px] font-bold ring-1', tone === 'amber' ? 'bg-amber-400/10 text-amber-200 ring-amber-300/30' : tone === 'emerald' ? 'bg-emerald-400/10 text-emerald-200 ring-emerald-300/30' : 'bg-indigo-400/10 text-indigo-200 ring-indigo-300/30')}>{children}</span>
);

// ---------------- 100 % оплата ----------------
function FullPanel({ catalog, price }: { catalog: FinanceCatalog; price: number }) {
  const d = catalog.payment.full.discount;
  return (
    <div data-testid="buy-panel-full">
      <Row label="Цена" value={formatPriceShort(price)} testId="buy-full-price" />
      <Row label={`Скидка ${pct(d, 1)}`} value={`− ${formatPriceShort(price * d)}`} testId="buy-full-discount" />
      <div className="my-1 border-t border-white/10" />
      <Row label="Итого при 100 % оплате" value={formatPriceShort(price * (1 - d))} testId="buy-full-total" strong />
      {catalog.payment.full.note && <p className="mt-1 text-xs text-slate-500">{catalog.payment.full.note}</p>}
    </div>
  );
}

// ---------------- Рассрочка ----------------
function InstallmentPanel({ catalog, price, building, onLead }: { catalog: FinanceCatalog; price: number; building: Building | undefined; onLead: (f: LeadFinance) => void }) {
  const c = catalog.payment.installment;
  const toHandover = useMemo(() => monthsToHandover(building), [building]);
  const maxMonths = Math.max(c.minMonths, toHandover ?? c.defaultMonths);
  const [dp, setDp] = useState(c.dpMin);
  const [months, setMonths] = useState(maxMonths);
  useEffect(() => setMonths(maxMonths), [maxMonths]);
  const r = calcInstallment(catalog, price, dp, Math.min(months, maxMonths));
  const q = quarterLabel(building?.handover);
  return (
    <div className="grid gap-3" data-testid="buy-panel-installment">
      <NumberField label="Первоначальный взнос" value={dp} min={c.dpMin} max={0.9} units={dpUnits('buy-inst-dp', price * 1e6 * (1 + (c.markup ?? 0)))} onChange={setDp} hint={`от ${pct(c.dpMin, 0)} до 90 %`} testId="buy-inst-dp" />
      <NumberField label="Срок рассрочки" value={Math.min(months, maxMonths)} min={c.minMonths} max={maxMonths} units={[monthUnit('buy-inst-months')]} onChange={setMonths} hint={`от ${c.minMonths} до ${maxMonths} мес.`} testId="buy-inst-months" />
      <div className="rounded-xl bg-ink-950/60 px-3 py-1.5 ring-1 ring-white/5">
        <Row label="Платёж в месяц" value={tenge(r.monthly)} testId="buy-inst-monthly" strong />
        <Row label="Взнос" value={tenge(r.down)} testId="buy-inst-down" />
        <Row label="Переплата" value="без переплаты" testId="buy-inst-overpay" />
        {q && <Row label="Срок сдачи" value={q} testId="buy-inst-handover" />}
      </div>
      {c.note && <p className="text-xs text-slate-500">{c.note}</p>}
      <button type="button" data-testid="buy-inst-lead" onClick={() => onLead({ method: 'installment', programId: 'installment', dp, term: r.months, monthly: r.monthly })} className="h-11 rounded-xl bg-indigo-500 text-sm font-bold text-white hover:bg-indigo-400">
        Оставить заявку с этим расчётом
      </button>
    </div>
  );
}

// ---------------- Trade-in ----------------
function TradeinPanel({ catalog, onLead }: { catalog: FinanceCatalog; onLead: (f: LeadFinance) => void }) {
  return (
    <div className="grid gap-3" data-testid="buy-panel-tradein">
      <p className="text-[13px] leading-snug text-slate-300" data-testid="buy-tradein-note">{catalog.payment.tradein.note ?? 'Зачёт вашей квартиры в счёт новой после оценки.'}</p>
      <button type="button" data-testid="buy-tradein-lead" onClick={() => onLead({ method: 'tradein', programId: null, dp: null, term: null, monthly: null })} className="h-11 rounded-xl bg-indigo-500 text-sm font-bold text-white hover:bg-indigo-400">
        Заявка на оценку
      </button>
    </div>
  );
}

// ---------------- Ипотека ----------------
interface Params { dp: number; term: number; income: 'confirmed' | 'unconfirmed'; op: number; social: boolean; deposit: number }

const classify = (e: string): 'dp' | 'term' | 'op' | 'other' => (e.startsWith('взнос') ? 'dp' : e.startsWith('срок') ? 'term' : e.startsWith('оценочный') ? 'op' : 'other');

/** Один расчёт по программе с параметрами калькулятора; программы с фиксированным взносом и сроком считаются по своим значениям. */
function runQuote(p: Prog, price: number, prm: Params, object: 'ddu' | 'ready', variant: string, finish: string | null): Quote {
  const c = controlsOf(p, p.kind === 'grid' ? prm.income : 'confirmed', finish);
  const dp = c.dpFixed ? c.dpMin : Math.min(Math.max(prm.dp, 0), 1);
  const term = c.termFixed ? c.termMin : prm.term;
  const opts: QuoteOpts = { income: p.kind === 'grid' ? prm.income : 'confirmed', object, variant, op: prm.op, social: prm.social, deposit: p.kind === 'savings' ? prm.deposit : null, finish };
  return calcQuote(p, price, dp, term, opts);
}

function StepChart({ steps }: { steps: NonNullable<Quote['steps']> }) {
  const max = Math.max(...steps.map((s) => s.monthly), 1);
  return (
    <div data-testid="buy-steps" className="grid gap-2">
      <div className="flex h-16 items-end gap-1" data-testid="buy-chart" aria-hidden="true">
        {steps.map((s, i) => (
          <div key={i} style={{ flex: Math.max(1, s.to - s.from + 1), height: `${Math.max(12, (s.monthly / max) * 100)}%` }} className={clsx('rounded-t-md', i === 0 ? 'bg-indigo-500' : i === 1 ? 'bg-sky-500' : 'bg-emerald-500')} />
        ))}
      </div>
      <ol className="space-y-1">
        {steps.map((s, i) => (
          <li key={i} data-testid="buy-step" className="flex items-baseline justify-between gap-2 text-[12px]">
            <span className="flex min-w-0 items-baseline gap-1.5">
              <span className={clsx('size-2 shrink-0 rounded-full', i === 0 ? 'bg-indigo-500' : i === 1 ? 'bg-sky-500' : 'bg-emerald-500')} />
              <span className="text-slate-300">{s.from}–{s.to} мес. · {pct(s.rate)}{s.note && <span className="text-slate-500"> · {s.note}</span>}</span>
            </span>
            <span className="shrink-0 font-bold tabular-nums text-white">{tenge(s.monthly)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function ComparePanel({ programs, price, prm, object, variantOf, current, onPick, finish }: { programs: Prog[]; price: number; prm: Params; object: 'ddu' | 'ready'; variantOf: (id: string) => string; current: string; onPick: (id: string) => void; finish: string | null }) {
  const catalog = useFinanceCatalog().data;
  const rows = useMemo(() => {
    const list = programs.map((p) => {
      const q = runQuote(p, price, prm, object, variantOf(p.id), finish);
      const ok = q.errors.length === 0 && q.monthly != null;
      return { p, q, ok };
    });
    return list.sort((a, b) => (a.ok === b.ok ? (a.ok ? (a.q.monthly ?? 0) - (b.q.monthly ?? 0) : 0) : a.ok ? -1 : 1));
  }, [programs, price, prm, object, variantOf, finish]);
  return (
    <div className="mt-2 overflow-hidden rounded-xl ring-1 ring-white/10" data-testid="buy-compare">
      <table className="w-full border-collapse text-left text-[12px]">
        <caption className="sr-only">Сравнение программ при текущих взносе и сроке</caption>
        <thead className="bg-ink-950/70 text-[10px] uppercase tracking-wide text-slate-500">
          <tr><th className="px-2 py-1.5 font-semibold">Программа</th><th className="px-2 py-1.5 text-right font-semibold">Ставка</th><th className="px-2 py-1.5 text-right font-semibold">Платёж</th><th className="px-2 py-1.5 text-right font-semibold">Переплата</th></tr>
        </thead>
        <tbody className="divide-y divide-white/5">
          {rows.map(({ p, q, ok }) => (
            <tr key={p.id} data-testid="buy-compare-row" data-program={p.id} data-ok={ok ? '1' : '0'} data-monthly={ok ? q.monthly : ''} onClick={() => onPick(p.id)} className={clsx('cursor-pointer align-top hover:bg-white/5', !ok && 'text-slate-500', p.id === current && 'bg-indigo-500/10')}>
              <td className="px-2 py-1.5"><div className={clsx('font-semibold', ok ? 'text-slate-100' : 'text-slate-500')}>{p.name}</div><div className="text-[10px] text-slate-500">{bankName(catalog, p.bank)}</div>{!ok && <div className="text-[10px] text-amber-300/80" data-testid="buy-compare-reason">{q.errors[0] ?? 'нет расчёта'}</div>}</td>
              <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">{ok ? pct(q.rate) : '—'}</td>
              <td className={clsx('whitespace-nowrap px-2 py-1.5 text-right font-bold tabular-nums', ok && 'text-white')}>{ok ? tenge(q.monthly) : '—'}</td>
              <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">{ok ? tenge(q.overpay) : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function MortgagePanel({ catalog, unit, price, finish, building, complex, onLead }: { catalog: FinanceCatalog; unit: Unit; price: number; finish: string | null; building: Building | undefined; complex: Complex | null; onLead: (f: LeadFinance) => void }) {
  const ids = unit.financing.programs;
  const groups = useMemo(() => groupByBank(catalog, ids), [catalog, ids]);
  const programs = useMemo(() => groups.flatMap((g) => g.programs), [groups]);
  const [pid, setPid] = useState(programs[0]?.id ?? '');
  const p = programs.find((x) => x.id === pid) ?? programs[0];
  const [prm, setPrm] = useState<Params>({ dp: 0.3, term: 240, income: 'confirmed', op: 5, social: false, deposit: 96 });
  const [compare, setCompare] = useState(false);
  const object = objectOf(building);
  const variantOf = (id: string) => complex?.finance?.variants?.[id] ?? 'standard';

  // смена программы — взнос и срок по умолчанию в её границах
  const apply = (next: Prog, income: Params['income']) => {
    const d = defaultsOf(controlsOf(next, income, finish));
    setPrm((o) => ({ ...o, income, ...d }));
  };
  useEffect(() => {
    if (programs.length && !programs.some((x) => x.id === pid)) setPid(programs[0].id);
  }, [programs, pid]);
  useEffect(() => {
    if (p) apply(p, 'confirmed');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p?.id]);

  if (!p) return <p className="text-sm text-slate-500" data-testid="buy-no-programs">Нет подходящих ипотечных программ</p>;
  const c: Controls = controlsOf(p, p.kind === 'grid' ? prm.income : 'confirmed', finish);
  const hint = dpHint(p, finish);
  const dp = c.dpFixed ? c.dpMin : Math.min(c.dpMax, Math.max(c.dpMin, prm.dp));
  const term = c.termFixed ? c.termMin : Math.min(c.termMax, Math.max(c.termMin, prm.term));
  const eff: Params = { ...prm, dp, term };
  const q = runQuote(p, price, eff, object, variantOf(p.id), finish);
  const errs = q.errors.map((e) => ({ e, k: classify(e) }));
  const fieldErr = (k: 'dp' | 'term' | 'op') => errs.find((x) => x.k === k)?.e ?? null;
  const other = errs.filter((x) => x.k === 'other').map((x) => x.e);
  const quotaName = p.quota ? (catalog.quotas.find((x) => x.id === p.quota)?.name ?? p.quota) : null;
  const stage = stageOf(building);
  const dduCollateral = !!p.ddExtraCollateral && stage === 'ddu';
  const markup = p.markup ?? 0;
  const full = Math.round(price * 1e6 * (1 + markup)); // цена в ипотеку: взнос считается от неё
  const ok = q.errors.length === 0 && q.monthly != null;
  const deposits = (p.steps ?? []).map((s) => s.deposit);

  return (
    <div className="grid gap-3" data-testid="buy-panel-mortgage" data-program={p.id}>
      <label className="grid gap-1">
        <span className="text-xs font-semibold text-slate-400">Программа</span>
        <select value={p.id} onChange={(e) => setPid(e.target.value)} data-testid="buy-program" className="h-11 w-full rounded-xl bg-ink-950/70 px-3 text-sm font-semibold text-white ring-1 ring-white/10 focus:outline-none focus:ring-2 focus:ring-indigo-400">
          {groups.map((g) => (
            <optgroup key={g.bank.id} label={g.bank.name}>
              {g.programs.map((x) => <option key={x.id} value={x.id}>{g.bank.name} · {x.name}</option>)}
            </optgroup>
          ))}
        </select>
      </label>

      <div className="flex flex-wrap gap-1.5" data-testid="buy-badges">
        {markup > 0 && <Chip tone="amber" testId="buy-markup-badge">цена в ипотеку +{pct(markup, 1).replace(' %', '')} %</Chip>}
        {markup === 0 && p.kind !== 'deposit' && <Chip tone="emerald">без надбавки к цене</Chip>}
        {dduCollateral && <Chip tone="amber" testId="buy-collateral">нужен доп. залог на стадии ДДУ</Chip>}
        {quotaName && <Chip testId="buy-quota">квота {quotaName}</Chip>}
        {stage === 'presale' && <Chip>pre-sales</Chip>}
      </div>

      {c.income && (
        <label className="flex min-h-11 items-center gap-2.5 text-[13px] font-semibold text-slate-200">
          <input type="checkbox" checked={prm.income === 'unconfirmed'} onChange={(e) => setPrm((o) => ({ ...o, income: e.target.checked ? 'unconfirmed' : 'confirmed' }))} data-testid="buy-income" className="size-5 accent-indigo-400" />
          Без подтверждения дохода
        </label>
      )}
      {!c.dpFixed && (
        <NumberField label="Первоначальный взнос" value={dp} min={c.dpMin} max={c.dpMax} units={dpUnits('buy-dp', full)} onChange={(v) => setPrm((o) => ({ ...o, dp: v }))} hint={`от ${pct(c.dpMin, 0)} до ${pct(c.dpMax, 0)}, то есть от ${tenge(full * c.dpMin)}`} testId="buy-dp" error={fieldErr('dp')} />
      )}
      {!c.dpFixed && hint && (
        <p className="-mt-1.5 text-[12px] text-sky-200" data-testid="buy-dp-hint" data-min={String(c.dpMin)}>{hint}</p>
      )}
      {c.dpFixed && p.kind === 'otbasy' && <p className="text-[13px] text-slate-300" data-testid="buy-dp-fixed">Взнос {pct(c.dpMin, 0)} — на депозите Отбасы банка, не менее {p.depositMonths ?? 6} мес.</p>}
      {!c.termFixed && (
        <NumberField label="Срок займа" value={term} min={c.termMin} max={c.termMax} units={[monthUnit('buy-term'), yearUnit('buy-term-years')]} onChange={(v) => setPrm((o) => ({ ...o, term: v }))} hint={`от ${c.termMin} до ${c.termMax} мес. (${termText(c.termMax)})`} testId="buy-term" error={fieldErr('term')} />
      )}
      {c.op && (
        <label className="grid gap-1">
          <span className="text-xs font-semibold text-slate-400">Оценочный показатель (не меньше {p.opMin ?? 5})</span>
          <input type="number" inputMode="decimal" min={0} max={30} step={0.1} value={prm.op} onChange={(e) => setPrm((o) => ({ ...o, op: Number(e.target.value) }))} data-testid="buy-op" aria-invalid={fieldErr('op') ? true : undefined} className="h-11 w-full rounded-xl bg-ink-950/70 px-3 text-sm text-white ring-1 ring-white/10 focus:outline-none focus:ring-2 focus:ring-indigo-400" />
          {fieldErr('op') && <p className="text-xs text-rose-300" role="alert" data-testid="buy-op-error">{fieldErr('op')}</p>}
        </label>
      )}
      {c.social && (
        <label className="flex min-h-11 items-center gap-2.5 text-[13px] font-semibold text-slate-200">
          <input type="checkbox" checked={prm.social} onChange={(e) => setPrm((o) => ({ ...o, social: e.target.checked }))} data-testid="buy-social" className="size-5 accent-indigo-400" />
          Льготная категория (социально уязвимые слои)
        </label>
      )}
      {c.deposit && (
        <label className="grid gap-1">
          <span className="text-xs font-semibold text-slate-400">Срок депозита «Копилка»</span>
          <select value={prm.deposit} onChange={(e) => setPrm((o) => ({ ...o, deposit: Number(e.target.value) }))} data-testid="buy-deposit" className="h-11 w-full rounded-xl bg-ink-950/70 px-3 text-sm font-semibold text-white ring-1 ring-white/10 focus:outline-none focus:ring-2 focus:ring-indigo-400">
            {deposits.map((d) => <option key={d} value={d}>{d} мес. ({termText(d)})</option>)}
          </select>
        </label>
      )}

      {other.length > 0 && <p className="rounded-lg bg-rose-500/10 px-3 py-2 text-xs text-rose-200 ring-1 ring-rose-400/30" role="alert" data-testid="buy-error">{other.join('. ')}</p>}

      <div className="rounded-xl bg-ink-950/60 px-3 py-1.5 ring-1 ring-white/5" data-testid="buy-result" data-ok={ok ? '1' : '0'}>
        <Row label={markup > 0 ? `Цена в ипотеку (+${String(Math.round(markup * 1000) / 10).replace('.', ',')} %)` : 'Цена'} value={q.priceFull != null ? formatPriceShort(q.priceFull / 1e6) : '—'} testId="buy-price-full" />
        <Row label="Первоначальный взнос" value={q.down ? tenge(q.down) : p.kind === 'deposit' ? 'без взноса' : '—'} testId="buy-down" />
        {p.kind === 'deposit' && q.deposit != null && <Row label="Депозит-залог" value={tenge(q.deposit)} testId="buy-deposit-sum" />}
        <Row label="Сумма займа" value={tenge(q.loan)} testId="buy-loan" />
        <Row label="Ставка" value={pct(q.rate)} testId="buy-rate" />
        <div className="my-0.5 border-t border-white/10" />
        <Row label={q.steps && q.steps.length > 1 ? 'Платёж в первый период' : 'Платёж в месяц'} value={q.monthly != null ? tenge(q.monthly) : '—'} testId="buy-monthly" strong />
        <Row label="Переплата" value={q.overpay != null ? tenge(q.overpay) : '—'} testId="buy-overpay" />
      </div>
      {q.note && <p className="text-xs text-slate-500" data-testid="buy-note">{q.note}</p>}

      {q.steps && q.steps.length > 0 && <StepChart steps={q.steps} />}

      {p.extra && p.extra.length > 0 && (
        <ul className="space-y-1 text-[12px] leading-snug text-slate-300" data-testid="buy-extra">
          {p.extra.map((t) => <li key={t} className="flex gap-2"><span className="text-indigo-300">•</span><span>{t}</span></li>)}
        </ul>
      )}

      <div className="grid gap-2">
        <button type="button" data-testid="buy-compare-toggle" aria-expanded={compare} onClick={() => setCompare((v) => !v)} className="flex h-11 items-center justify-center gap-2 rounded-xl bg-white/10 text-sm font-bold text-white hover:bg-white/15">
          <Scale className="size-4" />
          {compare ? 'Скрыть сравнение' : 'Сравнить программы'}
        </button>
        {compare && <ComparePanel programs={programs} price={price} prm={eff} object={object} variantOf={variantOf} current={p.id} onPick={setPid} finish={finish} />}
        <button
          type="button" data-testid="buy-mortgage-lead" disabled={!ok}
          onClick={() => onLead({ method: 'mortgage', programId: p.id, dp: Math.round(dp * 10000) / 10000, term, monthly: q.monthly ?? null })}
          className="h-11 rounded-xl bg-indigo-500 text-sm font-bold text-white hover:bg-indigo-400 disabled:opacity-45"
        >
          Оставить заявку с этим расчётом
        </button>
      </div>
      <p className="text-center text-[11px] text-slate-500" data-testid="buy-disclaimer">Расчёт приблизительный, условия банков на {asOfText(catalog.asOf)}</p>
    </div>
  );
}

// ---------------- Блок ----------------
export function BuyBlock({ unit, price, finish, building, complex, onLead }: { unit: Unit; price: number; finish?: string | null; building: Building | undefined; complex: Complex | null; onLead: (f: LeadFinance) => void }) {
  const cat = useFinanceCatalog();
  const mobile = useIsMobile();
  const methods = (unit.financing?.methods ?? []) as PayMethod[];
  const tabs = PAY_ORDER.filter((m) => methods.includes(m));
  const [tab, setTab] = useState<PayMethod>('full');
  const [open, setOpen] = useState<boolean | null>(null); // null — по умолчанию: на телефоне свёрнут, на компьютере раскрыт
  const isOpen = open ?? !mobile;
  useEffect(() => {
    if (tabs.length && !tabs.includes(tab)) setTab(tabs[0]);
  }, [tabs.join(','), tab]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!unit.financing || !tabs.length) return null;

  return (
    <section className="rounded-2xl bg-ink-950/40 ring-1 ring-white/5" data-testid="buy" data-open={isOpen ? '1' : '0'} data-methods={tabs.join(',')}>
      <button type="button" aria-expanded={isOpen} aria-controls="buy-body" data-testid="buy-toggle" onClick={() => setOpen(!isOpen)} className="flex min-h-12 w-full items-center justify-between gap-2 px-3 text-left">
        <h3 className="text-sm font-bold text-white">Способы покупки</h3>
        <span className="flex items-center gap-1.5 text-xs text-slate-400"><ChevronDown className={clsx('size-4 transition-transform', isOpen && 'rotate-180')} /></span>
      </button>
      {isOpen && (
        <div id="buy-body" className="grid gap-3 px-3 pb-3" data-testid="buy-body">
          <div role="tablist" aria-label="Способ покупки" className="grid gap-1 rounded-xl bg-ink-950/70 p-1 ring-1 ring-white/5" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }} data-testid="buy-tabs">
            {tabs.map((m) => (
              <button key={m} type="button" role="tab" aria-selected={tab === m} data-testid={`buy-tab-${m}`} onClick={() => setTab(m)} className={clsx('min-h-10 rounded-lg px-1 text-[12px] font-bold leading-tight transition-colors', tab === m ? 'bg-indigo-500 text-white shadow' : 'text-slate-300 hover:bg-white/5')}>
                {PAY_LABEL[m]}
              </button>
            ))}
          </div>
          {cat.isLoading || !cat.data ? (
            <p className="text-sm text-slate-500" data-testid="buy-loading">Загружаем условия…</p>
          ) : cat.isError ? (
            <p className="text-sm text-rose-300" role="alert">Не удалось загрузить условия покупки</p>
          ) : tab === 'full' ? (
            <FullPanel catalog={cat.data} price={price} />
          ) : tab === 'installment' ? (
            <InstallmentPanel catalog={cat.data} price={price} building={building} onLead={onLead} />
          ) : tab === 'tradein' ? (
            <TradeinPanel catalog={cat.data} onLead={onLead} />
          ) : (
            <MortgagePanel catalog={cat.data} unit={unit} price={price} finish={finish ?? null} building={building} complex={complex} onLead={onLead} />
          )}
        </div>
      )}
    </section>
  );
}
