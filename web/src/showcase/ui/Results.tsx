/* Список результатов: синхронен с подсветкой в 3D и на кадрах (наведение, выбор). */
import { useMemo, useState } from 'react';
import clsx from 'clsx';
import type { Unit } from '../../api/client';
import { levelLabel } from '../../lib/parking';
import { finishFor, priceIn } from '../../lib/filters';
import { unitLabel } from '../../lib/numbering';
import { formatArea, formatPriceShort, unitKind } from '../../lib/format';
import { useShowcase } from '../store';
import { StatusDot } from './common';

type Sort = 'price' | 'priceDesc' | 'area' | 'floor';
const SORTS: { v: Sort; label: string }[] = [
  { v: 'price', label: 'Цена ↑' },
  { v: 'priceDesc', label: 'Цена ↓' },
  { v: 'area', label: 'Площадь ↓' },
  { v: 'floor', label: 'Этаж ↓' },
];
const PAGE = 120;

export function useResults(): Unit[] {
  const units = useShowcase((s) => s.units);
  const ids = useShowcase((s) => s.matchIds);
  return useMemo(() => units.filter((u) => ids.has(u.id)), [units, ids]);
}

export function Results({ onPick, hideCount }: { onPick: (u: Unit) => void; hideCount?: boolean }) {
  const results = useResults();
  const total = useShowcase((s) => s.units.length);
  const hoverId = useShowcase((s) => s.hoverId);
  const selectedId = useShowcase((s) => s.selectedId);
  const setHover = useShowcase((s) => s.setHover);
  const buildings = useShowcase((s) => s.buildings);
  const finishes = useShowcase((s) => s.filters.finishes);
  const priceOf = (u: Parameters<typeof priceIn>[0]) => priceIn(u, finishFor(u, finishes));
  const [sort, setSort] = useState<Sort>('price');
  const [shown, setShown] = useState(PAGE);
  const names = useMemo(() => new Map(buildings.map((b) => [b.id, b.code])), [buildings]);

  const sorted = useMemo(() => {
    const l = [...results];
    l.sort((a, b) =>
      sort === 'price' ? priceOf(a) - priceOf(b) : sort === 'priceDesc' ? priceOf(b) - priceOf(a) : sort === 'area' ? b.area - a.area : b.floor - a.floor || (a.no ?? 0) - (b.no ?? 0) || a.number.localeCompare(b.number),
    );
    return l;
  }, [results, sort, finishes]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between gap-2 px-1 pb-2">
        <div className={hideCount ? 'sr-only' : 'text-sm font-bold text-white'} data-testid="results-count" aria-live="polite">
          Найдено: <span data-testid="results-count-value">{results.length}</span>
          <span className="font-medium text-slate-500"> из {total}</span>
        </div>
        <select
          aria-label="Сортировка"
          value={sort}
          onChange={(e) => setSort(e.target.value as Sort)}
          className="ml-auto rounded-lg bg-ink-950/70 px-2 py-1 text-xs font-semibold text-slate-300 ring-1 ring-white/10 focus:outline-none"
        >
          {SORTS.map((s) => <option key={s.v} value={s.v}>{s.label}</option>)}
        </select>
      </div>
      <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-1" data-testid="results-list">
        {sorted.slice(0, shown).map((u) => (
          <li key={u.id}>
            <button
              type="button"
              data-testid="result-row"
              data-unit-id={u.id}
              onMouseEnter={() => setHover(u.id)}
              onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(u.id)}
              onBlur={() => setHover(null)}
              onClick={() => onPick(u)}
              className={clsx(
                'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors',
                selectedId === u.id ? 'bg-indigo-500/25 ring-1 ring-indigo-400' : hoverId === u.id ? 'bg-white/10' : 'hover:bg-white/5',
              )}
            >
              <StatusDot status={u.status} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold text-white">{unitKind(u)}</span>
                <span className="block truncate text-xs text-slate-400">
                  {unitLabel(u)} · {formatArea(u.area)} · {u.category === 'parking' || u.category === 'storage' ? `уровень ${levelLabel(u.floor)}` : `${u.floor} этаж`} · {names.get(u.buildingId) ?? ''}
                </span>
              </span>
              <span className="shrink-0 text-sm font-bold tabular-nums text-slate-100">{formatPriceShort(priceOf(u))}</span>
            </button>
          </li>
        ))}
        {sorted.length > shown && (
          <li>
            <button type="button" onClick={() => setShown((n) => n + PAGE)} className="w-full rounded-xl py-2.5 text-sm font-semibold text-indigo-300 hover:bg-white/5">
              Показать ещё
            </button>
          </li>
        )}
        {sorted.length === 0 && (
          <li className="px-3 py-8 text-center text-sm text-slate-400" data-testid="results-empty">
            Ничего не нашлось. Расширьте условия поиска.
          </li>
        )}
      </ul>
    </div>
  );
}
