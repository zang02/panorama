/* Вид этажа: корпус → этаж → 2D-план с объектами по статусу; наведение показывает планировку, клик открывает карточку. */
import { useEffect, useMemo } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import clsx from 'clsx';
import type { Building, Unit } from '../../api/client';
import { GFH, SLOT, dims, shrinkAt } from '../../lib/layout';
import { SELECT_COLOR, STATUS } from '../../lib/status';
import { formatNumber, plural } from '../../lib/format';
import { useShowcase } from '../store';
import { IconButton } from './common';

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
  const select = useShowcase((s) => s.select);
  const color = selected ? SELECT_COLOR : STATUS[u.status].color;
  const fs = Math.min(w, h) * 0.17;
  return (
    <g
      data-testid="floor-unit"
      data-unit-id={u.id}
      data-status={u.status}
      data-match={matched ? '1' : '0'}
      className="cursor-pointer"
      onPointerEnter={(e) => setHover(u.id, { x: e.clientX, y: e.clientY })}
      onPointerMove={(e) => setHover(u.id, { x: e.clientX, y: e.clientY })}
      onPointerLeave={() => setHover(null)}
      onClick={() => select(u.id)}
    >
      <rect x={x} y={y} width={w} height={h} rx={0.25} fill={color} fillOpacity={selected ? 0.7 : hovered ? 0.62 : matched ? 0.42 : 0.12} stroke={hovered || selected ? '#fff' : color} strokeOpacity={matched || hovered || selected ? 0.95 : 0.3} strokeWidth={hovered || selected ? 0.22 : 0.12} />
      {label && (
        <>
          <text x={x + w / 2} y={y + h / 2 - fs * 0.2} textAnchor="middle" fontSize={fs} fontWeight={800} fill="#fff" fillOpacity={matched ? 1 : 0.45}>{u.number}</text>
          <text x={x + w / 2} y={y + h / 2 + fs * 1.15} textAnchor="middle" fontSize={fs * 0.78} fill="#e2e8f0" fillOpacity={matched ? 0.85 : 0.4}>
            {formatNumber(u.area, 1)} м²{u.category === 'apartment' ? ` · ${u.rooms === 0 ? 'ст.' : `${u.rooms}к`}` : ''}
          </text>
        </>
      )}
    </g>
  );
}

function ResidentialPlan({ building: b, floor, units }: PlanProps) {
  const { bd } = dims(b);
  const W = b.perFloor * SLOT;
  const shrink = shrinkAt(b, floor);
  const front = bd / 2 - shrink;
  const comm = floor === 1;
  const ud = (front + bd / 2) * (comm ? 0.78 : 0.64);
  const pad = 3;
  const label = true;
  return (
    <svg viewBox={`${-W / 2 - pad} ${-bd / 2 - pad} ${W + pad * 2} ${bd + pad * 2 + 2.4}`} className="h-full max-h-full min-w-[640px] w-full" role="group" aria-label={`План ${floor} этажа`} data-testid="floor-plan" style={{ minWidth: Math.max(640, b.perFloor * 120) }}>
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
  const cols = Math.min(b.perFloor, 12);
  const rows = Math.max(1, Math.ceil(b.perFloor / cols));
  const cw = 3.2;
  const ch = 6;
  const W = cols * cw;
  const H = rows * (ch + 1.6);
  const pad = 3;
  return (
    <svg viewBox={`${-pad} ${-pad} ${W + pad * 2} ${H + pad * 2}`} className="h-full max-h-full w-full min-w-[560px]" role="group" aria-label={`План уровня ${floor}`} data-testid="floor-plan">
      <rect x={-1} y={-1} width={W + 2} height={H + 2} rx={0.5} fill="#0e1530" stroke="#6372a0" strokeWidth={0.28} />
      {units.map((u) => {
        const i = u.idx % b.perFloor;
        const r = Math.floor(i / cols);
        const c = i % cols;
        return <UnitShape key={u.id} u={u} x={c * cw + 0.2} y={r * (ch + 1.6) + 0.4} w={cw - 0.4} h={ch} label />;
      })}
    </svg>
  );
}

export function FloorView({ className }: { className?: string }) {
  const buildings = useShowcase((s) => s.buildings);
  const allUnits = useShowcase((s) => s.units);
  const matchIds = useShowcase((s) => s.matchIds);
  const buildingId = useShowcase((s) => s.floorBuildingId);
  const floorN = useShowcase((s) => s.floorN);
  const set = useShowcase((s) => s.set);
  const selectedId = useShowcase((s) => s.selectedId);
  const selected = useShowcase((s) => (selectedId ? s.unitById.get(selectedId) : undefined));

  const building = buildings.find((b) => b.id === buildingId) ?? buildings.find((b) => b.kind !== 'parking') ?? buildings[0];
  const floor = building ? Math.min(Math.max(1, floorN), building.floors) : 1;

  // выбранный объект из списка или 3D — открываем его этаж
  useEffect(() => {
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
    <div className={clsx('flex flex-col gap-3', className)} data-testid="floor-view">
      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label="Корпус" className="flex gap-1 rounded-xl bg-ink-950/60 p-0.5 ring-1 ring-white/5">
          {buildings.map((b) => (
            <button
              key={b.id}
              role="tab"
              aria-selected={b.id === building.id}
              data-testid="floor-building"
              onClick={() => set({ floorBuildingId: b.id, floorN: 1 })}
              className={clsx('min-h-9 rounded-[10px] px-3 text-[13px] font-semibold', b.id === building.id ? 'bg-indigo-500 text-white' : 'text-slate-400 hover:text-white')}
            >
              {b.name}
            </button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-1 rounded-xl bg-ink-950/60 p-0.5 ring-1 ring-white/5">
          <IconButton label="Этаж выше" onClick={() => set({ floorBuildingId: building.id, floorN: Math.min(building.floors, floor + 1) })} testId="floor-up" className="!size-9"><ChevronUp className="size-5" /></IconButton>
          <div className="min-w-24 text-center text-sm font-bold text-white" data-testid="floor-label">{building.kind === 'parking' ? 'Уровень' : 'Этаж'} {floor}</div>
          <IconButton label="Этаж ниже" onClick={() => set({ floorBuildingId: building.id, floorN: Math.max(1, floor - 1) })} testId="floor-down" className="!size-9"><ChevronDown className="size-5" /></IconButton>
        </div>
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
        <div className="min-h-0 min-w-0 flex-1 overflow-auto rounded-2xl bg-ink-950/50 p-3 ring-1 ring-white/5">
          {building.kind === 'parking' ? <ParkingPlan building={building} floor={floor} units={here} /> : <ResidentialPlan building={building} floor={floor} units={here} />}
        </div>
      </div>
    </div>
  );
}
