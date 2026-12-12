/* Режим «Паркинг»: переключатель уровней, раздвижка, кнопка плана и карточка места при наведении. */
import { useMemo } from 'react';
import { Map as MapIcon, MoveVertical } from 'lucide-react';
import clsx from 'clsx';
import type { Unit } from '../../api/client';
import { formatArea, formatPriceShort } from '../../lib/format';
import { findParking, levelLabel, nearLiftText, spotKindText } from '../../lib/parking';
import { useShowcase } from '../store';
import { Segmented, StatusBadge } from './common';

export function ParkingControls({ className }: { className?: string }) {
  const buildings = useShowcase((s) => s.buildings);
  const level = useShowcase((s) => s.parkingLevel);
  const explode = useShowcase((s) => s.parkingExplode);
  const set = useShowcase((s) => s.set);
  const openPlan = useShowcase((s) => s.openParkingPlan);
  const site = useMemo(() => findParking(buildings), [buildings]);
  if (!site) return null;
  const options = [{ value: 'all', label: 'Все' }, ...site.geo.levels.map((l) => ({ value: String(l.level), label: levelLabel(l.level) }))];
  return (
    <div className={clsx('glass flex flex-wrap items-center gap-2 rounded-2xl p-2 shadow-xl', className)} data-testid="parking-controls">
      <div className="w-48">
        <Segmented
          value={level === 'all' ? 'all' : String(level)}
          label="Уровень паркинга"
          testId="parking-level"
          onChange={(v) => set({ parkingLevel: v === 'all' ? 'all' : Number(v) })}
          options={options}
        />
      </div>
      <button
        type="button"
        aria-pressed={explode}
        onClick={() => set({ parkingExplode: !explode })}
        data-testid="parking-explode"
        className={clsx('inline-flex min-h-9 items-center gap-1.5 rounded-xl px-3 text-[13px] font-semibold ring-1 ring-white/10', explode ? 'bg-indigo-500 text-white' : 'bg-ink-950/60 text-slate-200 hover:text-white')}
      >
        <MoveVertical className="size-4" /> Раздвинуть уровни
      </button>
      <button
        type="button"
        onClick={() => openPlan(level === 'all' ? 1 : level, null)}
        data-testid="parking-open-plan"
        className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-white/10 px-3 text-[13px] font-semibold text-white hover:bg-white/15"
      >
        <MapIcon className="size-4" /> План паркинга
      </button>
    </div>
  );
}

/** Карточка места при наведении (3D, список). */
export function SpotHover({ unit, pos }: { unit: Unit; pos: { x: number; y: number } }) {
  const W = 236;
  const left = pos.x + 18 + W > window.innerWidth ? pos.x - W - 18 : pos.x + 18;
  const top = Math.min(pos.y + 14, window.innerHeight - 230);
  const lift = nearLiftText(unit);
  return (
    <div className="glass pointer-events-none fixed z-30 rounded-2xl p-3 shadow-2xl" style={{ left, top, width: W }} data-testid="hover-card" data-kind="spot" role="tooltip">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-sm font-extrabold text-white">Место {unit.number}</div>
          <div className="text-xs text-slate-400">Уровень {levelLabel(unit.floor)} · {spotKindText(unit)}</div>
        </div>
        <StatusBadge status={unit.status} />
      </div>
      <div className="mt-2 flex items-baseline justify-between">
        <div className="text-base font-extrabold tabular-nums text-white">{formatPriceShort(unit.price)}</div>
        <div className="text-xs font-semibold text-slate-300">{formatArea(unit.area)}</div>
      </div>
      {lift && <div className="mt-1.5 text-xs text-slate-300">{lift}</div>}
    </div>
  );
}
