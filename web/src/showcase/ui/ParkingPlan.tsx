/* Окно «План паркинга»: паркинговый лист уровня в SVG (стены, проезды, колонны, рампы, лифты, места), список мест, фильтры. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowDownUp, ArrowUp, X } from 'lucide-react';
import clsx from 'clsx';
import type { ParkingGeometry, Unit } from '../../api/client';
import { formatArea, formatPerSqm, formatPriceShort, plural } from '../../lib/format';
import {
  LANE_OFFSET, NO_SPOT_FILTER, SPOT_TYPES, isParkingUnit, laneMarks, levelLabel, matchSpot, nearLiftText, rampDownLabel, rampLanes, rampUpLabel,
  spotKindText, spotRect, spotTypeOf, storageDoor,
  type ParkingSite, type SpotFilter, type SpotType,
} from '../../lib/parking';
import { STATUS, STATUS_ORDER } from '../../lib/status';
import { useParkingSite } from '../parkingSite';
import { useShowcase } from '../store';
import { Segmented, StatusBadge } from './common';
import { LeadForm } from './UnitCard';
import { unitLabel, unitShort } from '../../lib/numbering';

interface View {
  k: number;
  tx: number;
  ty: number;
}

const lerpFit = (geo: ParkingGeometry) => {
  const r = geo.ramp;
  const x0 = Math.min(-geo.width / 2, r.x0) - 3;
  const x1 = Math.max(geo.width / 2, r.x1) + 3;
  return { x0, x1, z0: -geo.depth / 2 - 3, z1: geo.depth / 2 + 3 };
};

/** Стрелка в точке; направление — вектор (dx, dz) в системе плана (x вправо, z вниз). */
function ArrowV({ x, z, dx, dz, color = '#cbd5e1', scale = 1, opacity = 0.8 }: { x: number; z: number; dx: number; dz: number; color?: string; scale?: number; opacity?: number }) {
  const deg = (Math.atan2(-dx, dz) * 180) / Math.PI;
  return <path d="M0,1.2 L0.85,0.12 L0.3,0.12 L0.3,-1.2 L-0.3,-1.2 L-0.3,0.12 L-0.85,0.12 Z" transform={`translate(${x} ${z}) rotate(${deg}) scale(${scale})`} fill={color} opacity={opacity} />;
}

const LANE_COLOR = { aisle: '#cbd5e1', entry: '#86efac', link: '#38bdf8' } as const;

/** Разметка проездов: осевой пунктир, подсветка подхода к рампе, стрелки обеих полос. */
function Lanes({ geo, level }: { geo: ParkingGeometry; level: number }) {
  const m = useMemo(() => laneMarks(geo, level), [geo, level]);
  return (
    <g data-testid="plan-lanes" data-arrows={m.arrows.length}>
      {m.bands.map((b, i) => <rect key={i} x={b.cx - b.w / 2} y={b.cz - b.d / 2} width={b.w} height={b.d} fill="#38bdf8" opacity="0.16" />)}
      {m.dashes.map((d, i) => <rect key={i} x={d.x - (d.alongZ ? 0.06 : 0.7)} y={d.z - (d.alongZ ? 0.7 : 0.06)} width={d.alongZ ? 0.12 : 1.4} height={d.alongZ ? 1.4 : 0.12} fill="#eab308" opacity="0.75" />)}
      {m.arrows.map((a, i) => <ArrowV key={i} x={a.x} z={a.z} dx={a.dx} dz={a.dz} color={LANE_COLOR[a.kind]} />)}
    </g>
  );
}

/** Внутренняя рампа: плита с поперечными рёбрами, осевая разметка, стрелки спуска и подъёма, подпись. */
function InnerRampPlan({ geo, q, level }: { geo: ParkingGeometry; q: ParkingGeometry['innerRamps'][number]; level: number }) {
  const rl = rampLanes(geo, q);
  const down = q.from === level;
  const label = down ? rampDownLabel(q.to) : rampUpLabel(q.from);
  const n = Math.max(2, Math.round(rl.length / 6));
  const mid = (q.z0 + q.z1) / 2;
  return (
    <g data-testid="plan-ramp" data-level={level} data-kind={down ? 'down' : 'up'}>
      <rect x={q.x0} y={q.z0} width={q.x1 - q.x0} height={q.z1 - q.z0} fill="#273449" stroke="#94a3b8" strokeWidth="0.15" />
      {Array.from({ length: Math.floor(rl.length / 1.2) }, (_, i) => <line key={i} x1={q.x0} x2={q.x1} y1={q.z0 + (i + 0.5) * 1.2} y2={q.z0 + (i + 0.5) * 1.2} stroke="#475569" strokeWidth="0.07" />)}
      <rect x={q.x0 - 0.05} y={q.z0 - 0.05} width="0.35" height={q.z1 - q.z0 + 0.1} fill="#f5c542" opacity="0.9" />
      <rect x={q.x1 - 0.3} y={q.z0 - 0.05} width="0.35" height={q.z1 - q.z0 + 0.1} fill="#f5c542" opacity="0.9" />
      <line x1={rl.cx} x2={rl.cx} y1={q.z0} y2={q.z1} stroke="#eab308" strokeWidth="0.14" strokeDasharray="1.2 0.9" />
      {Array.from({ length: n }, (_, i) => {
        const z = q.z0 + ((i + 0.5) * rl.length) / n;
        return (
          <g key={i}>
            <ArrowV x={rl.downX} z={z} dx={0} dz={rl.dir} color="#38bdf8" scale={1.1} opacity={0.95} />
            <ArrowV x={rl.upX} z={z} dx={0} dz={-rl.dir} color="#e2e8f0" scale={1.1} opacity={0.9} />
          </g>
        );
      })}
      <g transform={`translate(${rl.cx} ${mid}) rotate(-90)`}>
        <rect x="-8.6" y="-1.05" width="17.2" height="2.1" rx="1" fill="#0f172a" opacity="0.92" stroke="#38bdf8" strokeWidth="0.12" />
        <text y="0.55" fontSize="1.35" fontWeight="800" fill="#f8fafc" textAnchor="middle" data-testid="plan-ramp-label">{label}</text>
      </g>
    </g>
  );
}

/** Кладовая в плане: ячейка со стенками, проём и дверь на проезд, номер и площадь. */
function StoragePlan({ u, ok, active, isSel, onPick, drag }: { u: Unit; ok: boolean; active: boolean; isSel: boolean; onPick: (u: Unit) => void; drag: React.RefObject<{ moved: boolean } | null> }) {
  const q = spotRect(u);
  const door = storageDoor(u);
  if (!q || !door) return null;
  const color = STATUS[u.status].color;
  const t = 0.15;
  const fz = door.z;
  const hx0 = door.cx - door.w / 2;
  const hx1 = door.cx + door.w / 2;
  const sign = door.sign;
  const leafZ = fz + sign * door.w;
  return (
    <g opacity={(ok ? 1 : 0.3) * (active ? 1 : 0.45)} onClick={(e) => { if (!drag.current?.moved) { e.stopPropagation(); onPick(u); } }} style={{ cursor: 'pointer' }} data-testid="plan-storage" data-spot={u.number} data-label={unitLabel(u)} data-status={u.status}>
      <title>{unitLabel(u)}</title>
      <rect x={q.x0} y={q.z0} width={q.w} height={q.d} fill={color} fillOpacity={u.status === 'sold' ? 0.4 : 0.5} />
      <path d={`M${q.x0} ${fz} L${q.x0} ${sign === 1 ? q.z0 : q.z1} L${q.x1} ${sign === 1 ? q.z0 : q.z1} L${q.x1} ${fz} M${q.x0} ${fz} L${hx0} ${fz} M${hx1} ${fz} L${q.x1} ${fz}`} fill="none" stroke={isSel ? '#fff' : '#e2e8f0'} strokeWidth={isSel ? 0.3 : t * 1.4} strokeLinejoin="miter" />
      <line x1={hx0} y1={fz} x2={hx0} y2={leafZ} stroke="#f8fafc" strokeWidth="0.1" />
      <path d={`M${hx1} ${fz} A${door.w} ${door.w} 0 0 ${sign === 1 ? 0 : 1} ${hx0} ${leafZ}`} fill="none" stroke="#f8fafc" strokeWidth="0.06" strokeDasharray="0.25 0.2" opacity="0.8" />
      <text x={q.cx} y={q.cz - 0.2} fontSize="0.95" fontWeight="800" fill="#fff" textAnchor="middle" style={{ pointerEvents: 'none' }}>{unitShort(u)}</text>
      <text x={q.cx} y={q.cz + 0.85} fontSize="0.7" fontWeight="600" fill="#e2e8f0" textAnchor="middle" style={{ pointerEvents: 'none' }}>{formatArea(u.area)}</text>
    </g>
  );
}

function PlanSvg({ site, level, units, filter, selectedId, onPick, kind }: { site: ParkingSite; level: number; units: Unit[]; filter: SpotFilter; selectedId: string | null; onPick: (u: Unit) => void; kind: 'spots' | 'storages' }) {
  const { geo } = site;
  const fit = useMemo(() => lerpFit(geo), [geo]);
  const W = fit.x1 - fit.x0;
  const H = fit.z1 - fit.z0;
  const ref = useRef<SVGSVGElement>(null);
  const [view, setView] = useState<View>({ k: 1, tx: 0, ty: 0 });
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef<{ x: number; y: number; moved: boolean; pinch: number } | null>(null);
  const sel = units.find((u) => u.id === selectedId);

  // при открытии с выбранным местом — приблизиться к нему
  const first = useRef(true);
  useEffect(() => {
    if (!first.current) return;
    first.current = false;
    const r = sel ? spotRect(sel) : null;
    if (r) setView({ k: 3, tx: -(r.cx - fit.x0 - W / 2) * 3, ty: -(r.cz - fit.z0 - H / 2) * 3 });
  }, [sel, fit, W, H]);

  const zoomAt = (k2: number, cx: number, cy: number) =>
    setView((v) => {
      const k = Math.min(10, Math.max(1, k2));
      const f = k / v.k;
      return { k, tx: cx - (cx - v.tx) * f, ty: cy - (cy - v.ty) * f };
    });
  /** Координаты курсора в единицах viewBox относительно центра. */
  const local = (e: { clientX: number; clientY: number }) => {
    const b = ref.current!.getBoundingClientRect();
    const s = Math.min(b.width / W, b.height / H);
    return { x: (e.clientX - b.left - b.width / 2) / s, y: (e.clientY - b.top - b.height / 2) / s };
  };
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const p = local(e);
      setView((v) => {
        const k = Math.min(10, Math.max(1, v.k * Math.exp(-e.deltaY * 0.0015)));
        const f = k / v.k;
        return { k, tx: p.x - (p.x - v.tx) * f, ty: p.y - (p.y - v.ty) * f };
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  });
  const clampView = (v: View): View => {
    const mx = (W * v.k) / 2;
    const my = (H * v.k) / 2;
    return { k: v.k, tx: Math.max(-mx, Math.min(mx, v.tx)), ty: Math.max(-my, Math.min(my, v.ty)) };
  };

  const cx = (fit.x0 + fit.x1) / 2;
  const cz = (fit.z0 + fit.z1) / 2;
  const r = geo.ramp;
  const showText = true;
  const levelUnits = units.filter((u) => u.floor === level);

  return (
    <svg
      ref={ref}
      viewBox={`${-W / 2} ${-H / 2} ${W} ${H}`}
      className="size-full touch-none select-none"
      data-testid="parking-plan-svg"
      data-level={level}
      data-zoom={view.k.toFixed(2)}
      onPointerDown={(e) => {
        (e.currentTarget as Element).setPointerCapture(e.pointerId);
        pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        const two = pts.current.size === 2;
        const ps = [...pts.current.values()];
        drag.current = { x: e.clientX, y: e.clientY, moved: false, pinch: two ? Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y) : 0 };
      }}
      onPointerMove={(e) => {
        if (!pts.current.has(e.pointerId) || !drag.current) return;
        pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        const ps = [...pts.current.values()];
        if (ps.length === 2) {
          const d = Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y);
          if (drag.current.pinch) {
            const p = local({ clientX: (ps[0].x + ps[1].x) / 2, clientY: (ps[0].y + ps[1].y) / 2 });
            zoomAt(view.k * (d / drag.current.pinch), p.x, p.y);
          }
          drag.current.pinch = d;
          drag.current.moved = true;
          return;
        }
        const b = ref.current!.getBoundingClientRect();
        const s = Math.min(b.width / W, b.height / H);
        const dx = (e.clientX - drag.current.x) / s;
        const dy = (e.clientY - drag.current.y) / s;
        if (Math.hypot(e.clientX - drag.current.x, e.clientY - drag.current.y) > 4) drag.current.moved = true;
        if (drag.current.moved) {
          setView((v) => clampView({ ...v, tx: v.tx + dx, ty: v.ty + dy }));
          drag.current.x = e.clientX;
          drag.current.y = e.clientY;
        }
      }}
      onPointerUp={(e) => {
        pts.current.delete(e.pointerId);
        if (pts.current.size < 2 && drag.current) drag.current.pinch = 0;
      }}
      onPointerCancel={(e) => pts.current.delete(e.pointerId)}
    >
      <defs>
        <pattern id="pp-hatch" width="1" height="1" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="1" height="1" fill="#475569" />
          <line x1="0" y1="0" x2="0" y2="1" stroke="#94a3b8" strokeWidth="0.25" />
        </pattern>
      </defs>
      <rect x={-W / 2} y={-H / 2} width={W} height={H} fill="#0f172a" />
      <g transform={`translate(${view.tx} ${view.ty}) scale(${view.k}) translate(${-cx} ${-cz})`}>
        {/* наружная рампа — только на первом уровне */}
        {level === 1 && (
          <g>
            <rect x={r.x0} y={r.z0} width={r.x1 - r.x0} height={r.z1 - r.z0} fill="#1e293b" stroke="#64748b" strokeWidth="0.25" strokeDasharray="1 0.6" />
            {[0.3, 0.7].map((k) => {
              const x = r.x0 + k * (r.x1 - r.x0);
              const zc = (r.z0 + r.z1) / 2;
              const inDx = r.side === 'end' ? -1 : 1;
              return (
                <g key={k}>
                  <ArrowV x={x} z={zc + LANE_OFFSET * 1.1 * inDx} dx={inDx} dz={0} color="#86efac" scale={1.1} opacity={0.95} />
                  <ArrowV x={x} z={zc - LANE_OFFSET * 1.1 * inDx} dx={-inDx} dz={0} color="#e2e8f0" scale={1.1} opacity={0.9} />
                </g>
              );
            })}
            <line x1={r.x0} x2={r.x1} y1={(r.z0 + r.z1) / 2} y2={(r.z0 + r.z1) / 2} stroke="#eab308" strokeWidth="0.14" strokeDasharray="1.2 0.9" opacity="0.8" />
            <text x={(r.x0 + r.x1) / 2} y={r.z0 - 0.8} fontSize="1.7" fontWeight="700" fill="#e2e8f0" textAnchor="middle" data-testid="plan-entry-label">Въезд с улицы</text>
          </g>
        )}
        <rect x={-geo.width / 2} y={-geo.depth / 2} width={geo.width} height={geo.depth} fill="#1b2433" stroke="#cbd5e1" strokeWidth={geo.wall * 1.4} />
        {geo.tech.map((t, i) => <rect key={i} x={t.x0} y={t.z0} width={t.x1 - t.x0} height={t.z1 - t.z0} fill="url(#pp-hatch)" opacity="0.7" />)}
        {geo.aisles.map((a, i) => <rect key={i} x={a.x0} y={a.z0} width={a.x1 - a.x0} height={a.z1 - a.z0} fill="#2b3544" />)}
        <Lanes geo={geo} level={level} />
        {geo.innerRamps.filter((q) => q.from === level || q.to === level).map((q, i) => <InnerRampPlan key={i} geo={geo} q={q} level={level} />)}
        {geo.stairs.map((s, i) => (
          <g key={i}>
            <rect x={s.x0} y={s.z0} width={s.x1 - s.x0} height={s.z1 - s.z0} fill="#52525b" stroke="#a1a1aa" strokeWidth="0.12" />
            {[1, 2, 3, 4, 5].map((t) => <line key={t} x1={s.x0} x2={s.x1} y1={s.z0 + (t * (s.z1 - s.z0)) / 6} y2={s.z0 + (t * (s.z1 - s.z0)) / 6} stroke="#a1a1aa" strokeWidth="0.08" />)}
          </g>
        ))}
        {geo.lifts.map((l) => (
          <g key={l.label}>
            <rect x={l.x0} y={l.z0} width={l.x1 - l.x0} height={l.z1 - l.z0} fill="#4338ca" fillOpacity="0.55" stroke="#818cf8" strokeWidth="0.2" />
            <text x={(l.x0 + l.x1) / 2} y={(l.z0 + l.z1) / 2 + 0.6} fontSize="1.4" fontWeight="800" fill="#fff" textAnchor="middle">Лифт {l.label}</text>
          </g>
        ))}
        {/* места */}
        {levelUnits.map((u) => {
          if (u.category === 'storage') {
            return <StoragePlan key={u.id} u={u} ok={matchSpot(u, { ...filter, type: 'all' })} active={kind === 'storages'} isSel={u.id === selectedId} onPick={onPick} drag={drag} />;
          }
          const q = spotRect(u);
          if (!q) return null;
          const ok = matchSpot(u, filter);
          const isSel = u.id === selectedId;
          const t = spotTypeOf(u);
          const color = STATUS[u.status].color;
          return (
            <g key={u.id} opacity={(ok ? 1 : 0.25) * (kind === 'spots' ? 1 : 0.5)} onClick={(e) => { if (!drag.current?.moved) { e.stopPropagation(); onPick(u); } }} style={{ cursor: 'pointer' }} data-testid="plan-spot" data-spot={u.number} data-label={unitLabel(u)} data-status={u.status}>
              <title>{unitLabel(u)}</title>
              <rect x={q.x0 + 0.06} y={q.z0 + 0.06} width={q.w - 0.12} height={q.d - 0.12} fill={color} fillOpacity={u.status === 'sold' ? 0.5 : 0.62} stroke={isSel ? '#fff' : color} strokeWidth={isSel ? 0.35 : 0.1} />
              {showText && (
                <text transform={`translate(${q.cx + 0.3} ${q.cz}) rotate(-90)`} fontSize="0.85" fontWeight="700" fill="#fff" textAnchor="middle" style={{ pointerEvents: 'none' }}>{unitShort(u)}</text>
              )}
              {t === 'accessible' && (
                <g transform={`translate(${q.cx} ${u.side === 'front' ? q.z1 - 0.9 : q.z0 + 0.9})`} style={{ pointerEvents: 'none' }}>
                  <circle r="0.62" fill="#2563eb" stroke="#fff" strokeWidth="0.08" />
                  <circle cx="-0.05" cy="-0.28" r="0.1" fill="#fff" />
                  <path d="M-0.05,-0.12 v0.28 h0.28 l0.12,0.22" fill="none" stroke="#fff" strokeWidth="0.09" />
                </g>
              )}
            </g>
          );
        })}
        {geo.columns.map((c, i) => <rect key={i} x={c[0] - geo.columnSize / 2} y={c[1] - geo.columnSize / 2} width={geo.columnSize} height={geo.columnSize} fill="#e2e8f0" />)}
      </g>
    </svg>
  );
}

type SortKey = 'number' | 'floor' | 'type' | 'area' | 'price' | 'lift' | 'status';

function SpotTable({ units, selectedId, onPick }: { units: Unit[]; selectedId: string | null; onPick: (u: Unit) => void }) {
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'number', dir: 1 });
  const val = (u: Unit, k: SortKey): string | number =>
    k === 'number' ? (u.no ?? 0) : k === 'floor' ? u.floor : k === 'type' ? spotTypeOf(u) : k === 'area' ? u.area : k === 'price' ? u.price : k === 'lift' ? (u.nearLift?.distance ?? 1e9) : STATUS_ORDER.indexOf(u.status);
  const rows = useMemo(() => [...units].sort((a, b) => {
    const x = val(a, sort.key);
    const y = val(b, sort.key);
    return (x < y ? -1 : x > y ? 1 : 0) * sort.dir || (a.no ?? 0) - (b.no ?? 0) || a.number.localeCompare(b.number);
  }), [units, sort]); // eslint-disable-line react-hooks/exhaustive-deps
  const cols: { key: SortKey; label: string; right?: boolean }[] = [
    { key: 'number', label: 'Номер' }, { key: 'floor', label: 'Уровень' }, { key: 'type', label: 'Тип' }, { key: 'area', label: 'Площадь', right: true },
    { key: 'price', label: 'Цена', right: true }, { key: 'lift', label: 'До лифта' }, { key: 'status', label: 'Статус' },
  ];
  return (
    <div className="size-full overflow-auto" data-testid="parking-table-wrap">
      <table className="w-full text-left text-sm" data-testid="parking-table">
        <thead className="sticky top-0 bg-ink-900 text-xs uppercase tracking-wide text-slate-400">
          <tr>
            {cols.map((c) => (
              <th key={c.key} className={clsx('px-3 py-2 font-semibold', c.right && 'text-right')}>
                <button type="button" onClick={() => setSort((s) => ({ key: c.key, dir: s.key === c.key ? (-s.dir as 1 | -1) : 1 }))} className="inline-flex items-center gap-1 hover:text-white" data-testid={`sort-${c.key}`}>
                  {c.label}
                  {sort.key === c.key ? (sort.dir === 1 ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />) : <ArrowDownUp className="size-3 opacity-40" />}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((u) => (
            <tr key={u.id} onClick={() => onPick(u)} className={clsx('cursor-pointer border-t border-white/5 hover:bg-white/5', u.id === selectedId && 'bg-indigo-500/20')} data-testid="table-spot" data-kind={u.category}>
              <td className="px-3 py-1.5 font-semibold text-white" data-testid="table-spot-label">{unitLabel(u)}</td>
              <td className="px-3 py-1.5">{levelLabel(u.floor)}</td>
              <td className="px-3 py-1.5">{u.category === 'storage' ? 'Кладовая' : SPOT_TYPES[spotTypeOf(u)].label}</td>
              <td className="px-3 py-1.5 text-right tabular-nums">{formatArea(u.area)}</td>
              <td className="px-3 py-1.5 text-right tabular-nums">{formatPriceShort(u.price)}</td>
              <td className="px-3 py-1.5 text-slate-300">{u.nearLift ? `${u.nearLift.code}·${u.nearLift.section}, ${Math.round(u.nearLift.distance)} м` : '—'}</td>
              <td className="px-3 py-1.5"><StatusBadge status={u.status} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function SpotInfo({ u, onClose, compact }: { u: Unit; onClose?: () => void; compact?: boolean }) {
  const [lead, setLead] = useState(false);
  useEffect(() => setLead(false), [u.id]);
  const lift = nearLiftText(u);
  const storage = u.category === 'storage';
  return (
    <div className="flex flex-col gap-3" data-testid={storage ? 'storage-card' : 'spot-card'} data-kind={u.category}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{storage ? 'Кладовая' : 'Машино-место'}</div>
          <div className="text-xl font-extrabold text-white" data-testid="spot-number">{unitLabel(u)}</div>
          <div className="mt-1"><StatusBadge status={u.status} /></div>
        </div>
        {onClose && <button type="button" onClick={onClose} aria-label="Снять выбор" className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10"><X className="size-4" /></button>}
      </div>
      <dl className={clsx('grid gap-x-3 gap-y-1.5 text-sm', compact ? 'grid-cols-1' : 'grid-cols-2')}>
        <div><dt className="text-[11px] text-slate-500">Уровень</dt><dd className="font-semibold text-white">{levelLabel(u.floor)}</dd></div>
        <div><dt className="text-[11px] text-slate-500">{storage ? 'Размер' : 'Тип'}</dt><dd className="font-semibold text-white">{storage ? '2,5 × 3,4 м' : spotKindText(u)}</dd></div>
        <div><dt className="text-[11px] text-slate-500">Площадь</dt><dd className="font-semibold text-white">{formatArea(u.area)}</dd></div>
        <div><dt className="text-[11px] text-slate-500">Цена</dt><dd className="font-semibold text-white" data-testid="spot-price">{formatPriceShort(u.price)}</dd></div>
        {storage && <div><dt className="text-[11px] text-slate-500">За м²</dt><dd className="font-semibold text-white">{formatPerSqm(u.price, u.area)}</dd></div>}
      </dl>
      {lift && <div className="text-sm text-slate-300" data-testid="spot-lift">{lift}</div>}
      {u.status === 'sold' ? (
        <p className="rounded-xl bg-slate-500/10 px-3 py-2 text-sm text-slate-300">{storage ? 'Кладовая продана.' : 'Место продано.'}</p>
      ) : lead ? (
        <LeadForm unit={u} />
      ) : (
        <button type="button" onClick={() => setLead(true)} data-testid="spot-lead" className="rounded-xl bg-indigo-500 py-2.5 text-sm font-bold text-white hover:bg-indigo-400">Оставить заявку</button>
      )}
    </div>
  );
}

export function ParkingPlanWindow() {
  const plan = useShowcase((s) => s.parkingPlan);
  const units = useShowcase((s) => s.units);
  const close = useShowcase((s) => s.closeParkingPlan);
  const open = useShowcase((s) => s.openParkingPlan);
  const select = useShowcase((s) => s.select);
  const site = useParkingSite();
  const [tab, setTab] = useState<'plan' | 'list'>('plan');
  const [kind, setKind] = useState<'spots' | 'storages'>('spots');
  const [filter, setFilter] = useState<SpotFilter>(NO_SPOT_FILTER);
  const all = useMemo(() => (site ? units.filter((u) => u.buildingId === site.building.id && isParkingUnit(u)) : []), [units, site]);
  const spots = useMemo(() => all.filter((u) => u.category === 'parking'), [all]);
  const storages = useMemo(() => all.filter((u) => u.category === 'storage'), [all]);
  // открытие с выбранной кладовой или места — вкладка по объекту
  const openId = plan?.spotId;
  useEffect(() => {
    const u = openId ? all.find((x) => x.id === openId) : null;
    if (u) setKind(u.category === 'storage' ? 'storages' : 'spots');
  }, [openId, all]);
  useEffect(() => {
    if (!plan) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [plan, close]);
  if (!plan || !site) return null;
  const level = plan.level;
  const sel = all.find((u) => u.id === plan.spotId) ?? null;
  const pick = (u: Unit) => {
    select(u.id);
    open(u.floor, u.id);
  };
  const free = (l: number, list: Unit[]) => list.filter((u) => u.floor === l && u.status === 'free').length;
  const here = kind === 'spots' ? spots : storages;
  const listed = here.filter((u) => matchSpot(u, kind === 'spots' ? filter : { ...filter, type: 'all' }));
  const nOn = (list: Unit[]) => list.filter((u) => u.floor === level).length;
  const field = 'rounded-lg bg-ink-950/70 px-2.5 py-1.5 text-sm text-white ring-1 ring-white/10 focus:outline-none focus:ring-2 focus:ring-indigo-400';
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-2 backdrop-blur-sm md:p-5" role="dialog" aria-modal="true" aria-label="План паркинга" data-testid="parking-plan" onClick={close}>
      <div className="glass flex h-full max-h-[920px] w-full max-w-[1280px] flex-col overflow-hidden rounded-3xl shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <header className="flex flex-wrap items-center gap-3 border-b border-white/10 px-4 py-3">
          <h2 className="text-lg font-extrabold text-white">План паркинга</h2>
          <div role="tablist" aria-label="Уровни" className="flex gap-1" data-testid="plan-levels">
            {site.geo.levels.map((l) => (
              <button key={l.level} role="tab" aria-selected={level === l.level} data-testid={`plan-level-${l.level}`} onClick={() => open(l.level, sel && sel.floor === l.level ? sel.id : null)}
                className={clsx('rounded-xl px-3.5 py-1.5 text-sm font-bold', level === l.level ? 'bg-indigo-500 text-white' : 'bg-white/5 text-slate-300 hover:text-white')}>
                {levelLabel(l.level)} <span className="ml-1 text-xs font-medium opacity-70" data-testid={`plan-level-counts-${l.level}`}>{free(l.level, spots)} мест · {free(l.level, storages)} клад. своб.</span>
              </button>
            ))}
          </div>
          <div className="w-44">
            <Segmented value={tab} onChange={setTab} label="Вид" testId="plan-view-switch" options={[{ value: 'plan', label: 'План' }, { value: 'list', label: 'Список' }]} />
          </div>
          <div className="w-60">
            <Segmented value={kind} onChange={setKind} label="Что показывать" testId="plan-kind-switch" options={[{ value: 'spots', label: `Места · ${spots.length}` }, { value: 'storages', label: `Кладовые · ${storages.length}` }]} />
          </div>
          <button type="button" onClick={close} aria-label="Закрыть план" data-testid="plan-close" className="ml-auto rounded-xl p-2 text-slate-300 hover:bg-white/10"><X className="size-5" /></button>
        </header>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-white/10 px-4 py-2 text-sm">
          <label className="inline-flex items-center gap-2 text-slate-200"><input type="checkbox" checked={filter.onlyFree} onChange={(e) => setFilter({ ...filter, onlyFree: e.target.checked })} data-testid="plan-only-free" /> Только свободные</label>
          {kind === 'spots' && <select aria-label="Тип места" className={field} value={filter.type} onChange={(e) => setFilter({ ...filter, type: e.target.value as SpotType | 'all' })} data-testid="plan-type">
            <option value="all">Любой тип</option>
            {(Object.keys(SPOT_TYPES) as SpotType[]).map((t) => <option key={t} value={t}>{SPOT_TYPES[t].label} {SPOT_TYPES[t].size}</option>)}
          </select>}
          <label className="inline-flex items-center gap-2 text-slate-300">Цена до
            <input className={clsx(field, 'w-20')} inputMode="decimal" placeholder="млн ₸" value={filter.priceMax ?? ''} onChange={(e) => { const n = Number(e.target.value.replace(',', '.')); setFilter({ ...filter, priceMax: e.target.value.trim() && Number.isFinite(n) ? n : null }); }} data-testid="plan-price" />
          </label>
          <div className="ml-auto flex flex-wrap items-center gap-3 text-xs text-slate-300" data-testid="plan-legend">
            {STATUS_ORDER.map((s) => <span key={s} className="inline-flex items-center gap-1.5"><span className="size-3 rounded-sm" style={{ background: STATUS[s].color }} />{STATUS[s].label}</span>)}
            <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded-sm bg-indigo-500/70" />Лифт</span>
            <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded-full bg-blue-600" />МГН</span>
            <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded-sm bg-slate-500" />Лестница</span>
            <span className="inline-flex items-center gap-1.5" data-testid="legend-storage"><span className="size-3 rounded-sm border-2 border-slate-200 bg-emerald-500/50" />Кладовая</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 bg-sky-400" />Спуск / подъём</span>
          </div>
        </div>
        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          <div className="relative min-h-0 flex-1 bg-slate-950">
            {tab === 'plan' ? (
              <PlanSvg key={level} site={site} level={level} units={all} filter={filter} selectedId={plan.spotId} onPick={pick} kind={kind} />
            ) : (
              <SpotTable key={kind} units={listed.filter((u) => u.floor === level)} selectedId={plan.spotId} onPick={pick} />
            )}
            {tab === 'plan' && <div className="pointer-events-none absolute bottom-2 left-3 text-[11px] text-slate-500">Колесо — масштаб, перетаскивание — сдвиг</div>}
          </div>
          <aside className="max-h-[40%] shrink-0 overflow-y-auto border-t border-white/10 p-4 md:max-h-none md:w-[300px] md:border-l md:border-t-0" data-testid="plan-aside">
            {sel ? <SpotInfo u={sel} onClose={() => open(level, null)} /> : <p className="text-sm text-slate-400" data-testid="plan-hint">Выберите {kind === 'spots' ? 'место' : 'кладовую'} на плане или в списке, чтобы увидеть цену{kind === 'spots' ? ', тип' : ', площадь'} и расстояние до лифта. Всего на уровне {levelLabel(level)}: {nOn(spots)} {plural(nOn(spots), ['место', 'места', 'мест'])} и {nOn(storages)} {plural(nOn(storages), ['кладовая', 'кладовые', 'кладовых'])}.</p>}
          </aside>
        </div>
      </div>
    </div>
  );
}
