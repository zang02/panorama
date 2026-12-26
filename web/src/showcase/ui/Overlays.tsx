/* Всплывающие элементы поверх сцены: карточка при наведении, навигация камеры, легенда, настройки. */
import { useMemo, useState } from 'react';
import { phaseBuildings, phasesOf } from '../../lib/phases';
import { useQuality, type Pref } from '../../lib/quality';
import { Car, ChevronLeft, ChevronRight, Footprints, Mountain, Pause, Play, Settings2 } from 'lucide-react';
import { ZHK3D, type FootLine } from '../../lib/zhk3d';
import { buildingTop, siteBounds } from '../../lib/layout';
import clsx from 'clsx';
import { formatArea, formatPriceShort, unitKind } from '../../lib/format';
import { finishOfFilters, priceIn } from '../../lib/filters';
import { unitLabel } from '../../lib/numbering';
import { PlanSVG } from '../../lib/plan';
import { STATUS, STATUS_ORDER } from '../../lib/status';
import { IS_DEMO } from '../../lib/base';
import { useShowcase } from '../store';
import { SpotHover } from './ParkingOverlay';
import { PRESETS, VIEW_STEP, viewAt } from '../scene/views';
import { IconButton, Segmented, StatusBadge } from './common';

/** Планировка при наведении: следует за курсором (для наведения из 3D, кадров и плана этажа). */
export function HoverCard() {
  const hoverId = useShowcase((s) => s.hoverId);
  const pos = useShowcase((s) => s.hoverPos);
  const unit = useShowcase((s) => (hoverId ? s.unitById.get(hoverId) : undefined));
  const building = useShowcase((s) => s.buildings.find((b) => b.id === unit?.buildingId));
  const filters = useShowcase((s) => s.filters);
  if (!unit || !pos) return null;
  if (unit.category === 'parking' || unit.category === 'storage') return <SpotHover unit={unit} pos={pos} />;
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
          <div className="truncate text-xs text-slate-400">{unitLabel(unit)} · {building?.name} · {unit.floor} этаж</div>
        </div>
      </div>
      <PlanSVG unit={unit} finish={finishOfFilters(unit, filters)} />
      <div className="mt-2 flex items-center justify-between">
        <div className="text-base font-extrabold tabular-nums text-white">{formatPriceShort(priceIn(unit, finishOfFilters(unit, filters)))}</div>
        <div className="text-xs font-semibold text-slate-300">{formatArea(unit.area)}</div>
      </div>
      <div className="mt-1.5"><StatusBadge status={unit.status} /></div>
    </div>
  );
}

/** Точки обзора 360°: стрелки перехода, пресеты, автооблёт. */
export function CameraNav({ className, compact }: { className?: string; compact?: boolean }) {
  const buildings = useShowcase((s) => s.buildings);
  const flyTo = useShowcase((s) => s.flyTo);
  const viewAz = useShowcase((s) => s.viewAz);
  const autoRotate = useShowcase((s) => s.autoRotate);
  const set = useShowcase((s) => s.set);
  const [preset, setPreset] = useState('overview');
  const phases = useMemo(() => phasesOf(buildings), [buildings]);
  const [facadeIdx, setFacadeIdx] = useState(-1);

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
      {!compact && <IconButton label="Повернуть влево" onClick={() => turn(-1)} testId="cam-prev"><ChevronLeft className="size-5" /></IconButton>}
      <div className="flex gap-0.5">
        {PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            data-testid={`cam-${p.id}`}
            onClick={() => {
              setPreset(p.id);
              set({ viewAz: p.az, autoRotate: false });
              // «Фасады» у ЖК с очередями — по очередям: каждое нажатие переходит к фасадам следующего квадрата
              if (p.id === 'front' && phases.length > 1) {
                const i = (preset === 'front' ? facadeIdx + 1 : 0) % phases.length;
                setFacadeIdx(i);
                const v = viewAt(phaseBuildings(buildings, phases[i]), p.az, p.el, p.k);
                flyTo(v.pos, v.target);
                return;
              }
              setFacadeIdx(-1);
              go(p.az, p.el, p.k);
            }}
            data-phase-view={p.id === 'front' && phases.length > 1 && preset === 'front' ? phases[facadeIdx] ?? '' : undefined}
            className={clsx('min-h-10 rounded-xl text-[13px] font-semibold transition-colors', compact ? 'px-2.5' : 'px-3', preset === p.id ? 'bg-white/15 text-white' : 'text-slate-400 hover:text-white')}
          >
            {p.label}
          </button>
        ))}
      </div>
      {!compact && <IconButton label="Повернуть вправо" onClick={() => turn(1)} testId="cam-next"><ChevronRight className="size-5" /></IconButton>}
      <div className="mx-0.5 h-6 w-px bg-white/10" />
      <IconButton label={autoRotate ? 'Остановить облёт' : 'Автооблёт'} onClick={() => set({ autoRotate: !autoRotate })} testId="cam-auto" className={autoRotate ? 'bg-indigo-500/30 text-indigo-100' : ''}>
        {autoRotate ? <Pause className="size-5" /> : <Play className="size-5" />}
      </IconButton>
      {!compact && <SceneTools />}
    </div>
  );
}

/** Вид на горы: камера с противоположной стороны района, невысоко. */
function useMountainView(): (() => void) | null {
  const geo = useShowcase((s) => s.complex?.geo);
  if (!ZHK3D.mountains.has(geo)) return null;
  return () => {
    const st = useShowcase.getState();
    const b = siteBounds(st.buildings, []);
    const v = ZHK3D.mountains.view(geo, { cx: b.cx, cz: b.cz, R: b.radius, maxH: Math.max(10, ...st.buildings.map(buildingTop)) });
    st.set({ autoRotate: false });
    st.flyTo(v.pos, v.target);
  };
}

/** Кнопки окружения: горы, движение, проходимость у коммерции. */
function SceneTools() {
  const traffic = useShowcase((s) => s.traffic);
  const footfall = useShowcase((s) => s.footfall);
  const set = useShowcase((s) => s.set);
  const toMountains = useMountainView();
  const on = 'bg-indigo-500/30 text-indigo-100';
  return (
    <>
      <div className="mx-0.5 h-6 w-px bg-white/10" />
      {toMountains && <IconButton label="Вид на горы" onClick={toMountains} testId="cam-mountains"><Mountain className="size-5" /></IconButton>}
      <IconButton label={traffic === 'on' ? 'Скрыть движение' : 'Показать движение'} onClick={() => set({ traffic: traffic === 'on' ? 'off' : 'on' })} testId="tool-traffic" className={traffic === 'on' ? on : ''}><Car className="size-5" /></IconButton>
      <IconButton label={footfall ? 'Скрыть проходимость' : 'Проходимость у коммерции'} onClick={() => set({ footfall: !footfall })} testId="tool-footfall" className={footfall ? on : ''}><Footprints className="size-5" /></IconButton>
    </>
  );
}

const FOOT_LEGEND: [FootLine, string][] = [['first', 'первая линия'], ['alley', 'на аллею'], ['inner', 'внутренняя улица, двор']];
/** Легенда полос проходимости. */
export function FootLegend({ className }: { className?: string }) {
  const on = useShowcase((s) => s.footfall);
  if (!on) return null;
  return (
    <div className={clsx('glass rounded-2xl px-4 py-2.5 text-xs text-slate-200 shadow-xl', className)} data-testid="foot-legend">
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
        {FOOT_LEGEND.map(([k, t]) => (
          <span key={k} className="inline-flex items-center gap-1.5">
            <span className="h-2 w-5 rounded-full" style={{ background: `#${ZHK3D.traffic.LEVEL[k].color.toString(16).padStart(6, '0')}` }} />
            <b>{ZHK3D.traffic.LEVEL[k].name}</b> {t}
          </span>
        ))}
      </div>
      <div className="mt-1 text-center text-[11px] text-slate-400">Условная оценка по расположению помещений, не замер потока</div>
    </div>
  );
}

function Switch({ label, note, on, onChange, testId }: { label: string; note?: string; on: boolean; onChange: () => void; testId: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={onChange} data-testid={testId} className="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl bg-ink-950/60 px-3 text-left ring-1 ring-white/10">
      <span>
        <span className="block text-[13px] font-bold text-white">{label}</span>
        {note && <span className="block text-[11px] leading-tight text-slate-400">{note}</span>}
      </span>
      <span className={clsx('relative h-6 w-10 shrink-0 rounded-full transition-colors', on ? 'bg-indigo-500' : 'bg-white/15')}>
        <span className={clsx('absolute top-0.5 size-5 rounded-full bg-white transition-all', on ? 'left-[18px]' : 'left-0.5')} />
      </span>
    </button>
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
  const set = useShowcase((s) => s.set);
  const traffic = useShowcase((s) => s.traffic);
  const footfall = useShowcase((s) => s.footfall);
  const toMountains = useMountainView();
  const pref = useQuality((s) => s.pref);
  const level = useQuality((s) => s.level);
  const eco = useQuality((s) => s.eco);
  const forced = useQuality((s) => s.forced);
  const setPref = useQuality((s) => s.setPref);
  const setEco = useQuality((s) => s.setEco);
  return (
    <div className="relative">
      <IconButton label="Настройки вида" onClick={() => setOpen((o) => !o)} testId="settings-toggle" className={clsx('glass', open && 'ring-2 ring-indigo-400')}>
        <Settings2 className="size-5" />
      </IconButton>
      {open && (
        <div className="glass absolute right-0 top-12 z-40 max-h-[calc(100dvh-14.5rem)] w-72 space-y-3.5 overflow-y-auto overscroll-contain rounded-2xl p-4 shadow-2xl lg:max-h-[calc(100dvh-6rem)]" data-testid="settings-menu">
          <div>
            <div className="mb-1.5 text-xs font-semibold text-slate-400">Окна квартир</div>
            <Segmented label="Окраска окон" testId="set-color" value={colorMode} onChange={(v) => set({ colorMode: v })} options={[{ value: 'status', label: 'По статусу' }, { value: 'plain', label: 'Как есть' }]} />
          </div>
          <div>
            <div className="mb-1.5 text-xs font-semibold text-slate-400">Город вокруг</div>
            <Segmented label="Стиль города" testId="set-city" value={cityStyle} onChange={(v) => set({ cityStyle: v })} options={[{ value: 'matte', label: 'Макет' }, { value: 'kenney', label: 'Текстуры' }]} />
          </div>
          <div>
            <div className="mb-1.5 text-xs font-semibold text-slate-400">
              Графика{pref === 'auto' && <span className="font-medium text-slate-500"> · сейчас {LEVEL_LABEL[level].toLowerCase()}</span>}{forced && <span className="font-medium text-slate-500"> · задана адресом</span>}
            </div>
            <Segmented<Pref>
              label="Качество графики"
              testId="set-quality"
              value={pref}
              onChange={setPref}
              options={[{ value: 'auto', label: 'Авто' }, { value: 'low', label: 'Низ.' }, { value: 'mid', label: 'Сред.' }, { value: 'high', label: 'Выс.' }]}
            />
          </div>
          <Switch label="Проходимость у коммерции" note="Цветные полосы: где людей больше" on={footfall} onChange={() => set({ footfall: !footfall })} testId="set-footfall" />
          <Switch label="Движение" note="Машины и пешеходы; расходует батарею" on={traffic === 'on'} onChange={() => set({ traffic: traffic === 'on' ? 'off' : 'on' })} testId="set-traffic" />
          {toMountains && <button type="button" onClick={() => { toMountains(); setOpen(false); }} data-testid="set-mountains" className="flex min-h-11 w-full items-center gap-2 rounded-xl bg-ink-950/60 px-3 text-[13px] font-bold text-white ring-1 ring-white/10"><Mountain className="size-4" />Вид на горы</button>}
          <button
            type="button"
            role="switch"
            aria-checked={eco}
            onClick={() => setEco(!eco)}
            data-testid="set-eco"
            className="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl bg-ink-950/60 px-3 text-left ring-1 ring-white/10"
          >
            <span>
              <span className="block text-[13px] font-bold text-white">Экономия</span>
              <span className="block text-[11px] leading-tight text-slate-400">Текстуры 1k без нормалей, меньше теней и деревьев</span>
            </span>
            <span className={clsx('relative h-6 w-10 shrink-0 rounded-full transition-colors', eco ? 'bg-indigo-500' : 'bg-white/15')}>
              <span className={clsx('absolute top-0.5 size-5 rounded-full bg-white transition-all', eco ? 'left-[18px]' : 'left-0.5')} />
            </span>
          </button>
          {IS_DEMO && <a href="#/admin" data-testid="set-admin" className="flex min-h-11 w-full items-center rounded-xl bg-ink-950/60 px-3 text-[13px] font-bold text-white ring-1 ring-white/10">Админ-панель</a>}
        </div>
      )}
    </div>
  );
}

const LEVEL_LABEL = { low: 'Низкая', mid: 'Средняя', high: 'Высокая' } as const;
