/* Всплывающие элементы поверх сцены: карточка при наведении, навигация камеры, легенда, настройки. */
import { useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, Settings2 } from 'lucide-react';
import clsx from 'clsx';
import { formatArea, formatPriceShort, unitKind } from '../../lib/format';
import { PlanSVG } from '../../lib/plan';
import { STATUS, STATUS_ORDER } from '../../lib/status';
import { useShowcase } from '../store';
import { PRESETS, VIEW_STEP, viewAt } from '../scene/views';
import { IconButton, Segmented, StatusBadge } from './common';

/** Планировка при наведении: следует за курсором (для наведения из 3D, кадров и плана этажа). */
export function HoverCard() {
  const hoverId = useShowcase((s) => s.hoverId);
  const pos = useShowcase((s) => s.hoverPos);
  const unit = useShowcase((s) => (hoverId ? s.unitById.get(hoverId) : undefined));
  const building = useShowcase((s) => s.buildings.find((b) => b.id === unit?.buildingId));
  if (!unit || !pos) return null;
  const W = 232;
  const left = pos.x + 18 + W > window.innerWidth ? pos.x - W - 18 : pos.x + 18;
  const top = Math.min(pos.y + 14, window.innerHeight - 250);
  return (
    <div
      className="glass pointer-events-none fixed z-30 rounded-2xl p-3 shadow-2xl"
      style={{ left, top, width: W }}
      data-testid="hover-card"
      role="tooltip"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-sm font-extrabold text-white">{unitKind(unit)}</div>
          <div className="truncate text-xs text-slate-400">№{unit.number} · {building?.name} · {unit.floor} этаж</div>
        </div>
      </div>
      <PlanSVG unit={unit} />
      <div className="mt-2 flex items-center justify-between">
        <div className="text-base font-extrabold tabular-nums text-white">{formatPriceShort(unit.price)}</div>
        <div className="text-xs font-semibold text-slate-300">{formatArea(unit.area)}</div>
      </div>
      <div className="mt-1.5"><StatusBadge status={unit.status} /></div>
    </div>
  );
}

/** Точки обзора 360°: стрелки перехода, пресеты, автооблёт. */
export function CameraNav({ className }: { className?: string }) {
  const buildings = useShowcase((s) => s.buildings);
  const flyTo = useShowcase((s) => s.flyTo);
  const viewAz = useShowcase((s) => s.viewAz);
  const autoRotate = useShowcase((s) => s.autoRotate);
  const set = useShowcase((s) => s.set);
  const [preset, setPreset] = useState('overview');

  const go = (az: number, el: number, k: number) => {
    const v = viewAt(buildings, az, el, k);
    flyTo(v.pos, v.target);
  };
  const turn = (dir: 1 | -1) => {
    const az = viewAz + dir * VIEW_STEP;
    set({ viewAz: az, autoRotate: false });
    const p = PRESETS.find((x) => x.id === preset) ?? PRESETS[0];
    go(az, p.el, p.k);
  };
  return (
    <div className={clsx('glass flex items-center gap-1 rounded-2xl p-1.5 shadow-xl', className)} data-testid="camera-nav">
      <IconButton label="Повернуть влево" onClick={() => turn(-1)} testId="cam-prev"><ChevronLeft className="size-5" /></IconButton>
      <div className="flex gap-0.5">
        {PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => {
              setPreset(p.id);
              set({ viewAz: p.az, autoRotate: false });
              go(p.az, p.el, p.k);
            }}
            className={clsx('min-h-10 rounded-xl px-3 text-[13px] font-semibold transition-colors', preset === p.id ? 'bg-white/15 text-white' : 'text-slate-400 hover:text-white')}
          >
            {p.label}
          </button>
        ))}
      </div>
      <IconButton label="Повернуть вправо" onClick={() => turn(1)} testId="cam-next"><ChevronRight className="size-5" /></IconButton>
      <div className="mx-0.5 h-6 w-px bg-white/10" />
      <IconButton label={autoRotate ? 'Остановить облёт' : 'Автооблёт'} onClick={() => set({ autoRotate: !autoRotate })} testId="cam-auto" className={autoRotate ? 'bg-indigo-500/30 text-indigo-100' : ''}>
        {autoRotate ? <Pause className="size-5" /> : <Play className="size-5" />}
      </IconButton>
    </div>
  );
}

/** Легенда статусов со счётчиками по текущим фильтрам. */
export function Legend({ className }: { className?: string }) {
  const units = useShowcase((s) => s.units);
  const ids = useShowcase((s) => s.matchIds);
  const counts = { free: 0, reserved: 0, sold: 0 };
  for (const u of units) if (ids.has(u.id)) counts[u.status]++;
  return (
    <div className={clsx('glass flex items-center gap-4 rounded-2xl px-4 py-2.5 text-xs font-semibold text-slate-200 shadow-xl', className)} data-testid="legend">
      {STATUS_ORDER.map((s) => (
        <span key={s} className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-full" style={{ background: STATUS[s].color }} />
          {STATUS[s].label}
          <span className="tabular-nums text-slate-400">{counts[s]}</span>
        </span>
      ))}
    </div>
  );
}

/** Настройки вида: окраска окон, стиль города, модели района. */
export function SettingsMenu() {
  const [open, setOpen] = useState(false);
  const colorMode = useShowcase((s) => s.colorMode);
  const cityStyle = useShowcase((s) => s.cityStyle);
  const envModels = useShowcase((s) => s.envModels);
  const set = useShowcase((s) => s.set);
  return (
    <div className="relative">
      <IconButton label="Настройки вида" onClick={() => setOpen((o) => !o)} testId="settings-toggle" className={clsx('glass', open && 'ring-2 ring-indigo-400')}>
        <Settings2 className="size-5" />
      </IconButton>
      {open && (
        <div className="glass absolute right-0 top-12 z-40 w-72 space-y-3.5 rounded-2xl p-4 shadow-2xl" data-testid="settings-menu">
          <div>
            <div className="mb-1.5 text-xs font-semibold text-slate-400">Окна квартир</div>
            <Segmented label="Окраска окон" testId="set-color" value={colorMode} onChange={(v) => set({ colorMode: v })} options={[{ value: 'status', label: 'По статусу' }, { value: 'plain', label: 'Как есть' }]} />
          </div>
          <div>
            <div className="mb-1.5 text-xs font-semibold text-slate-400">Город вокруг</div>
            <Segmented label="Стиль города" testId="set-city" value={cityStyle} onChange={(v) => set({ cityStyle: v })} options={[{ value: 'matte', label: 'Макет' }, { value: 'kenney', label: 'Текстуры' }]} />
          </div>
          <div>
            <div className="mb-1.5 text-xs font-semibold text-slate-400">Здания района</div>
            <Segmented label="Модели района" testId="set-env" value={envModels ? 'models' : 'simple'} onChange={(v) => set({ envModels: v === 'models' })} options={[{ value: 'models', label: '3D-модели' }, { value: 'simple', label: 'Простые' }]} />
          </div>
        </div>
      )}
    </div>
  );
}
