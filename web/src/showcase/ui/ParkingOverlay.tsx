/* Режим «Паркинг»: переключатель уровней, раздвижка, кнопка плана и карточка места при наведении. */
import { useMemo } from 'react';
import { Map as MapIcon, MoveVertical } from 'lucide-react';
import clsx from 'clsx';
import type { Unit } from '../../api/client';
import { formatArea, formatPriceShort } from '../../lib/format';
import { levelLabel, nearLiftText, spotKindText } from '../../lib/parking';
import { plural } from '../../lib/format';
import { useShowcase } from '../store';
import { useParkingSite, useParkingSites } from '../parkingSite';
import { Segmented, StatusBadge } from './common';
import { unitLabel } from '../../lib/numbering';

export function ParkingControls({ className }: { className?: string }) {
  const level = useShowcase((s) => s.parkingLevel);
  const explode = useShowcase((s) => s.parkingExplode);
  const set = useShowcase((s) => s.set);
  const openPlan = useShowcase((s) => s.openParkingPlan);
  const site = useParkingSite();
  const sites = useParkingSites();
  const setSite = useShowcase((s) => s.setParkingBuilding);
  const units = useShowcase((s) => s.units);
  const totals = useMemo(() => {
    const ids = new Set(sites.map((x) => x.building.id));
    const mine = site?.building.id;
    const t = { spots: 0, storages: 0, freeSpots: 0, mySpots: 0, myStorages: 0, myFreeSpots: 0 };
    for (const u of units) {
      if (!ids.has(u.buildingId)) continue;
      const isSpot = u.category === 'parking';
      const isSt = u.category === 'storage';
      if (!isSpot && !isSt) continue;
      if (isSpot) { t.spots++; if (u.status === 'free') t.freeSpots++; } else t.storages++;
      if (u.buildingId === mine) { if (isSpot) { t.mySpots++; if (u.status === 'free') t.myFreeSpots++; } else t.myStorages++; }
    }
    return t;
  }, [units, sites, site]);
  const phaseBy = useShowcase((s) => s.phaseByBuilding);
  // «мест на квартиру»: места паркинга очереди / квартиры той же очереди (без очередей — все квартиры ЖК)
  const ratio = useMemo(() => {
    if (!site) return null;
    const ph = site.building.phase ?? null;
    let apts = 0;
    for (const u of units) if (u.category === 'apartment' && (phaseBy.get(u.buildingId) ?? null) === ph) apts++;
    return apts ? { apts, value: totals.mySpots / apts } : null;
  }, [site, units, phaseBy, totals.mySpots]);
  const laneStats = useShowcase((s) => s.laneArrows);
  const rows = useMemo(() => {
    if (!site) return [];
    return site.geo.levels.map((l) => {
      const here = units.filter((u) => u.buildingId === site.building.id && u.floor === l.level);
      const spots = here.filter((u) => u.category === 'parking');
      const stor = here.filter((u) => u.category === 'storage');
      return {
        level: l.level,
        spots: spots.length || l.spots,
        storages: stor.length || l.storages || 0,
        freeSpots: spots.filter((u) => u.status === 'free').length,
        freeStorages: stor.filter((u) => u.status === 'free').length,
      };
    });
  }, [site, units]);
  if (!site) return null;
  const options = [{ value: 'all', label: 'Все' }, ...site.geo.levels.map((l) => ({ value: String(l.level), label: levelLabel(l.level) }))];
  return (
    <div className={clsx('glass flex w-fit max-w-full flex-col gap-2 rounded-2xl p-2 shadow-xl', className)} data-testid="parking-controls" data-lane-arrows={JSON.stringify(laneStats)}>
 {sites.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="Очередь паркинга" data-testid="parking-sites">
          <span className="px-1 text-xs font-semibold text-slate-400">Очередь</span>
          {sites.map((x) => (
            <button
              key={x.building.id}
              type="button"
              role="radio"
              aria-checked={site?.building.id === x.building.id}
              data-testid={`parking-site-${x.building.code}`}
              title={x.building.name}
              onClick={() => setSite(x.building.id)}
              className={clsx('min-h-9 min-w-11 rounded-xl px-3 text-[13px] font-extrabold ring-1 ring-white/10', site?.building.id === x.building.id ? 'bg-indigo-500 text-white' : 'bg-ink-950/60 text-slate-300 hover:text-white')}
            >
              {x.building.code}
            </button>
          ))}
        </div>
      )}
      <div className="px-1 text-[12px] leading-snug text-slate-300" data-testid="parking-counts">
        <span className="font-bold text-white">{site?.building.name}</span>
        <span className="block"><span data-testid="parking-site-spots">{totals.mySpots}</span> {plural(totals.mySpots, ['место', 'места', 'мест'])} · <span data-testid="parking-site-storages">{totals.myStorages}</span> {plural(totals.myStorages, ['кладовая', 'кладовые', 'кладовых'])}
          {sites.length > 1 && <> · в ЖК всего <span data-testid="parking-total-spots">{totals.spots}</span> {plural(totals.spots, ['место', 'места', 'мест'])}, <span data-testid="parking-total-storages">{totals.storages}</span> {plural(totals.storages, ['кладовая', 'кладовые', 'кладовых'])}</>}
        </span>
      </div>
      {ratio && (
        <div className="px-1 text-[12px] text-slate-300" data-testid="parking-ratio" data-ratio={ratio.value.toFixed(3)}>
          мест на квартиру: <span className="font-bold text-white">{ratio.value.toFixed(2).replace('.', ',')}</span> <span className="text-slate-500">({totals.mySpots} мест на {ratio.apts} {plural(ratio.apts, ['квартиру', 'квартиры', 'квартир'])} очереди)</span>
        </div>
      )}
      <ul className="grid gap-1" data-testid="parking-levels" aria-label="Уровни паркинга">
        {rows.map((r) => (
          <li key={r.level}>
            <button
              type="button"
              onClick={() => set({ parkingLevel: level === r.level ? 'all' : r.level })}
              aria-pressed={level === r.level}
              data-testid={`parking-level-row-${r.level}`}
              className={clsx('flex w-full items-center gap-2 rounded-xl px-3 py-1.5 text-left text-[13px] ring-1 ring-white/10', level === r.level ? 'bg-indigo-500/80 text-white' : 'bg-ink-950/50 text-slate-200 hover:text-white')}
            >
              <span className="w-8 font-extrabold tabular-nums">{levelLabel(r.level)}</span>
              <span data-testid="level-spots">{r.spots} {plural(r.spots, ['место', 'места', 'мест'])}</span>
              <span className="opacity-60">·</span>
              <span data-testid="level-storages">{r.storages} {plural(r.storages, ['кладовая', 'кладовые', 'кладовых'])}</span>
              <span className="ml-auto text-[11px] font-medium text-emerald-300">своб. {r.freeSpots} / {r.freeStorages}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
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
    </div>
  );
}

/** Карточка места или кладовой при наведении (3D, список). */
export function SpotHover({ unit, pos }: { unit: Unit; pos: { x: number; y: number } }) {
  const W = 236;
  const left = pos.x + 18 + W > window.innerWidth ? pos.x - W - 18 : pos.x + 18;
  const top = Math.min(pos.y + 14, window.innerHeight - 230);
  const lift = nearLiftText(unit);
  const storage = unit.category === 'storage';
  return (
    <div className="glass pointer-events-none fixed z-30 rounded-2xl p-3 shadow-2xl" style={{ left, top, width: W }} data-testid="hover-card" data-kind={storage ? 'storage' : 'spot'} role="tooltip">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-sm font-extrabold text-white">{unitLabel(unit)}</div>
          <div className="text-xs text-slate-400">Уровень {levelLabel(unit.floor)} · {storage ? 'у проезда, дверь в проезд' : spotKindText(unit)}</div>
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
