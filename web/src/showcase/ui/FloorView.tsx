/* Вид этажа: корпус → этаж → 2D-план с объектами по статусу; наведение показывает планировку, клик открывает карточку. */
import { stageLine } from '../../lib/finance';
import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import clsx from 'clsx';
import type { Building, Unit } from '../../api/client';
import { GFH, SLOT, dims, geoOf, sFloor, shrinkAt, type BuildingGeometry } from '../../lib/layout';
import { loggiaIndex, windowLayout, sectionsApi } from '../../lib/sections';
import { SELECT_COLOR, STATUS } from '../../lib/status';
import { formatNumber, plural } from '../../lib/format';
import { useShowcase } from '../store';
import { isTouchEvent } from '../../lib/input';
import { IconButton } from './common';
import { Compass, northVec } from './Compass';
import { geoOfComplex } from '../../lib/sun';
import { unitShort } from '../../lib/numbering';

interface PlanProps {
  building: Building;
  floor: number;
  units: Unit[];
}

function UnitShape({ u, x, y, w, h, label }: { u: Unit; x: number; y: number; w: number; h: number; label: boolean }) {
  const matched = useShowcase((s) => s.matchIds.has(u.id));
  const hovered = useShowcase((s) => s.hoverId === u.id);
  const selected = useShowcase((s) => s.selectedId === u.id);
  const setHover = useShowcase((s) => s.setHover);
  const tapUnit = useShowcase((s) => s.tapUnit);
  const color = selected ? SELECT_COLOR : STATUS[u.status].color;
  const fs = Math.min(w, h) * 0.17;
  return (
    <g
      data-testid="floor-unit"
      data-unit-id={u.id}
      data-status={u.status}
      data-match={matched ? '1' : '0'}
      className="cursor-pointer"
      onPointerEnter={(e) => !isTouchEvent(e) && setHover(u.id, { x: e.clientX, y: e.clientY })}
      onPointerMove={(e) => !isTouchEvent(e) && setHover(u.id, { x: e.clientX, y: e.clientY })}
      onPointerLeave={(e) => !isTouchEvent(e) && setHover(null)}
      onClick={() => tapUnit(u.id)}
    >
      <rect x={x} y={y} width={w} height={h} rx={0.25} fill={color} fillOpacity={selected ? 0.7 : hovered ? 0.62 : matched ? 0.42 : 0.12} stroke={hovered || selected ? '#fff' : color} strokeOpacity={matched || hovered || selected ? 0.95 : 0.3} strokeWidth={hovered || selected ? 0.22 : 0.12} />
      {label && (
        <>
          <text x={x + w / 2} y={y + h / 2 - fs * 0.2} textAnchor="middle" fontSize={fs} fontWeight={800} fill="#fff" fillOpacity={matched ? 1 : 0.45}>{unitShort(u)}</text>
          <text x={x + w / 2} y={y + h / 2 + fs * 1.15} textAnchor="middle" fontSize={fs * 0.78} fill="#e2e8f0" fillOpacity={matched ? 0.85 : 0.4}>
            {formatNumber(u.area, 1)} м²{u.category === 'apartment' ? ` · ${u.rooms === 0 ? 'ст.' : `${u.rooms}к`}` : ''}
          </text>
        </>
      )}
    </g>
  );
}


const WIN = '#38bdf8';
const poly = (p: number[][]) => p.map((q) => `${q[0]},${q[1]}`).join(' ');

function UnitPoly({ u }: { u: Unit }) {
  const matched = useShowcase((s) => s.matchIds.has(u.id));
  const hovered = useShowcase((s) => s.hoverId === u.id);
  const selected = useShowcase((s) => s.selectedId === u.id);
  const setHover = useShowcase((s) => s.setHover);
  const tapUnit = useShowcase((s) => s.tapUnit);
  const p = u.plan ?? [];
  if (p.length < 3) return null;
  const xs = p.map((q) => q[0]);
  const zs = p.map((q) => q[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  const w = x1 - x0;
  const h = z1 - z0;
  const color = selected ? SELECT_COLOR : STATUS[u.status].color;
  const fs = Math.max(0.55, Math.min(1.05, w * 0.15));
  const kind = u.category === 'apartment' ? (u.rooms === 0 ? 'ст.' : `${u.rooms}к`) : 'комм.';
  return (
    <g
      data-testid="floor-unit"
      data-unit-id={u.id}
      data-status={u.status}
      data-match={matched ? '1' : '0'}
      data-side={u.side ?? ''}
      className="cursor-pointer"
      onPointerEnter={(e) => !isTouchEvent(e) && setHover(u.id, { x: e.clientX, y: e.clientY })}
      onPointerMove={(e) => !isTouchEvent(e) && setHover(u.id, { x: e.clientX, y: e.clientY })}
      onPointerLeave={(e) => !isTouchEvent(e) && setHover(null)}
      onClick={() => tapUnit(u.id)}
    >
      <polygon points={poly(p)} fill={color} fillOpacity={selected ? 0.72 : hovered ? 0.62 : matched ? 0.42 : 0.12} stroke={hovered || selected ? '#fff' : color} strokeOpacity={matched || hovered || selected ? 0.95 : 0.35} strokeWidth={hovered || selected ? 0.3 : 0.16} strokeLinejoin="round" />
      <text x={x0 + w / 2} y={z0 + h / 2 - fs * 0.15} textAnchor="middle" fontSize={fs} fontWeight={800} fill="#fff" fillOpacity={matched ? 1 : 0.5} style={{ pointerEvents: 'none' }}>{unitShort(u)}</text>
      <text x={x0 + w / 2} y={z0 + h / 2 + fs * 1.1} textAnchor="middle" fontSize={fs * 0.78} fill="#e2e8f0" fillOpacity={matched ? 0.9 : 0.45} style={{ pointerEvents: 'none' }}>{formatNumber(u.area, 1)} м² · {kind}</text>
    </g>
  );
}

/** Окна квартиры на фасадах и лоджия: тонкие отметки поверх контура плана. */
function UnitOpenings({ g, u }: { g: BuildingGeometry; u: Unit }) {
  const out: React.ReactNode[] = [];
  const D = g.depth / 2;
  const L = g.length / 2;
  for (const sp of u.facade ?? []) {
    const lay = windowLayout(sp.to - sp.from);
    const logI = sp.side === 'front' || sp.side === 'back' ? loggiaIndex(u, sp.to - sp.from) : null;
    lay.centers.forEach((c, k) => {
      const t = sp.from + c;
      const a = t - lay.w / 2;
      const b = t + lay.w / 2;
      if (sp.side === 'front') out.push(<line key={`${sp.side}${k}`} x1={a} x2={b} y1={D} y2={D} stroke={WIN} strokeWidth={0.4} />);
      else if (sp.side === 'back') out.push(<line key={`${sp.side}${k}`} x1={a} x2={b} y1={-D} y2={-D} stroke={WIN} strokeWidth={0.4} />);
      else out.push(<line key={`${sp.side}${k}`} x1={sp.side === 'start' ? -L : L} x2={sp.side === 'start' ? -L : L} y1={a} y2={b} stroke={WIN} strokeWidth={0.4} />);
      if (logI === k) {
        const sgn = sp.side === 'front' ? 1 : -1;
        out.push(<rect key={`lg${k}`} x={t - lay.w / 2 - 0.45} y={sgn > 0 ? D : -D - 1.3} width={lay.w + 0.9} height={1.3} fill="none" stroke="#a5b4fc" strokeWidth={0.1} strokeDasharray="0.35 0.25" />);
      }
    });
  }
  return <g pointerEvents="none">{out}</g>;
}

function SectionPlan({ geo: g, floor, units, sec }: PlanProps & { geo: BuildingGeometry; sec: number | null }) {
  const D = g.depth / 2;
  const L = g.length / 2;
  const cor = g.corridor ?? 1.8;
  const pad = 4;
  const cores = g.cores ?? [];
  const here = g.sections.filter((s) => s.floors >= floor);
  const one = sec ? g.sections.find((s) => s.index === sec) : null;
  const shown = one ? units.filter((u) => u.section === one.index) : units;
  const backShops = units.some((u) => u.floor === 1 && u.facade?.some((f) => f.side === 'back'));
  const fh = sFloor(g, floor, (one ?? here[0] ?? g.sections[0]).index).h;
  const vx0 = one ? one.x0 - pad : -L - pad;
  const vx1 = one ? one.x1 + pad : L + pad;
  return (
    <svg
      viewBox={`${vx0} ${-D - pad - 1.5} ${vx1 - vx0} ${D * 2 + pad * 2 + 3.5}`}
      className="mx-auto block"
      style={sec ? { width: '100%', minWidth: 640, maxWidth: 1100 } : { width: Math.max(720, (g.length + 8) * 14), maxWidth: 'none' }}
      role="group"
      aria-label={`План ${floor} этажа`}
      data-testid="floor-plan"
    >
      {g.sections.filter((s) => !one || s.index === one.index).map((s) => {
        const on = s.floors >= floor;
        const len = s.x1 - s.x0;
        const c = cores.find((k) => k.section === s.index);
        return (
          <g key={s.index} data-testid="floor-section" data-section={s.index} data-present={on ? '1' : '0'}>
            <rect x={s.x0} y={-D} width={len} height={D * 2} fill={on ? '#0e1530' : 'none'} stroke={on ? '#8b9ad0' : '#475569'} strokeWidth={on ? 0.4 : 0.15} strokeDasharray={on ? undefined : '0.8 0.6'} />
            {!on && <text x={(s.x0 + s.x1) / 2} y={0.4} textAnchor="middle" fontSize={1.1} fill="#64748b">кровля секции {s.index} · {s.floors} эт.</text>}
            {on && cor > 0 && <rect x={s.x0 + 0.2} y={-cor / 2} width={len - 0.4} height={cor} fill="#18213f" opacity={0.85} />}
            {on && c && (
              <g stroke="#7f8fc4" strokeWidth={0.1} fill="#1d2850">
                <rect x={c.x0 ?? 0} y={-D + 0.2} width={(c.x1 ?? 0) - (c.x0 ?? 0)} height={D - cor / 2 - 0.2} />
                {[0, 1].map((i) => {
                  const sx = (c.x0 ?? 0) + 0.3 + i * 1.6;
                  return (
                    <g key={i} fill="none">
                      <rect x={sx} y={-D + 0.6} width={1.4} height={4.6} />
                      {Array.from({ length: 8 }, (_, k) => <line key={k} x1={sx} x2={sx + 1.4} y1={-D + 0.6 + (k + 1) * 0.5} y2={-D + 0.6 + (k + 1) * 0.5} strokeWidth={0.06} />)}
                    </g>
                  );
                })}
                <rect x={(c.x0 ?? 0) + 3.6} y={-D + 0.6} width={1.0} height={1.3} fill="#2c3a6e" />
                <rect x={(c.x0 ?? 0) + 4.7} y={-D + 0.6} width={1.0} height={1.3} fill="#2c3a6e" />
                <text x={(c.x0 ?? 0) + 3} y={-D + 6.3} textAnchor="middle" fontSize={0.62} fill="#94a3b8" stroke="none">лестница · лифты</text>
              </g>
            )}
            {/* угловая секция (v1.15): холл у торцевой квартиры, на первом этаже — вестибюль и службы */}
            {on && sectionsApi().gaps(g, s, units, floor).map((q) => (
              <g key={q.x0} data-testid="floor-gap" data-kind={q.kind}>
                <rect x={q.x0} y={-D + 0.2} width={q.x1 - q.x0} height={D - cor / 2 - 0.2} fill="#18213f" stroke="#475569" strokeWidth={0.08} />
                {q.x1 - q.x0 > 2.4 && <text x={(q.x0 + q.x1) / 2} y={-D / 2} textAnchor="middle" fontSize={0.7} fill="#94a3b8">{sectionsApi().GAP[q.kind]}</text>}
              </g>
            ))}
            {on && floor === 1 && g.groundCommercial && !backShops && (
              <g>
                <rect x={s.x0 + 0.2} y={-D + 0.2} width={(c?.x0 ?? s.x0) - s.x0 - 0.2} height={D - cor / 2 - 0.2} fill="#16203f" stroke="#475569" strokeWidth={0.08} />
                <rect x={c?.x1 ?? s.x1} y={-D + 0.2} width={s.x1 - (c?.x1 ?? s.x1) - 0.2} height={D - cor / 2 - 0.2} fill="#16203f" stroke="#475569" strokeWidth={0.08} />
              </g>
            )}
          </g>
        );
      })}
      {floor === 1 && (g.entrances ?? []).map((e, i) => (!one || (e.from >= one.x0 && e.to <= one.x1)) && (
        <g key={i}>
          <rect x={(e.from + e.to) / 2 - 1.2} y={-D - 1.6} width={2.4} height={1.6} fill="none" stroke="#f59e0b" strokeWidth={0.14} />
          <text x={(e.from + e.to) / 2} y={-D - 2.2} textAnchor="middle" fontSize={0.85} fill="#f59e0b">подъезд {i + 1}</text>
        </g>
      ))}
      {shown.filter((u) => u.terrace && u.terrace.kind !== 'roof').map((u) => (
        <polygon key={`t${u.id}`} data-testid="floor-terrace" data-kind={u.terrace!.kind} points={u.terrace!.plan.map((p) => p.join(',')).join(' ')} fill={u.terrace!.hedge ? '#24452a' : '#5a4632'} stroke={u.terrace!.hedge ? '#5b9a4a' : '#b98f66'} strokeWidth={u.terrace!.hedge ? 0.4 : 0.14} />
      ))}
      {shown.map((u) => <UnitPoly key={u.id} u={u} />)}
      {shown.map((u) => <UnitOpenings key={`o${u.id}`} g={g} u={u} />)}
      <text x={(vx0 + vx1) / 2} y={-D - pad + 0.5} textAnchor="middle" fontSize={0.75} fill="#64748b">двор · входы в подъезды</text>
      <text x={(vx0 + vx1) / 2} y={D + 3.4} textAnchor="middle" fontSize={0.75} fill="#64748b">город · {here.length} из {g.sections.length} секций на этом этаже · этаж {floor}{` · высота ${Math.round(fh * 100) / 100} м`}</text>
    </svg>
  );
}

function ResidentialPlan({ building: b, floor, units }: PlanProps) {
  const { bd } = dims(b);
  const W = (b.perFloor ?? 1) * SLOT;
  const shrink = shrinkAt(b, floor);
  const front = bd / 2 - shrink;
  const comm = floor === 1;
  const ud = (front + bd / 2) * (comm ? 0.78 : 0.64);
  const pad = 3;
  const label = true;
  return (
    <svg viewBox={`${-W / 2 - pad} ${-bd / 2 - pad} ${W + pad * 2} ${bd + pad * 2 + 2.4}`} className="h-full max-h-full min-w-[640px] w-full" role="group" aria-label={`План ${floor} этажа`} data-testid="floor-plan" style={{ minWidth: Math.max(640, (b.perFloor ?? 1) * 120) }}>
      <rect x={-W / 2 - 0.4} y={-bd / 2} width={W + 0.8} height={front + bd / 2} rx={0.4} fill="#0e1530" stroke="#6372a0" strokeWidth={0.28} />
      {/* коридор и ядро */}
      <rect x={-W / 2} y={-bd / 2 + 0.3} width={W} height={front - ud - (-bd / 2) - 0.3} fill="#18213f" opacity={0.7} />
      <text x={-W / 2 + 1} y={-bd / 2 + 1.5} fontSize={0.9} fill="#64748b">коридор</text>
      <g fill="#24305a" stroke="#6372a0" strokeWidth={0.1}>
        <rect x={-1.6} y={-bd / 2 + 0.6} width={1.5} height={1.7} />
        <rect x={0.1} y={-bd / 2 + 0.6} width={1.5} height={1.7} />
        <rect x={-1.6} y={-bd / 2 + 2.4} width={3.2} height={1.2} opacity={0.6} />
      </g>
      {units.map((u) => {
        const x = -W / 2 + u.idx * SLOT + 0.2;
        return (
          <g key={u.id}>
            {!comm && u.category === 'apartment' && <rect x={x + 0.8} y={front} width={SLOT - 2.2} height={0.9} fill="none" stroke="#6372a0" strokeWidth={0.1} strokeDasharray="0.4 0.3" />}
            <UnitShape u={u} x={x} y={front - ud} w={SLOT - 0.4} h={ud} label={label} />
            {!comm && <line x1={x} x2={x + SLOT - 0.4} y1={front - ud * 0.42} y2={front - ud * 0.42} stroke="#fff" strokeOpacity={0.12} strokeWidth={0.1} />}
          </g>
        );
      })}
      <g>
        <line x1={-W / 2} x2={W / 2} y1={front + 1.8} y2={front + 1.8} stroke="#64748b" strokeWidth={0.1} strokeDasharray="0.6 0.4" />
        <text x={0} y={front + 2.9} textAnchor="middle" fontSize={1} fill="#64748b">главный фасад{comm ? ` · высота этажа ${GFH} м` : ''}</text>
      </g>
    </svg>
  );
}

function ParkingPlan({ building: b, floor, units }: PlanProps) {
  const per = b.perFloor ?? 1;
  const cols = Math.min(per, 12);
  const rows = Math.max(1, Math.ceil(per / cols));
  const cw = 3.2;
  const ch = 6;
  const W = cols * cw;
  const H = rows * (ch + 1.6);
  const pad = 3;
  return (
    <svg viewBox={`${-pad} ${-pad} ${W + pad * 2} ${H + pad * 2}`} className="h-full max-h-full w-full min-w-[560px]" role="group" aria-label={`План уровня ${floor}`} data-testid="floor-plan">
      <rect x={-1} y={-1} width={W + 2} height={H + 2} rx={0.5} fill="#0e1530" stroke="#6372a0" strokeWidth={0.28} />
      {units.map((u) => {
        const i = u.idx % per;
        const r = Math.floor(i / cols);
        const c = i % cols;
        return <UnitShape key={u.id} u={u} x={c * cw + 0.2} y={r * (ch + 1.6) + 0.4} w={cw - 0.4} h={ch} label />;
      })}
    </svg>
  );
}

export function FloorView({ className, style }: { className?: string; style?: React.CSSProperties }) {
  const buildings = useShowcase((s) => s.buildings);
  const allUnits = useShowcase((s) => s.units);
  const matchIds = useShowcase((s) => s.matchIds);
  const buildingId = useShowcase((s) => s.floorBuildingId);
  const floorN = useShowcase((s) => s.floorN);
  const set = useShowcase((s) => s.set);
  const selectedId = useShowcase((s) => s.selectedId);
  const selected = useShowcase((s) => (selectedId ? s.unitById.get(selectedId) : undefined));
  const northDeg = useShowcase((s) => geoOfComplex(s.complex).northDeg);

  const [secSel, setSecSel] = useState<number | null>(1);
  const building = buildings.find((b) => b.id === buildingId) ?? buildings.find((b) => b.kind !== 'parking') ?? buildings[0];
  const floor = building ? Math.min(Math.max(1, floorN), building.floors) : 1;

  // выбранный объект из списка или 3D — открываем его этаж
  useEffect(() => {
    if (selected?.section) setSecSel(selected.section);
    if (selected && selected.buildingId !== building?.id) set({ floorBuildingId: selected.buildingId, floorN: selected.floor });
    else if (selected && selected.floor !== floorN) set({ floorN: selected.floor });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  const byFloor = useMemo(() => {
    const m = new Map<number, Unit[]>();
    if (!building) return m;
    for (const u of allUnits) {
      if (u.buildingId !== building.id) continue;
      const l = m.get(u.floor);
      if (l) l.push(u);
      else m.set(u.floor, [u]);
    }
    return m;
  }, [allUnits, building]);

  if (!building) return null;
  const floors = Array.from({ length: building.floors }, (_, i) => building.floors - i);
  const here = byFloor.get(floor) ?? [];
  const free = here.filter((u) => u.status === 'free').length;
  const matched = here.filter((u) => matchIds.has(u.id)).length;
  const unitWord = building.kind === 'parking' ? ['место', 'места', 'мест'] : ['объект', 'объекта', 'объектов'];

  return (
    <div className={clsx('flex flex-col gap-3', className)} style={style} data-testid="floor-view">
      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label="Корпус" className="flex gap-1 rounded-xl bg-ink-950/60 p-0.5 ring-1 ring-white/5">
          {buildings.map((b) => (
            <button
              key={b.id}
              role="tab"
              aria-selected={b.id === building.id}
              data-testid="floor-building"
              onClick={() => { set({ floorBuildingId: b.id, floorN: 1 }); setSecSel(1); }}
              className={clsx('min-h-9 rounded-[10px] px-3 text-[13px] font-semibold', b.id === building.id ? 'bg-indigo-500 text-white' : 'text-slate-400 hover:text-white')}
            >
              {b.name}
            </button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-1 rounded-xl bg-ink-950/60 p-0.5 ring-1 ring-white/5" data-testid="floor-stepper">
          <IconButton label="Этаж выше" onClick={() => set({ floorBuildingId: building.id, floorN: Math.min(building.floors, floor + 1) })} testId="floor-up" className="!size-9"><ChevronUp className="size-5" /></IconButton>
          <div className="min-w-24 text-center text-sm font-bold text-white" data-testid="floor-label">{building.kind === 'parking' ? 'Уровень' : 'Этаж'} {floor}</div>
          <IconButton label="Этаж ниже" onClick={() => set({ floorBuildingId: building.id, floorN: Math.max(1, floor - 1) })} testId="floor-down" className="!size-9"><ChevronDown className="size-5" /></IconButton>
        </div>
      </div>
      {geoOf(building) && (
        <div role="tablist" aria-label="Секция" className="flex flex-wrap gap-1" data-testid="floor-sections">
          {[null, ...geoOf(building)!.sections.map((x) => x.index)].map((i) => (
            <button
              key={i ?? 'all'}
              role="tab"
              aria-selected={secSel === i}
              data-testid="floor-section-pick"
              data-section={i ?? 'all'}
              onClick={() => setSecSel(i)}
              className={clsx('min-h-8 rounded-lg px-3 text-[13px] font-semibold ring-1', secSel === i ? 'bg-indigo-500 text-white ring-indigo-300' : 'bg-ink-950/60 text-slate-300 ring-white/10 hover:text-white')}
            >
              {i === null ? 'Весь этаж' : `Секция ${i}`}
            </button>
          ))}
        </div>
      )}
      <div className="text-[13px] font-semibold text-sky-200" data-testid="floor-stage" data-stage={building.salesStage ?? 'ddu'}>
        {building.phase ? `Очередь ${building.phase} · ` : ''}{stageLine(building)}
      </div>
      <div className="text-sm text-slate-400" data-testid="floor-summary">
        {here.length} {plural(here.length, unitWord as [string, string, string])}, свободно {free}, подходит под фильтры {matched}
      </div>
      <div className="flex min-h-0 flex-1 gap-3 max-md:flex-col">
        <ol className="flex shrink-0 gap-1 overflow-auto pr-1 md:w-14 md:flex-col max-md:pb-1" aria-label="Этажи" data-testid="floor-list">
          {floors.map((f) => {
            const l = byFloor.get(f) ?? [];
            const fr = l.filter((u) => u.status === 'free').length;
            return (
              <li key={f} className="shrink-0">
                <button
                  data-testid="floor-pick"
                  data-floor={f}
                  aria-current={f === floor}
                  onClick={() => set({ floorBuildingId: building.id, floorN: f })}
                  className={clsx('relative min-h-9 w-full min-w-11 rounded-lg px-2 text-sm font-bold tabular-nums ring-1 transition-colors', f === floor ? 'bg-indigo-500 text-white ring-indigo-300' : 'bg-ink-950/60 text-slate-300 ring-white/10 hover:text-white')}
                >
                  {f}
                  {fr > 0 && <span className="absolute right-1 top-1 size-1.5 rounded-full" style={{ background: STATUS.free.color }} />}
                </button>
              </li>
            );
          })}
        </ol>
        <div className="relative min-h-0 min-w-0 flex-1">
        <div className="absolute right-3 top-3 z-10"><Compass size={64} interactive={false} fixedDeg={planNorthDeg(building.rot, northDeg)} /></div>
        <div className="h-full min-h-0 min-w-0 overflow-auto rounded-2xl bg-ink-950/50 p-3 ring-1 ring-white/5">
          {building.kind === 'parking' ? <ParkingPlan building={building} floor={floor} units={here} /> : geoOf(building) ? <SectionPlan building={building} geo={geoOf(building)!} floor={floor} units={here} sec={secSel} /> : <ResidentialPlan building={building} floor={floor} units={here} />}
        </div>
        </div>
      </div>
    </div>
  );
}

/** Угол стрелки «С» на плане этажа: план в осях корпуса (x вправо, z вниз), корпус повёрнут на rot, север сцены — northDeg. */
function planNorthDeg(rot: number | null | undefined, northDeg: number): number {
  const [nx, nz] = northVec(northDeg);
  const r = ((rot ?? 0) * Math.PI) / 180;
  const lx = nx * Math.cos(r) - nz * Math.sin(r);
  const lz = nx * Math.sin(r) + nz * Math.cos(r);
  return (Math.atan2(lx, -lz) * 180) / Math.PI;
}
