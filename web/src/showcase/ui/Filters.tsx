/* Панель фильтров: категория, комнаты, статус, цена и площадь (ручной ввод), способ покупки и ипотечная программа. */
import clsx from 'clsx';
import { terraces, TERRACE_KINDS } from '../../lib/terraces';
import { COMPASS, EDGES, KITCHENS, market, SIGHTS, UNIT_LINES, type LiquidKind } from '../../lib/market';
import { FINISH_LABEL, FINISH_ORDER } from '../../lib/finish';
import { useMemo, useEffect, useState } from 'react';
import { Check, ChevronDown, RotateCcw, X } from 'lucide-react';
import { aptExtra, ceilOn, comExtra, DEFAULT_FILTERS, exclCount, extraOf, filtersChanged, hasExtra, matchUnit, NO_EXTRA, PLAN_LABEL, type ExtraKey, type Filters as FiltersState, type PlanType } from '../../lib/filters';
import type { Unit } from '../../api/client';
import { parseNumberQuery } from '../../lib/numbering';
import { CATEGORY, CATEGORY_ORDER, STATUS, STATUS_ORDER } from '../../lib/status';
import { phasesOf } from '../../lib/phases';
import { useFinanceCatalog } from '../data';
import { PAY_LABEL, groupByBank, stageLine, stageOf, type Prog } from '../../lib/finance';
import { useShowcase } from '../store';
import { SUN_CLASSES, SUN_COLOR, SUN_LABEL, dayLabel, quickDates } from '../../lib/sun';
import { Segmented } from './common';

const ROOMS = [
  { n: 0, label: 'Студия' },
  { n: 1, label: '1' },
  { n: 2, label: '2' },
  { n: 3, label: '3' },
  { n: 4, label: '4' },
];

function Range({ label, unit, min, max, onMin, onMax, id, hint }: { hint?: [string, string]; label: string; unit: string; min: string; max: string; onMin: (v: string) => void; onMax: (v: string) => void; id: string }) {
  const input = 'w-full min-w-0 rounded-lg bg-ink-950/70 px-2.5 py-2 text-sm text-white ring-1 ring-white/10 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-400';
  return (
    <div className="grid grid-cols-[68px_1fr_1fr] items-center gap-2">
      <div className="text-xs font-semibold leading-tight text-slate-400">
        {label}
        <span className="block font-medium text-slate-500">{unit}</span>
      </div>
      <input className={input} inputMode="decimal" placeholder={hint ? `от ${hint[0]}` : 'от'} aria-label={`${label}: от`} data-testid={`${id}-min`} value={min} onChange={(e) => onMin(e.target.value)} />
      <input className={input} inputMode="decimal" placeholder={hint ? `до ${hint[1]}` : 'до'} aria-label={`${label}: до`} data-testid={`${id}-max`} value={max} onChange={(e) => onMax(e.target.value)} />
    </div>
  );
}

/** Фильтр «Солнце»: класс инсоляции на дату режима «Солнце» (по умолчанию 21 марта). */
function SunFilter() {
  const f = useShowcase((s) => s.filters);
  const setFilters = useShowcase((s) => s.setFilters);
  const sun = useShowcase((s) => s.sun);
  const setSun = useShowcase((s) => s.setSun);
  const progress = useShowcase((s) => s.sunProgress);
  const pick = (v: typeof f.sun) => {
    // дату человек не выбирал — берём 21 марта (равноденствие), чтобы фильтр не зависел от сегодняшнего дня
    if (v !== 'all' && !sun.dateSet) setSun({ date: quickDates(sun.date)[0].date, dateSet: true });
    setFilters({ sun: v });
  };
  return (
    <div className="grid gap-1" data-testid="filter-sun-group">
      <span className="text-xs font-semibold text-slate-400">
        Солнце{f.sun !== 'all' && <span className="font-medium text-slate-500" data-testid="filter-sun-date"> · на {dayLabel(sun.date)}{progress !== null ? ' · считаем…' : ''}</span>}
      </span>
      <Segmented
        label="Солнце"
        testId="filter-sun"
        dense
        value={f.sun}
        onChange={pick}
        options={[
          { value: 'all' as const, label: 'Любое' },
          ...SUN_CLASSES.map((c) => ({
            value: c,
            title: SUN_LABEL[c],
            label: (
              <span className="inline-flex items-center gap-1" data-testid={`filter-sun-${c}`}>
                <span className="size-2 rounded-full" style={{ background: SUN_COLOR[c] }} />
                {SUN_LABEL[c]}
              </span>
            ),
          })),
        ]}
      />
    </div>
  );
}

/** Число на флажке: сколько найдётся после нажатия, add — сколько добавится, minus — сколько уберёт исключение. */
type Count = { n: number; add?: boolean; minus?: boolean };

/** Группа с выбором нескольких вариантов; ничего не выбрано — неважно. excluded — исключённые варианты (красные, зачёркнуты). */
function MultiChoice<T extends string>({ label, testId, options, value, onChange, count, excluded = [] }: { excluded?: string[]; label: string; testId: string; options: { value: T; label: string }[]; value: T[]; onChange: (v: T[]) => void; count?: (v: T) => Count }) {
  if (!options.length) return null;
  return (
    <fieldset data-testid={testId}>
      <legend className="mb-1 text-xs font-semibold text-slate-400">{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => {
          const on = value.includes(o.value);
          const c = count?.(o.value); // сколько найдётся после нажатия; add — столько добавится к найденным
          const ex = excluded.includes(o.value);
          const off = !on && !ex && c?.n === 0;
          return (
            <label key={o.value} data-excluded={ex || undefined} title={ex ? 'Исключено. Нажмите, чтобы вернуть' : off ? (c.minus ? 'Среди найденных таких вариантов нет' : c.add ? 'Эти варианты уже показаны' : 'С выбранными условиями таких вариантов нет') : c?.add ? 'Добавится к уже найденным' : undefined} className={clsx(off && 'opacity-45', 'relative inline-flex min-h-11 cursor-pointer items-center sm:min-h-9 gap-2 rounded-xl px-2.5 text-[13px] font-semibold ring-1 transition-colors focus-within:ring-2 focus-within:ring-indigo-400',
              ex ? 'bg-rose-500/20 text-rose-200 ring-rose-400' : on ? 'bg-indigo-500/25 text-white ring-indigo-400' : 'bg-ink-950/60 text-slate-300 ring-white/10 hover:text-white')}>
              <input type="checkbox" className="peer absolute inset-0 size-full cursor-pointer opacity-0" checked={on || ex} aria-label={ex ? `${o.label}: исключено` : undefined} disabled={off} data-testid={`${testId}-${o.value}`} onChange={() => onChange(on ? value.filter((x) => x !== o.value) : [...value, o.value])} />
              <span aria-hidden="true" className={clsx('grid size-4 place-items-center rounded border', ex ? 'border-rose-300 bg-rose-500' : on ? 'border-indigo-300 bg-indigo-500' : 'border-white/30')}>{ex ? <X className="size-3" /> : on && <Check className="size-3" />}</span>
              {ex ? <s>{o.label}</s> : o.label}
              {c && <span className="text-[11px] font-bold tabular-nums opacity-70" data-testid={`${testId}-${o.value}-n`}>{c.minus ? (c.n < 0 ? '+' : '−') : c.add ? '+' : ''}{Math.abs(c.n)}</span>}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

const PLANS: PlanType[] = ['through', 'corner', 'single'];

const EXTRA_KEYS: ExtraKey[] = ['liquid', 'sights', 'sides', 'terraces', 'finishes', 'plans', 'kitchens', 'edges', 'lines'];
const EXTRA_TITLE: Record<ExtraKey, string> = { liquid: 'Ликвидность', sights: 'Что видно из окон', sides: 'Окна выходят на', edges: 'Крайние этажи', terraces: 'Терраса', finishes: 'Отделка', plans: 'Планировка', kitchens: 'Кухня', lines: 'Расположение' };

const Block = ({ title }: { title: string }) => <h3 className="pt-1 text-[13px] font-extrabold text-white">{title}</h3>;

/** Ничего не нашлось: какое условие мешает и сколько вариантов будет без него. */
function NoMatch() {
  const f = useShowcase((s) => s.filters);
  const units = useShowcase((s) => s.units);
  const phase = useShowcase((s) => s.phaseByBuilding);
  const sun = useShowcase((s) => s.sunClass);
  const setFilters = useShowcase((s) => s.setFilters);
  const count = (g: FiltersState) => units.reduce((s, u) => s + (matchUnit(u, g, phase, sun) ? 1 : 0), 0);
  const on = EXTRA_KEYS.filter((k) => f[k].length);
  const drops: { k: string; t: string; patch: Partial<FiltersState> }[] = on.map((k) => ({ k, t: `Без условия «${EXTRA_TITLE[k]}»`, patch: { [k]: [] } as Partial<FiltersState> }));
  if (exclCount(f)) drops.push({ k: 'excl', t: 'Без исключений', patch: { excl: {} } });
  if (ceilOn(f)) drops.push({ k: 'ceil', t: 'Без условия «Высота потолка»', patch: { ceilMin: '', ceilMax: '' } });
  const by = drops.length > 1 ? drops.map((d) => ({ ...d, n: count({ ...f, ...d.patch }) })).filter((x) => x.n) : [];
  const rest: FiltersState = { ...DEFAULT_FILTERS, category: f.category, status: 'all', ...extraOf(f), excl: f.excl, ceilMin: f.ceilMin, ceilMax: f.ceilMax };
  const n0 = count(rest);
  const btn = 'min-h-10 w-full rounded-lg bg-white/10 px-2.5 text-left text-[13px] font-semibold text-white hover:bg-white/15';
  return (
    <div role="status" className="grid gap-1.5 rounded-xl bg-amber-500/10 p-2.5 ring-1 ring-amber-400/30" data-testid="filter-none">
      <b className="text-[13px] text-amber-200">Таких вариантов в этом ЖК нет</b>
      {by.map((x) => <button key={x.k} type="button" className={btn} data-testid={`filter-drop-${x.k}`} onClick={() => setFilters(x.patch)}>{x.t}: {x.n}</button>)}
      {n0 > 0 && <button type="button" className={btn} data-testid="filter-drop-rest" onClick={() => setFilters(rest)}>Сбросить остальные фильтры: {n0}</button>}
      <button type="button" className={btn} data-testid="filter-drop-all" onClick={() => setFilters({ ...NO_EXTRA, excl: {}, ceilMin: '', ceilMax: '' })}>Снять все дополнительные условия</button>
    </div>
  );
}

/** Условия квартир и коммерции не складываются: выбор условия переключает категорию, поэтому число на флажке равно «Найдено» после нажатия. */
const typeOf = (k: ExtraKey, v: string): LiquidKind => (k === 'lines' || v === 'commercial' ? 'commercial' : 'apartment');

const ruNum = (v: number) => String(Math.round(v * 100) / 100).replace('.', ',');
const exclWith = (f: FiltersState, k: ExtraKey, v: string, on: boolean): FiltersState['excl'] => {
  const l = (f.excl[k] ?? []).filter((x) => x !== v);
  return { ...f.excl, [k]: on ? [...l, v] : l };
};

/** Раздел «Дополнительно»: высоколиквидные варианты, террасы, отделка, планировка, кухня, линия коммерции.
    Показываем только то, что есть в этом ЖК и относится к выбранной категории. */
function ExtraFilters() {
  const f = useShowcase((s) => s.filters);
  const setFilters = useShowcase((s) => s.setFilters);
  const units = useShowcase((s) => s.units);
  // категорию переключил выбор условия (была «Все»): второй раздел остаётся на экране, со снятием последнего условия вернётся «Все»
  const [auto, setAuto] = useState<LiquidKind | null>(null);
  const isAuto = auto !== null && auto === f.category;
  // «Показать» — обычный выбор условий, «Исключить» — нажатие убирает варианты с условием
  const [minus, setMinus] = useState(false);
  const has = useMemo(() => {
    const show = (c: LiquidKind) => f.category === 'all' || f.category === c || (isAuto && f.category !== 'parking' && f.category !== 'storage');
    const ap = show('apartment') ? units.filter((u) => u.category === 'apartment') : [];
    const com = show('commercial') ? units.filter((u) => u.category === 'commercial') : [];
    return {
      sights: SIGHTS.filter((k) => ap.some((u) => u.views?.includes(k))),
      sides: COMPASS.filter((k) => ap.some((u) => hasExtra(u, 'sides', k))),
      edges: EDGES.filter((k) => ap.some((u) => hasExtra(u, 'edges', k))),
      terraces: TERRACE_KINDS.filter((k) => ap.some((u) => u.terrace?.kind === k)),
      finishes: FINISH_ORDER.filter((k) => ap.some((u) => u.finishPrices?.[k] != null)),
      plans: PLANS.filter((k) => ap.some((u) => hasExtra(u, 'plans', k))),
      kitchens: KITCHENS.filter((k) => ap.some((u) => u.kitchen === k)),
      lines: UNIT_LINES.filter((k) => com.some((u) => u.line === k)),
      liquid: (['apartment', 'commercial'] as const).filter((k) => (k === 'apartment' ? ap : com).some((u) => u.liquid)),
    };
  }, [units, f.category, isAuto]);
  // в другом ЖК или категории выбранного варианта может не быть — снимаем его, чтобы список не оказался пустым
  useEffect(() => {
    if (!units.length) return;
    const cur = extraOf(f) as Record<ExtraKey, string[]>;
    const patch: Record<string, string[]> = {};
    for (const k of EXTRA_KEYS) {
      const kept = cur[k].filter((x) => (has[k] as string[]).includes(x));
      if (kept.length !== cur[k].length) patch[k] = kept;
    }
    const excl: FiltersState['excl'] = {};
    let cut = false;
    for (const [k, l] of Object.entries(f.excl) as [ExtraKey, string[]][]) {
      excl[k] = l.filter((x) => (has[k] as string[]).includes(x));
      if (excl[k]!.length !== l.length) cut = true;
    }
    if (Object.keys(patch).length || cut) setFilters({ ...patch, ...(cut ? { excl } : {}) } as Partial<FiltersState>);
  }, [units, has, f, setFilters]);
  const phaseByBuilding = useShowcase((s) => s.phaseByBuilding);
  const sunClass = useShowcase((s) => s.sunClass);
  const { counts, total } = useMemo(() => {
    const m = new Map<string, Count>();
    const run = (g: FiltersState, test?: (u: Unit) => boolean) => units.reduce((s, u) => s + ((!test || test(u)) && matchUnit(u, g, phaseByBuilding, sunClass) ? 1 : 0), 0);
    const now = run(f);
    for (const k of EXTRA_KEYS)
      for (const v of has[k]) {
        const type = typeOf(k, v), cur = f[k] as string[];
        const ex = !!f.excl[k]?.includes(v);
        if (ex || minus) { // сколько вариантов убирает (или уже убрало) исключение
          m.set(`${k}:${v}`, { minus: true, n: ex ? run({ ...f, excl: exclWith(f, k, v, false) }) - now : now - run({ ...f, [k]: cur.filter((x) => x !== v), excl: exclWith(f, k, v, true) } as FiltersState) });
          continue;
        }
        const other = type === 'commercial' ? aptExtra(f) : comExtra(f);
        const base: FiltersState = { ...f, ...(other || (f.category !== 'all' && f.category !== type) ? NO_EXTRA : {}), category: type };
        const add = !other && !cur.includes(v) && k !== 'liquid' && cur.length > 0; // в группе уже что-то выбрано — «+N» к найденным
        m.set(`${k}:${v}`, { add, n: add ? run({ ...base, [k]: [...cur, v] } as FiltersState) - now : run({ ...base, [k]: [v] } as FiltersState) });
      }
    return { counts: m, total: now };
  }, [units, f, has, phaseByBuilding, sunClass, minus]);
  const cnt = (k: ExtraKey) => (v: string) => counts.get(`${k}:${v}`) ?? { n: 0 };
  const pick = <K extends ExtraKey>(k: K) => (next: FiltersState[K]) => {
    const cur = f[k] as string[];
    const hit = (next as string[]).find((v) => !cur.includes(v)) ?? cur.find((v) => !(next as string[]).includes(v))!; // нажатый вариант
    const free = (patch: Partial<FiltersState>) => { // сняли последнее условие — вернуть «Все», если категория переключилась сама
      const g = { ...f, ...patch };
      if (isAuto && !exclCount(g) && EXTRA_KEYS.every((x) => g[x].length === 0)) { setAuto(null); patch.category = 'all'; }
      setFilters(patch);
    };
    if (f.excl[k]?.includes(hit)) return free({ excl: exclWith(f, k, hit, false) });
    if (minus) return setFilters({ [k]: cur.filter((x) => x !== hit), excl: exclWith(f, k, hit, true) } as Partial<FiltersState>);
    const added = (next as string[]).find((v) => !cur.includes(v));
    const patch: Partial<FiltersState> = { [k]: next };
    if (added) {
      const type = typeOf(k, added);
      if (f.category !== type) {
        if (f.category === 'all' || isAuto) setAuto(type);
        Object.assign(patch, NO_EXTRA, { category: type, [k]: [added] });
        if (f.category === 'all' && !(type === 'commercial' ? aptExtra(f) : comExtra(f))) Object.assign(patch, extraOf(f), { [k]: next });
      }
    } else return free(patch);
    setFilters(patch);
  };
  const chosen = EXTRA_KEYS.reduce((s, k) => s + f[k].length, 0);
  const n = chosen + exclCount(f) + (ceilOn(f) ? 1 : 0);
  /** «Исключить выбранное»: все выбранные условия становятся исключёнными. */
  const invert = () => {
    let excl = f.excl;
    for (const k of EXTRA_KEYS) for (const v of f[k]) excl = exclWith({ ...f, excl }, k, v, true);
    setFilters({ ...NO_EXTRA, excl });
  };
  const ceil = useMemo(() => units.filter((u) => u.ceiling != null && (f.category === 'all' || u.category === f.category)).reduce<[number, number] | null>((a, u) => (a ? [Math.min(a[0], u.ceiling!), Math.max(a[1], u.ceiling!)] : [u.ceiling!, u.ceiling!]), null), [units, f.category]);
  const ex = (k: ExtraKey) => f.excl[k] ?? [];
  if (!Object.values(has).some((l) => l.length)) return null;
  const comAny = has.lines.length > 0 || has.liquid.includes('commercial');
  const aptAny = has.liquid.includes('apartment') || EXTRA_KEYS.some((k) => k !== 'liquid' && k !== 'lines' && has[k].length > 0);
  return (
    <details open className="group rounded-xl bg-white/[0.03] ring-1 ring-white/10" data-testid="filter-extra">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-[13px] font-bold text-slate-200">
        Дополнительно
        {n > 0 && <span className="rounded-full bg-indigo-500 px-1.5 text-[11px] text-white" data-testid="filter-extra-count">{n}</span>}
        <ChevronDown className="ml-auto size-4 text-slate-400 transition-transform group-open:rotate-180" />
      </summary>
      <div className="grid gap-2.5 px-3 pb-3">
        {n > 0 && total === 0 && <NoMatch />}
        <div role="group" aria-label="Что делать с выбранными условиями" className="grid grid-cols-2 gap-1 rounded-xl bg-ink-950/60 p-1 ring-1 ring-white/5">
          {[false, true].map((v) => (
            <button key={String(v)} type="button" aria-pressed={minus === v} onClick={() => setMinus(v)} data-testid={v ? 'filter-mode-exclude' : 'filter-mode-show'}
              className={clsx('min-h-11 rounded-lg text-[13px] font-bold sm:min-h-9', minus === v ? (v ? 'bg-rose-600 text-white' : 'bg-indigo-500 text-white') : 'text-slate-300 hover:text-white')}>{v ? 'Исключить' : 'Показать'}</button>
          ))}
        </div>
        {minus && chosen > 0 && <button type="button" onClick={invert} data-testid="filter-invert" className="min-h-11 rounded-xl bg-white/10 px-3 text-[13px] font-bold text-white hover:bg-white/15 sm:min-h-10">Исключить выбранное: {chosen}</button>}
        {(ceil || ceilOn(f)) && <Range label="Потолок" unit="высота, м" id="filter-ceil" min={f.ceilMin} max={f.ceilMax} onMin={(v) => setFilters({ ceilMin: v })} onMax={(v) => setFilters({ ceilMax: v })} hint={ceil ? [ruNum(ceil[0]), ruNum(ceil[1])] : undefined} />}
        {aptAny && <Block title="Квартиры" />}
        <MultiChoice label="Ликвидность" testId="filter-liquid" options={has.liquid.filter((k) => k === 'apartment').map((k) => ({ value: k, label: 'Высоколиквидные' }))} value={f.liquid} onChange={pick('liquid')} count={cnt('liquid')} excluded={ex('liquid')} />
        <MultiChoice label="Что видно из окон" testId="filter-sight" options={has.sights.map((k) => ({ value: k, label: market().VIEW[k] }))} value={f.sights} onChange={pick('sights')} count={cnt('sights')} excluded={ex('sights')} />
        <MultiChoice label="Окна выходят на" testId="filter-side" options={has.sides.map((k) => ({ value: k, label: market().COMPASS[k] }))} value={f.sides} onChange={pick('sides')} count={cnt('sides')} excluded={ex('sides')} />
        <MultiChoice label="Терраса" testId="filter-terrace" options={has.terraces.map((k) => ({ value: k, label: k === 'setback' ? 'Отступ фасада' : terraces().SHORT[k] }))} value={f.terraces} onChange={pick('terraces')} count={cnt('terraces')} excluded={ex('terraces')} />
        <MultiChoice label="Отделка" testId="filter-finish" options={has.finishes.map((k) => ({ value: k, label: FINISH_LABEL[k] }))} value={f.finishes} onChange={pick('finishes')} count={cnt('finishes')} excluded={ex('finishes')} />
        <MultiChoice label="Планировка" testId="filter-plan" options={has.plans.map((k) => ({ value: k, label: PLAN_LABEL[k] }))} value={f.plans} onChange={pick('plans')} count={cnt('plans')} excluded={ex('plans')} />
        <MultiChoice label="Кухня" testId="filter-kitchen" options={has.kitchens.map((k) => ({ value: k, label: market().KITCHEN[k] }))} value={f.kitchens} onChange={pick('kitchens')} count={cnt('kitchens')} excluded={ex('kitchens')} />
        <MultiChoice label="Крайние этажи" testId="filter-edge" options={has.edges.map((k) => ({ value: k, label: `${market().EDGE[k]} этаж` }))} value={f.edges} onChange={pick('edges')} count={cnt('edges')} excluded={ex('edges')} />
        {comAny && <Block title="Коммерция" />}
        <MultiChoice label="Ликвидность" testId="filter-liquid" options={has.liquid.filter((k) => k === 'commercial').map((k) => ({ value: k, label: 'Высоколиквидные' }))} value={f.liquid} onChange={pick('liquid')} count={cnt('liquid')} excluded={ex('liquid')} />
        <MultiChoice label="Расположение" testId="filter-line" options={has.lines.map((k) => ({ value: k, label: market().LINE[k] }))} value={f.lines} onChange={pick('lines')} count={cnt('lines')} excluded={ex('lines')} />
        <p className="text-[11px] text-slate-500">{minus ? 'Нажмите на условие — такие варианты уйдут с модели и из списка. «−» — сколько вариантов уберёт исключение.' : 'Число — сколько найдётся после нажатия, «+» — сколько добавится к найденным. Бледных вариантов с такими условиями нет. Метки на модели видны и сквозь дома.'}</p>
      </div>
    </details>
  );
}

export function Filters() {
  const f = useShowcase((s) => s.filters);
  const setFilters = useShowcase((s) => s.setFilters);
  const reset = useShowcase((s) => s.resetFilters);
  const hasView = useShowcase((s) => s.buildings.some((b) => !!b.geometry));
  const cat = useFinanceCatalog().data;
  const complexFin = useShowcase((s) => s.complex?.finance);
  const progGroups = useMemo(() => {
    if (!cat) return [];
    const allowed = complexFin?.programs ?? null;
    const ids = (cat.programs as unknown as Prog[]).filter((p) => p.kind !== 'todo' && (!allowed || allowed.includes(p.id))).map((p) => p.id);
    return groupByBank(cat, ids);
  }, [cat, complexFin]);
  const buildings = useShowcase((s) => s.buildings);
  const phases = useMemo(() => phasesOf(buildings), [buildings]);
  const phaseInfo = useMemo(() => new Map(phases.map((p) => [p, buildings.find((b) => b.kind === 'residential' && b.phase === p)])), [phases, buildings]);
  const togglePhase = (p: string) => setFilters({ phases: f.phases.includes(p) ? f.phases.filter((x) => x !== p) : [...f.phases, p] });
  const toggleRoom = (n: number) => setFilters({ rooms: f.rooms.includes(n) ? f.rooms.filter((r) => r !== n) : [...f.rooms, n] });

  return (
    <div className="space-y-2.5" data-testid="filters">
      <label className="grid gap-1">
        <span className="text-xs font-semibold text-slate-400">Поиск по номеру</span>
        <input
          type="search" inputMode="search" enterKeyHint="search" autoComplete="off" value={f.search} maxLength={40}
          onChange={(e) => setFilters({ search: e.target.value })}
          placeholder="125, кв 125, паркинг 15, кладовая 7"
          aria-label="Поиск по номеру помещения" data-testid="filter-search"
          className="h-11 w-full rounded-xl bg-ink-950/70 px-3 text-sm text-white ring-1 ring-white/10 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-400"
        />
        {f.search.trim() && !parseNumberQuery(f.search) && <span className="text-[11px] text-amber-300" data-testid="filter-search-hint">Введите номер: «125», «кв 125», «паркинг 15»</span>}
      </label>
      <Segmented
        label="Категория"
        testId="filter-category"
        dense
        value={f.category}
        onChange={(v) => setFilters({ category: v })}
        options={[{ value: 'all' as const, label: 'Все' }, ...CATEGORY_ORDER.map((c) => ({ value: c, label: CATEGORY[c].plural }))]}
      />
      {(f.category === 'all' || f.category === 'apartment') && <div>
        <div className="flex gap-1.5" role="group" aria-label="Количество комнат" data-testid="filter-rooms">
          {ROOMS.map((r) => (
            <button
              key={r.n}
              type="button"
              aria-pressed={f.rooms.includes(r.n)}
              onClick={() => toggleRoom(r.n)}
              className={`min-h-8 flex-1 rounded-lg px-1 text-[13px] font-semibold ring-1 transition-colors ${
                f.rooms.includes(r.n) ? 'bg-indigo-500 text-white ring-indigo-400' : 'bg-ink-950/60 text-slate-300 ring-white/10 hover:text-white'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>}
      {phases.length > 0 && (
        <div className="grid gap-1" data-testid="filter-phase-group">
          <span className="text-xs font-semibold text-slate-400">Очередь</span>
          <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Очередь" data-testid="filter-phase">
            {phases.map((p) => {
              const b = phaseInfo.get(p);
              return (
                <button
                  key={p}
                  type="button"
                  aria-pressed={f.phases.includes(p)}
                  data-testid={`filter-phase-${p}`}
                  onClick={() => togglePhase(p)}
                  title={b ? `${p}: ${stageLine(b)}` : undefined}
                  className={`flex min-h-10 items-center gap-2 rounded-lg px-2.5 text-left ring-1 transition-colors ${
                    f.phases.includes(p) ? 'bg-indigo-500 text-white ring-indigo-400' : 'bg-ink-950/60 text-slate-300 ring-white/10 hover:text-white'
                  }`}
                >
                  <span className="text-[15px] font-extrabold">{p}</span>
                  {b && <span className="min-w-0 text-[11px] font-semibold leading-tight opacity-85" data-testid={`filter-phase-${p}-stage`} data-stage={stageOf(b)}>{stageLine(b).replace(' · сдача', ' ·')}</span>}
                </button>
              );
            })}
          </div>
        </div>
      )}
      {hasView && (
        <Segmented
          label="Вид"
          testId="filter-view"
          value={f.view}
          onChange={(v) => setFilters({ view: v })}
          options={[
            { value: 'all' as const, label: 'Неважно' },
            { value: 'courtyard' as const, label: 'Во двор' },
            { value: 'city' as const, label: 'На город' },
            { value: 'corner' as const, label: 'Угловая' },
          ]}
        />
      )}
      {(f.category === 'all' || f.category === 'apartment') && <SunFilter />}
      <div>
        <Segmented
          label="Статус"
          testId="filter-status"
          value={f.status}
          onChange={(v) => setFilters({ status: v })}
          options={[
            { value: 'all' as const, label: 'Любой' },
            ...STATUS_ORDER.map((s) => ({
              value: s,
              title: STATUS[s].label,
              label: (
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-full" style={{ background: STATUS[s].color }} />
                  {STATUS[s].label}
                </span>
              ),
            })),
          ]}
        />
      </div>
      <ExtraFilters />
      <Range id="filter-price" label="Цена" unit="млн ₸" min={f.priceMin} max={f.priceMax} onMin={(v) => setFilters({ priceMin: v })} onMax={(v) => setFilters({ priceMax: v })} />
      <Range id="filter-area" label="Площадь" unit="м²" min={f.areaMin} max={f.areaMax} onMin={(v) => setFilters({ areaMin: v })} onMax={(v) => setFilters({ areaMax: v })} />
      <label className="grid grid-cols-[68px_1fr] items-center gap-2">
        <span className="text-xs font-semibold leading-tight text-slate-400">Способ покупки</span>
        <select
          className="w-full rounded-lg bg-ink-950/70 px-3 py-2 text-sm text-white ring-1 ring-white/10 focus:outline-none focus:ring-2 focus:ring-indigo-400"
          value={f.method}
          data-testid="filter-method"
          onChange={(e) => setFilters({ method: e.target.value as typeof f.method })}
        >
          <option value="all">Любой</option>
          {(['installment', 'tradein', 'mortgage'] as const).map((m) => <option key={m} value={m}>{PAY_LABEL[m]}</option>)}
        </select>
      </label>
      <label className="grid grid-cols-[68px_1fr] items-center gap-2">
        <span className="text-xs font-semibold text-slate-400">Программа</span>
        <select
          className="w-full rounded-lg bg-ink-950/70 px-3 py-2 text-sm text-white ring-1 ring-white/10 focus:outline-none focus:ring-2 focus:ring-indigo-400"
          value={f.program}
          data-testid="filter-program"
          onChange={(e) => setFilters({ program: e.target.value })}
        >
          <option value="all">Любая программа</option>
          {progGroups.map((g) => (
            <optgroup key={g.bank.id} label={g.bank.name}>
              {g.programs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </optgroup>
          ))}
        </select>
      </label>
      {filtersChanged(f) && (
        <button type="button" onClick={reset} data-testid="filter-reset" className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-indigo-300 hover:text-indigo-200">
          <RotateCcw className="size-3.5" />
          Сбросить фильтры
        </button>
      )}
    </div>
  );
}
