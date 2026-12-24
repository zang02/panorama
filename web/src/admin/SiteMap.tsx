/* Карта участка: вид сверху в метрах. Перетаскивание меняет x/z (шаг 1 м), ручка у фасада — rot (шаг 5°; у ограждения, ворот и проездов — только 0/90/180/270, у остальных — с зажатым Shift).
   Габариты корпуса без шаблона — как в 3D-сцене прототипа (слот 5,2 м на секцию); с шаблоном — geometry.length × geometry.depth, секции и ядра. Ось X вправо, Z вниз, фасад смотрит в +Z. */
import { Minus, Plus } from 'lucide-react';
import { useRef, useState, type PointerEvent as RPE } from 'react';
import type { Building, BuildingGeometry, EnvCatalog, EnvObject, ParkingGeometry } from '../api/client';
import { Button } from '../ui';

export type MapRef = { kind: 'building' | 'env'; id: string };
export type MapItem = { kind: 'building' | 'env'; id: string; label: string; x: number; z: number; rot: number; w: number; d: number; fill: string; round?: boolean; geo?: { sections: { x0: number; x1: number; floors: number }[]; cores: { x0: number; x1: number; z0: number; z1: number }[] }; parking?: ParkingGeometry; sub?: string; yard?: 'fence' | 'gate' | 'driveway' };

const FRAME_DIM: Record<string, { w: number; d: number }> = { tower: { w: 0.78, d: 0.85 }, slab: { w: 1.3, d: 0.78 }, terraced: { w: 1.08, d: 0.92 }, lshape: { w: 1.1, d: 1 } };
const ENV_COLOR: Record<string, string> = { clinic: '#f87171', kindergarten: '#fb923c', alley: '#4ade80', sports: '#f472b6', hospital: '#ef4444', school: '#f59e0b', shop: '#a855f7', house: '#64748b', stop: '#0ea5e9', park: '#16a34a', lake_park: '#2b86ad', courtyard: '#22c55e', guard: '#eab308', playground: '#ec4899', installation: '#06b6d4', fence: '#cbd5e1', gate: '#f59e0b', driveway: '#b45309', ev_charger: '#0ea5e9', amphitheater: '#d97706', bbq: '#ef4444', lounge: '#22c55e', lane: '#94a3b8', promenade: '#d6c8a8', guest_parking: '#6b7280' };
const HALF = 50; // минимальная видимая область: от −50 до 50 м; растёт, если объекты дальше (не больше 230 м)

export function toItems(buildings: Building[], env: EnvObject[], catalog?: EnvCatalog): MapItem[] {
  const b = buildings.map<MapItem>((x) => {
    const g = x.geometry as BuildingGeometry | ParkingGeometry | undefined;
    // Подземный паркинг с генерацией: контур пунктиром, рампа и лифты
    if (g && 'type' in g && g.type === 'underground') {
      return { kind: 'building', id: x.id, label: x.code, x: x.x ?? 0, z: x.z ?? 0, rot: x.rot ?? 0, w: g.width, d: g.depth, fill: '#475569', parking: g };
    }
    // Корпус с шаблоном — настоящий контур: длина × глубина из geometry
    if (g && 'length' in g) {
      return { kind: 'building', id: x.id, label: x.code, x: x.x ?? 0, z: x.z ?? 0, rot: x.rot ?? 0, w: g.length, d: g.depth, fill: '#4f46e5',
        geo: { sections: g.sections, cores: (g.cores ?? []) as { x0: number; x1: number; z0: number; z1: number }[] } };
    }
    const f = FRAME_DIM[x.frame ?? 'slab'] ?? FRAME_DIM.slab;
    return { kind: 'building', id: x.id, label: x.code, x: x.x ?? 0, z: x.z ?? 0, rot: x.rot ?? 0, w: ((x.perFloor ?? 4) * 5.2 + 1.4) * f.w, d: 8 * f.d, fill: x.kind === 'parking' ? '#475569' : '#4f46e5' };
  });
  const e = env.map<MapItem>((x) => {
    const c = catalog?.types[x.type];
    const w = x.w ?? c?.w ?? null, d = x.d ?? c?.d ?? null;
    const real = w !== null && d !== null && w > 0 && d > 0;
    const yard = x.type === 'fence' || x.type === 'gate' || x.type === 'driveway' ? x.type : undefined;
    // ограждение и въезд — толстая линия (на плане 0,4–0,6 м не видно), проезд — полоса настоящей ширины
    const dd = yard === 'fence' || yard === 'gate' ? Math.max(d ?? 0.5, 1.4) : real ? d! : 6;
    return { kind: 'env', id: x.id, label: x.name, x: x.x, z: x.z, rot: x.rot ?? 0, w: real ? w! : 6, d: dd, fill: ENV_COLOR[x.type] ?? '#64748b', round: !real, sub: real ? `${w}×${d} м` : undefined, yard };
  });
  return [...b.filter((i) => i.parking), ...b.filter((i) => !i.parking), ...e];
}

type Drag = { mode: 'move' | 'rot'; item: MapItem; dx: number; dz: number };

export type SiteMapProps = {
  items: MapItem[];
  selected: MapRef | null;
  onSelect: (r: MapRef | null) => void;
  /** Конец перетаскивания: новые значения (x, z — целые метры; rot — шаг 5°). */
  onChange: (r: MapRef, v: { x: number; z: number; rot: number }) => void;
};

export function SiteMap({ items, selected, onSelect, onChange }: SiteMapProps) {
  const svg = useRef<SVGSVGElement>(null);
  const [zoom, setZoom] = useState(1);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [live, setLive] = useState<{ x: number; z: number; rot: number } | null>(null);

  const world = (e: RPE): { x: number; z: number } => {
    const m = svg.current!.getScreenCTM()!.inverse();
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m);
    return { x: p.x, z: p.y };
  };
  const start = (e: RPE, item: MapItem, mode: Drag['mode']) => {
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const p = world(e);
    onSelect({ kind: item.kind, id: item.id });
    setDrag({ mode, item, dx: item.x - p.x, dz: item.z - p.z });
    setLive({ x: item.x, z: item.z, rot: item.rot });
  };
  const move = (e: RPE) => {
    if (!drag) return;
    const p = world(e);
    if (drag.mode === 'move') setLive({ x: Math.round(p.x + drag.dx), z: Math.round(p.z + drag.dz), rot: drag.item.rot });
    else {
      const a = (Math.atan2(p.x - drag.item.x, p.z - drag.item.z) * 180) / Math.PI;
      // ограждение, ворота и проезды всегда встают по осям (0/90/180/270); остальное — с зажатым Shift
      const step = drag.item.yard || e.shiftKey ? 90 : 5;
      setLive({ x: drag.item.x, z: drag.item.z, rot: ((Math.round(a / step) * step) % 360 + 360) % 360 });
    }
  };
  const end = () => {
    if (drag && live && (live.x !== drag.item.x || live.z !== drag.item.z || live.rot !== drag.item.rot)) onChange({ kind: drag.item.kind, id: drag.item.id }, live);
    setDrag(null);
    setLive(null);
  };

  const ext = Math.max(HALF, ...items.map((it) => Math.max(Math.abs(it.x), Math.abs(it.z)) + Math.max(it.w, it.d) / 2));
  const base = Math.min(230, Math.ceil(ext / 10) * 10);
  const half = base / zoom;
  const lines: number[] = [];
  for (let v = -Math.ceil(half / 10) * 10; v <= half; v += 10) lines.push(v);

  return (
    <div className="rounded-2xl border border-white/10 bg-ink-950 p-2">
      <div className="mb-2 flex items-center gap-2 px-1 text-xs text-slate-400">
        <span>Сетка 10 м · перетаскивайте объекты, ручка у фасада поворачивает</span>
        <span className="ml-auto flex items-center gap-1">
          <Button size="sm" aria-label="Уменьшить масштаб" disabled={zoom <= 0.4} onClick={() => setZoom((z) => z / 1.5)}>
            <Minus className="size-4" />
          </Button>
          <span className="w-12 text-center tabular-nums">{Math.round(zoom * 100)}%</span>
          <Button size="sm" aria-label="Увеличить масштаб" disabled={zoom >= 4} onClick={() => setZoom((z) => z * 1.5)}>
            <Plus className="size-4" />
          </Button>
        </span>
      </div>
      <svg
        ref={svg}
        data-testid="site-map"
        viewBox={`${-half} ${-half} ${half * 2} ${half * 2}`}
        className="aspect-square w-full touch-none select-none rounded-xl bg-[#1b2a22]"
        role="group"
        aria-label="Карта участка"
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        onPointerDown={() => onSelect(null)}
      >
        {lines.map((v) => (
          <g key={v} stroke={v === 0 ? '#94a3b8' : '#ffffff'} strokeOpacity={v === 0 ? 0.35 : 0.08} strokeWidth={0.15 / zoom}>
            <line x1={v} x2={v} y1={-half} y2={half} />
            <line y1={v} y2={v} x1={-half} x2={half} />
          </g>
        ))}
        {lines.map((v) => (
          <text key={'t' + v} x={v} y={-half + 2.2 / zoom} fontSize={1.8 / zoom} fill="#94a3b8" textAnchor="middle">
            {v}
          </text>
        ))}
        {items.map((it) => {
          const cur = drag?.item.id === it.id && drag.item.kind === it.kind && live ? live : it;
          const sel = selected?.id === it.id && selected.kind === it.kind;
          const handle = { x: 0, y: it.d / 2 + 3 };
          return (
            <g key={it.kind + it.id} transform={`translate(${cur.x} ${cur.z}) rotate(${-cur.rot})`} data-testid={`map-${it.kind}-${it.id}`}>
              {it.round ? (
                <circle r={it.w / 2} fill={it.fill} fillOpacity={0.85} stroke={sel ? '#fff' : 'none'} strokeWidth={0.5} className="cursor-move" onPointerDown={(e) => start(e, it, 'move')} />
              ) : (
                <rect x={-it.w / 2} y={-it.d / 2} width={it.w} height={it.d} rx={0.8} fill={it.fill} fillOpacity={it.parking ? 0.25 : it.kind === 'env' ? 0.7 : 0.9} stroke={sel ? '#fff' : '#c7d2fe'} strokeWidth={sel ? 0.6 : 0.2} className="cursor-move" onPointerDown={(e) => start(e, it, 'move')} />
              )}
              {it.yard === 'gate' && (
                <g pointerEvents="none" data-testid={`gate-${it.id}`}>
                  <rect x={-2.25} y={-it.d / 2 - 0.3} width={4.5} height={it.d + 0.6} fill="#0f172a" fillOpacity={0.85} />
                  <rect x={-2.25} y={-it.d / 2} width={4.5} height={it.d} fill="none" stroke="#fde68a" strokeWidth={0.25} strokeDasharray="0.8 0.5" />
                  <rect x={-it.w / 2 + 0.3} y={-it.d / 2 - 0.4} width={1.2} height={it.d + 0.8} fill="#fff" fillOpacity={0.9} />
                </g>
              )}
              {it.yard === 'driveway' && <line x1={-it.w / 2 + 1} x2={it.w / 2 - 1} y1={0} y2={0} stroke="#fde68a" strokeWidth={0.25} strokeDasharray="2 1.5" pointerEvents="none" />}
              {it.parking && (
                <g pointerEvents="none" data-testid={`parking-${it.id}`}>
                  <rect x={-it.w / 2} y={-it.d / 2} width={it.w} height={it.d} fill="none" stroke="#e2e8f0" strokeWidth={0.4} strokeDasharray="2 1.2" />
                  {(() => { const rp = it.parking!.ramp; return <rect x={rp.x0} y={rp.z0} width={rp.x1 - rp.x0} height={rp.z1 - rp.z0} fill="#f43f5e" fillOpacity={0.5} stroke="#fb7185" strokeWidth={0.3} strokeDasharray="1.2 0.8" />; })()}
                  {it.parking.lifts.map((l) => <rect key={l.label} x={l.x0} y={l.z0} width={l.x1 - l.x0} height={l.z1 - l.z0} fill="#818cf8" stroke="#fff" strokeWidth={0.2} />)}
                </g>
              )}
              {it.geo && (
                <g pointerEvents="none" data-testid={`geo-${it.id}`}>
                  {it.geo.sections.map((sc) => (
                    <g key={sc.x0}>
                      {sc.x0 > it.geo!.sections[0].x0 && <line x1={sc.x0} x2={sc.x0} y1={-it.d / 2} y2={it.d / 2} stroke="#e0e7ff" strokeWidth={0.25} />}
                      <text x={(sc.x0 + sc.x1) / 2} y={it.d / 2 - 2.2} fontSize={2.4} fontWeight={700} fill="#fff" textAnchor="middle">{sc.floors} эт.</text>
                    </g>
                  ))}
                  {it.geo.cores.map((c, i) => <rect key={i} x={c.x0} y={c.z0} width={c.x1 - c.x0} height={c.z1 - c.z0} fill="#0f172a" fillOpacity={0.6} />)}
                </g>
              )}
              {/* фасад — светлая полоса со стороны +Z */}
              {!it.round && !it.parking && !it.yard && <rect x={-it.w / 2} y={it.d / 2 - 0.8} width={it.w} height={0.8} fill="#e0e7ff" fillOpacity={0.8} pointerEvents="none" />}
              <g transform={`rotate(${cur.rot})`} pointerEvents="none">
                <text fontSize={it.round ? 1.7 : it.kind === 'env' ? Math.min(3, Math.max(1.8, it.d / 3)) : 3} fontWeight={800} fill="#fff" textAnchor="middle" y={it.round ? it.w / 2 + 2.4 : it.yard === 'fence' || it.yard === 'gate' ? -it.d / 2 - 1 : 1} data-testid={`label-${it.kind}-${it.id}`}>
                  {it.label.length > 16 ? it.label.slice(0, 15) + '…' : it.label}{it.parking ? ' (подземный)' : ''}
                </text>
                {it.sub && <text fontSize={1.6} fill="#e2e8f0" textAnchor="middle" y={it.kind === 'env' ? Math.min(3, Math.max(1.8, it.d / 3)) + 1.2 : 3}>{it.sub}</text>}
              </g>
              {sel && (
                <g>
                  <line x1={0} y1={it.d / 2} x2={handle.x} y2={handle.y} stroke="#fff" strokeWidth={0.2} />
                  <circle cx={handle.x} cy={handle.y} r={1.4} fill="#fbbf24" stroke="#fff" strokeWidth={0.3} className="cursor-grab" data-testid="rot-handle" onPointerDown={(e) => start(e, it, 'rot')} />
                </g>
              )}
            </g>
          );
        })}
      </svg>
      {live && (
        <p className="px-1 pt-1.5 text-xs tabular-nums text-slate-300" aria-live="off">
          x {live.x} м · z {live.z} м · поворот {live.rot}°{drag?.item.yard ? ' (по осям)' : ''}
        </p>
      )}
    </div>
  );
}
