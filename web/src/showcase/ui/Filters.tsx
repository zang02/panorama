/* Панель фильтров: категория, комнаты, статус, цена и площадь (ручной ввод), ипотечная программа. */
import { FINISH_LABEL, FINISH_ORDER } from '../../lib/finish';
import { useMemo } from 'react';
import { RotateCcw } from 'lucide-react';
import { filtersChanged } from '../../lib/filters';
import { CATEGORY, CATEGORY_ORDER, STATUS, STATUS_ORDER } from '../../lib/status';
import { phasesOf } from '../../lib/phases';
import { useMortgagePrograms } from '../data';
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

export function Filters() {
  const f = useShowcase((s) => s.filters);
  const setFilters = useShowcase((s) => s.setFilters);
  const reset = useShowcase((s) => s.resetFilters);
  const hasView = useShowcase((s) => s.buildings.some((b) => !!b.geometry));
  const programs = useMortgagePrograms();
  const buildings = useShowcase((s) => s.buildings);
  const phases = useMemo(() => phasesOf(buildings), [buildings]);
  const togglePhase = (p: string) => setFilters({ phases: f.phases.includes(p) ? f.phases.filter((x) => x !== p) : [...f.phases, p] });
  const toggleRoom = (n: number) => setFilters({ rooms: f.rooms.includes(n) ? f.rooms.filter((r) => r !== n) : [...f.rooms, n] });

  return (
    <div className="space-y-2.5" data-testid="filters">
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
          <div className="flex gap-1.5" role="group" aria-label="Очередь" data-testid="filter-phase">
            {phases.map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={f.phases.includes(p)}
                data-testid={`filter-phase-${p}`}
                onClick={() => togglePhase(p)}
                className={`min-h-8 flex-1 rounded-lg px-1 text-[13px] font-semibold ring-1 transition-colors ${
                  f.phases.includes(p) ? 'bg-indigo-500 text-white ring-indigo-400' : 'bg-ink-950/60 text-slate-300 ring-white/10 hover:text-white'
                }`}
              >
                {p}
              </button>
            ))}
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
      <div className="grid gap-1">
        <span className="text-xs font-semibold text-slate-400">Отделка</span>
        <Segmented
          label="Отделка"
          testId="filter-finish"
          value={f.finish}
          onChange={(v) => setFilters({ finish: v })}
          options={[{ value: 'any' as const, label: 'Любая' }, ...FINISH_ORDER.map((id) => ({ value: id, label: FINISH_LABEL[id] }))]}
        />
      </div>
      <Range id="filter-price" label="Цена" unit="млн ₸" min={f.priceMin} max={f.priceMax} onMin={(v) => setFilters({ priceMin: v })} onMax={(v) => setFilters({ priceMax: v })} />
      <Range id="filter-area" label="Площадь" unit="м²" min={f.areaMin} max={f.areaMax} onMin={(v) => setFilters({ areaMin: v })} onMax={(v) => setFilters({ areaMax: v })} />
      <label className="grid grid-cols-[68px_1fr] items-center gap-2">
        <span className="text-xs font-semibold text-slate-400">Ипотека</span>
        <select
          className="w-full rounded-lg bg-ink-950/70 px-3 py-2 text-sm text-white ring-1 ring-white/10 focus:outline-none focus:ring-2 focus:ring-indigo-400"
          value={f.mortgage}
          data-testid="filter-mortgage"
          onChange={(e) => setFilters({ mortgage: e.target.value })}
        >
          <option value="all">Любая программа</option>
          {programs.data?.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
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
