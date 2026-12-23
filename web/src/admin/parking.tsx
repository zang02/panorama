/* План подземного паркинга: уровень по geometry и местам (SVG, метры), сводка по уровням. Система — как у корпуса, ось Z вниз. */
import { unitLabel } from '../lib/numbering';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api, type Building, type ParkingGeometry, type Unit } from '../api/client';
import { Button, Spinner } from '../ui';
import { ok, keys } from './api';

export const isUnderground = (b: Pick<Building, 'kind' | 'ptype'>) => b.kind === 'parking' && b.ptype === 'underground';
export const parkingGeo = (b: Building): ParkingGeometry | null => {
  const g = b.geometry as { type?: string } | null | undefined;
  return g && g.type === 'underground' ? (g as ParkingGeometry) : null;
};

const SPOT_FILL: Record<string, string> = { standard: '#64748b', wide: '#0ea5e9', accessible: '#f59e0b', storage: '#10b981' };
export const SPOT_LABEL: Record<string, string> = { standard: 'стандартное', wide: 'широкое', accessible: 'для МГН' };

export function useParkingUnits(b: Building | undefined) {
  return useQuery({
    queryKey: [...keys.units(b?.complexId ?? ''), 'parking', b?.id, JSON.stringify([b?.w, b?.d, b?.floors, b?.rampSide, b?.rampAt, b?.x, b?.z])],
    enabled: !!b,
    queryFn: async () => {
      const out: Unit[] = [];
      for (let offset = 0; offset < 4000; offset += 500) {
        const p = ok(await api.GET('/complexes/{complexId}/units', { params: { path: { complexId: b!.complexId }, query: { buildingId: b!.id, limit: 500, offset } } }));
        out.push(...p.items);
        if (offset + 500 >= p.total) break;
      }
      return out;
    },
  });
}

export type ParkingStats = { level: number; spots: number; storages: number; accessible: number; wide: number }[];
export function parkingStats(units: Unit[]): ParkingStats {
  const m = new Map<number, { level: number; spots: number; storages: number; accessible: number; wide: number }>();
  for (const u of units) {
    const s = m.get(u.floor) ?? { level: u.floor, spots: 0, storages: 0, accessible: 0, wide: 0 };
    if (u.category === 'storage') {
      s.storages++;
      m.set(u.floor, s);
      continue;
    }
    s.spots++;
    if (u.spotType === 'accessible') s.accessible++;
    if (u.spotType === 'wide') s.wide++;
    m.set(u.floor, s);
  }
  return [...m.values()].sort((a, b) => a.level - b.level);
}

export function ParkingSummary({ geo, units }: { geo: ParkingGeometry; units: Unit[] }) {
  const st = parkingStats(units);
  const levels = st.length ? st : geo.levels.map((l) => ({ level: -l.level, spots: l.spots, storages: l.storages ?? 0, accessible: 0, wide: 0 }));
  const total = levels.reduce((s, l) => s + l.spots, 0);
  const stor = levels.reduce((s, l) => s + l.storages, 0);
  const acc = st.reduce((s, l) => s + l.accessible, 0);
  const wide = st.reduce((s, l) => s + l.wide, 0);
  return (
    <p className="text-xs text-slate-300" data-testid="parking-summary">
      Мест: {levels.map((l) => `−${Math.abs(l.level)} — ${l.spots}`).join(', ')}, всего {total}
      {st.length ? <>, из них МГН {acc}, широких {wide}</> : null}. <span data-testid="parking-storages">Кладовых: {levels.map((l) => `−${Math.abs(l.level)} — ${l.storages}`).join(', ')}, всего {stor}</span> (задаются расчётом, только чтение). Лифты: {geo.lifts.map((l) => l.label).join(', ') || 'нет'}.
    </p>
  );
}

const r = (a: { x0: number; x1: number; z0: number; z1: number }) => ({ x: a.x0, y: a.z0, width: a.x1 - a.x0, height: a.z1 - a.z0 });

export function ParkingPlan({ geo, units, level: lv, compact }: { geo: ParkingGeometry; units: Unit[]; level?: number; compact?: boolean }) {
  const [own, setOwn] = useState(1);
  const level = lv ?? own;
  const W = geo.width, D = geo.depth, pad = 14;
  const x0 = -W / 2 - pad, z0 = -D / 2 - 4;
  const rp = geo.ramp;
  const spots = units.filter((u) => u.floor === level && u.plan);
  return (
    <div>
      {lv === undefined && geo.levels.length > 1 && (
        <div className="mb-1 flex gap-1" role="group" aria-label="Уровень">
          {geo.levels.map((l) => (
            <Button key={l.level} size="sm" aria-pressed={own === Math.abs(l.level)} variant={own === Math.abs(l.level) ? 'primary' : undefined} onClick={() => setOwn(Math.abs(l.level))}>Уровень −{Math.abs(l.level)}</Button>
          ))}
        </div>
      )}
      <svg data-testid="parking-plan" viewBox={`${x0} ${z0} ${W + pad * 2} ${D + 8}`} className={'w-full rounded-lg bg-[#0f172a] ' + (compact ? 'max-h-72' : '')} role="img" aria-label={`План уровня −${level}`}>
        <rect x={-W / 2} y={-D / 2} width={W} height={D} fill="#1e293b" stroke="#94a3b8" strokeWidth={0.5} />
        {geo.aisles.map((a, i) => <rect key={i} {...r(a)} fill="#334155" />)}
        {geo.tech.map((a, i) => <rect key={i} {...r(a)} fill="#475569" fillOpacity={0.6} />)}
        {spots.map((u) => (
          <polygon key={u.id} {...(u.category === 'storage' ? { 'data-storage': u.number } : { 'data-spot': u.number })} points={u.plan!.map((p) => p.join(',')).join(' ')} fill={SPOT_FILL[u.category === 'storage' ? 'storage' : (u.spotType ?? 'standard')]} fillOpacity={0.85} stroke="#0f172a" strokeWidth={0.12}><title>{unitLabel(u)}</title></polygon>
        ))}
        {geo.columns.map((c, i) => <rect key={i} x={c[0] - geo.columnSize / 2} y={c[1] - geo.columnSize / 2} width={geo.columnSize} height={geo.columnSize} fill="#e2e8f0" />)}
        {geo.stairs.map((a, i) => <rect key={i} {...r(a)} fill="#a3e635" fillOpacity={0.8} />)}
        {geo.innerRamps.map((a, i) => <rect key={i} {...r(a)} fill="#f472b6" fillOpacity={0.5} />)}
        {(geo.lanes ?? []).filter((l) => l.level === level || (l.kind === 'link' && l.to === level)).map((l, i) => (
          <polyline key={i} data-testid="admin-lane" points={l.points.map((p) => p.join(',')).join(' ')} fill="none" stroke={l.kind === 'link' ? '#38bdf8' : l.kind === 'entry' ? '#86efac' : '#eab308'} strokeWidth={l.kind === 'aisle' ? 0.2 : 0.5} strokeDasharray={l.kind === 'aisle' ? '1.2 0.9' : undefined} opacity={0.85} />
        ))}
        {geo.lifts.map((l) => (
          <g key={l.label}>
            <rect {...r(l)} fill="#6366f1" stroke="#fff" strokeWidth={0.25} />
            <text x={(l.x0 + l.x1) / 2} y={(l.z0 + l.z1) / 2 + 1} fontSize={3} fontWeight={800} fill="#fff" textAnchor="middle">{l.label}</text>
          </g>
        ))}
        <rect {...r(rp)} fill="#f43f5e" fillOpacity={0.35} stroke="#f43f5e" strokeWidth={0.3} strokeDasharray="1.2 0.8" />
        <text x={(rp.x0 + rp.x1) / 2} y={(rp.z0 + rp.z1) / 2 + 1} fontSize={3.2} fontWeight={800} fill="#fff" textAnchor="middle">Въезд</text>
      </svg>
      <p className="mt-1 flex flex-wrap gap-x-3 text-[11px] text-slate-400">
        {Object.entries(SPOT_LABEL).map(([k, v]) => (<span key={k}><i className="mr-1 inline-block size-2.5 rounded-sm align-middle" style={{ background: SPOT_FILL[k] }} />{v}</span>))}
        <span><i className="mr-1 inline-block size-2.5 rounded-sm align-middle" style={{ background: SPOT_FILL.storage }} />кладовая</span>
        <span><i className="mr-1 inline-block size-2.5 rounded-sm bg-indigo-500 align-middle" />лифт</span>
        <span><i className="mr-1 inline-block size-2.5 rounded-sm bg-lime-400 align-middle" />лестница</span>
      </p>
    </div>
  );
}

export function ParkingPreview({ b }: { b: Building }) {
  const geo = parkingGeo(b);
  const q = useParkingUnits(geo ? b : undefined);
  if (!geo) return null;
  if (q.isLoading) return <Spinner showLabel />;
  const units = q.data ?? [];
  return (
    <div className="space-y-2" data-testid="parking-preview">
      <ParkingSummary geo={geo} units={units} />
      <ParkingPlan geo={geo} units={units} compact />
    </div>
  );
}
