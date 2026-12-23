/* Панель фильтров: категория, комнаты, статус, цена и площадь (ручной ввод), способ покупки и ипотечная программа. */
import clsx from 'clsx';
import { terraces, TERRACE_KINDS } from '../../lib/terraces';
import { KITCHENS, market, UNIT_LINES, type LiquidKind } from '../../lib/market';
import { FINISH_LABEL, FINISH_ORDER } from '../../lib/finish';
import { useMemo, useEffect } from 'react';
import { Check, ChevronDown, RotateCcw } from 'lucide-react';
import { filtersChanged, hasPlan, PLAN_LABEL, type PlanType } from '../../lib/filters';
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

function Range({ label, unit, min, max, onMin, onMax, id }: { label: string; unit: string; min: string; max: string; onMin: (v: string) => void; onMax: (v: string) => void; id: string }) {
  const input = 'w-full min-w-0 rounded-lg bg-ink-950/70 px-2.5 py-2 text-sm text-white ring-1 ring-white/10 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-400';
  return (
    <div className="grid grid-cols-[68px_1fr_1fr] items-center gap-2">
      <div className="text-xs font-semibold leading-tight text-slate-400">
        {label}
        <span className="block font-medium text-slate-500">{unit}</span>
      </div>
      <input className={input} inputMode="decimal" placeholder="от" aria-label={`${label}: от`} data-testid={`${id}-min`} value={min} onChange={(e) => onMin(e.target.value)} />
      <input className={input} inputMode="decimal" placeholder="до" aria-label={`${label}: до`} data-testid={`${id}-max`} value={max} onChange={(e) => onMax(e.target.value)} />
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

/** Группа с выбором нескольких вариантов; ничего не выбрано — неважно. */
function MultiChoice<T extends string>({ label, testId, options, value, onChange }: { label: string; testId: string; options: { value: T; label: string }[]; value: T[]; onChange: (v: T[]) => void }) {
  if (!options.length) return null;
  return (
    <fieldset data-testid={testId}>
      <legend className="mb-1 text-xs font-semibold text-slate-400">{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => {
          const on = value.includes(o.value);
          return (
            <label key={o.value} className={clsx('relative inline-flex min-h-11 cursor-pointer items-center sm:min-h-9 gap-2 rounded-xl px-2.5 text-[13px] font-semibold ring-1 transition-colors focus-within:ring-2 focus-within:ring-indigo-400',
              on ? 'bg-indigo-500/25 text-white ring-indigo-400' : 'bg-ink-950/60 text-slate-300 ring-white/10 hover:text-white')}>
              <input type="checkbox" className="peer absolute inset-0 size-full cursor-pointer opacity-0" checked={on} data-testid={`${testId}-${o.value}`} onChange={() => onChange(on ? value.filter((x) => x !== o.value) : [...value, o.value])} />
              <span aria-hidden="true" className={clsx('grid size-4 place-items-center rounded border', on ? 'border-indigo-300 bg-indigo-500' : 'border-white/30')}>{on && <Check className="size-3" />}</span>
              {o.label}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

const PLANS: PlanType[] = ['through', 'corner', 'single'];

const LIQUID_LABEL: Record<LiquidKind, string> = { apartment: 'Квартиры', commercial: 'Коммерция' };

/** Раздел «Дополнительно»: высоколиквидные варианты, террасы, отделка, планировка, кухня, линия коммерции.
    Показываем только то, что есть в этом ЖК и относится к выбранной категории. */
function ExtraFilters() {
  const f = useShowcase((s) => s.filters);
  const setFilters = useShowcase((s) => s.setFilters);
  const units = useShowcase((s) => s.units);
  const has = useMemo(() => {
    const show = (c: LiquidKind) => f.category === 'all' || f.category === c;
    const ap = show('apartment') ? units.filter((u) => u.category === 'apartment') : [];
    const com = show('commercial') ? units.filter((u) => u.category === 'commercial') : [];
    return {
      terraces: TERRACE_KINDS.filter((k) => ap.some((u) => u.terrace?.kind === k)),
      finishes: FINISH_ORDER.filter((k) => ap.some((u) => u.finishPrices?.[k] != null)),
      plans: PLANS.filter((k) => ap.some((u) => hasPlan(u, k))),
      kitchens: KITCHENS.filter((k) => ap.some((u) => u.kitchen === k)),
      lines: UNIT_LINES.filter((k) => com.some((u) => u.line === k)),
      liquid: (['apartment', 'commercial'] as const).filter((k) => (k === 'apartment' ? ap : com).some((u) => u.liquid)),
    };
  }, [units, f.category]);
  // в другом ЖК или категории выбранного варианта может не быть — снимаем его, чтобы список не оказался пустым
  useEffect(() => {
    if (!units.length) return;
    const t = f.terraces.filter((k) => has.terraces.includes(k)), n = f.finishes.filter((k) => has.finishes.includes(k)), p = f.plans.filter((k) => has.plans.includes(k));
    const k = f.kitchens.filter((x) => has.kitchens.includes(x)), l = f.lines.filter((x) => has.lines.includes(x)), q = f.liquid.filter((x) => has.liquid.includes(x));
    if (t.length !== f.terraces.length || n.length !== f.finishes.length || p.length !== f.plans.length || k.length !== f.kitchens.length || l.length !== f.lines.length || q.length !== f.liquid.length)
      setFilters({ terraces: t, finishes: n, plans: p, kitchens: k, lines: l, liquid: q });
  }, [units, has, f.terraces, f.finishes, f.plans, f.kitchens, f.lines, f.liquid, setFilters]);
  const n = f.terraces.length + f.finishes.length + f.plans.length + f.kitchens.length + f.lines.length + f.liquid.length;
  if (!Object.values(has).some((l) => l.length)) return null;
  return (
    <details open className="group rounded-xl bg-white/[0.03] ring-1 ring-white/10" data-testid="filter-extra">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-[13px] font-bold text-slate-200">
        Дополнительно
        {n > 0 && <span className="rounded-full bg-indigo-500 px-1.5 text-[11px] text-white" data-testid="filter-extra-count">{n}</span>}
        <ChevronDown className="ml-auto size-4 text-slate-400 transition-transform group-open:rotate-180" />
      </summary>
      <div className="grid gap-2.5 px-3 pb-3">
        <MultiChoice label="Высоколиквидные варианты" testId="filter-liquid" options={has.liquid.map((k) => ({ value: k, label: LIQUID_LABEL[k] }))} value={f.liquid} onChange={(v) => setFilters({ liquid: v })} />
        <MultiChoice label="Терраса" testId="filter-terrace" options={has.terraces.map((k) => ({ value: k, label: k === 'setback' ? 'Отступ фасада' : terraces().SHORT[k] }))} value={f.terraces} onChange={(v) => setFilters({ terraces: v })} />
        <MultiChoice label="Отделка" testId="filter-finish" options={has.finishes.map((k) => ({ value: k, label: FINISH_LABEL[k] }))} value={f.finishes} onChange={(v) => setFilters({ finishes: v })} />
        <MultiChoice label="Планировка" testId="filter-plan" options={has.plans.map((k) => ({ value: k, label: PLAN_LABEL[k] }))} value={f.plans} onChange={(v) => setFilters({ plans: v })} />
        <MultiChoice label="Кухня" testId="filter-kitchen" options={has.kitchens.map((k) => ({ value: k, label: market().KITCHEN[k] }))} value={f.kitchens} onChange={(v) => setFilters({ kitchens: v })} />
        <MultiChoice label="Коммерция: расположение" testId="filter-line" options={has.lines.map((k) => ({ value: k, label: market().LINE[k] }))} value={f.lines} onChange={(v) => setFilters({ lines: v })} />
        <p className="text-[11px] text-slate-500">Можно выбрать несколько вариантов</p>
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
