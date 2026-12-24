/* Секционные шаблоны (контракт 1.2): запрос каталога, подсчёт квартир и SVG-план секций.
   Система координат секции: x от 0 до sectionLength, z от −depth/2 до +depth/2, фасад front — снизу (z вверх по экрану вниз). */
import { useQuery } from '@tanstack/react-query';
import { api, type Schemas } from '../api/client';
import { ok } from './api';

export type Slot = { side: 'front' | 'back' | 'through'; x0: number; x1: number; z0: number; z1: number; rooms: number; corner: 'start' | 'end' | null; width: number; depth: number; area: number };
export type Ground = { side: string; x0: number; x1: number; z0: number; z1: number; area: number };
export type CoreBox = { x0: number; x1: number; z0: number; z1: number };
export type LayoutT = Omit<Schemas['Layout'], 'slots' | 'ground' | 'core'> & { slots: Slot[]; ground: Ground[]; core: CoreBox };

export const useLayouts = () =>
  useQuery({
    queryKey: ['layouts'],
    staleTime: Infinity,
    queryFn: async () => {
      const r = ok(await api.GET('/layouts')) as unknown as { layouts: LayoutT[] };
      return r.layouts;
    },
  });

export const roomLabel = (r: number) => (r === 0 ? 'Ст' : `${r}к`);
const fmt = (n: number) => n.toLocaleString('ru-RU', { maximumFractionDigits: 1 });

/** Сколько объектов создаст сервер: квартиры и помещения первого этажа (по эталону contract/tools/layouts.py). */
export function countUnits(lay: LayoutT, sectionFloors: number[], code = '') {
  // v1.13: нарезка коммерции первого этажа зависит от кода корпуса и номера секции
  const gv = lay.groundVariants?.length ? lay.groundVariants : [lay.ground];
  const h = [...code].reduce((s, c) => s + c.charCodeAt(0), 0);
  const commercial = lay.groundCommercial ? sectionFloors.reduce((s, _, i) => s + gv[(h + i) % gv.length].length, 0) : 0;
  const start = lay.groundCommercial ? 2 : 1;
  // v1.11: на первом этаже со стороны двора — квартиры
  const ground = lay.groundApartments ? sectionFloors.length * lay.slots.filter((s) => s.side === 'back').length : 0;
  const apartments = ground + sectionFloors.reduce((s, f) => s + Math.max(0, f - start + 1) * lay.slots.length, 0);
  return { apartments, commercial, total: apartments + commercial, perFloor: sectionFloors.length * lay.perFloor };
}

const FILL = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899'];
const fillOf = (rooms: number) => FILL[Math.min(rooms, 4)];

/** План типового этажа: одна секция (по умолчанию) или несколько, подряд. */
export function SectionPlan({ layout, sections = 1, selectedFloors }: { layout: LayoutT; sections?: number; selectedFloors?: number[] }) {
  const L = layout.sectionLength;
  const D = layout.depth;
  const pad = 2.5;
  const W = L * sections;
  const cells = Array.from({ length: sections }, (_, i) => i);
  // сквозные квартиры по краям секции: коридор кончается у их входов
  const thr = layout.slots.filter((s) => s.side === 'through');
  const c0 = Math.max(0, ...thr.filter((s) => s.x0 < L / 2).map((s) => s.x1)), c1 = Math.min(L, ...thr.filter((s) => s.x0 >= L / 2).map((s) => s.x0));
  const fs = Math.max(0.9, Math.min(1.5, L / 22));
  return (
    <svg data-testid="section-plan" viewBox={`${-pad} ${-D / 2 - pad - 1.5} ${W + pad * 2} ${D + pad * 2 + 3}`} className="w-full rounded-xl bg-ink-950" role="img" aria-label={`План секции ${layout.title}`}>
      <text x={0} y={-D / 2 - 2.2} fontSize={fs * 1.1} fill="#94a3b8">двор (back)</text>
      <text x={0} y={D / 2 + 3.2} fontSize={fs * 1.1} fill="#94a3b8">улица (front)</text>
      {cells.map((i) => {
        const o = i * L;
        return (
          <g key={i} transform={`translate(${o} 0)`}>
            <rect x={0} y={-D / 2} width={L} height={D} fill="#1e293b" stroke="#cbd5e1" strokeWidth={0.3} />
            {/* коридор */}
            {!!layout.corridor && <rect x={c0} y={-layout.corridor / 2} width={c1 - c0} height={layout.corridor} fill="#334155" data-testid="corridor" />}
            {layout.slots.map((s, k) => (
              <g key={k} data-testid="slot">
                <rect x={s.x0 + 0.1} y={s.z0 + 0.1} width={s.x1 - s.x0 - 0.2} height={s.z1 - s.z0 - 0.2} fill={fillOf(s.rooms)} fillOpacity={0.55} stroke="#e2e8f0" strokeWidth={0.15} />
                <text x={(s.x0 + s.x1) / 2} y={(s.z0 + s.z1) / 2 - 0.2} fontSize={fs} fontWeight={800} fill="#fff" textAnchor="middle">{roomLabel(s.rooms)}</text>
                <text x={(s.x0 + s.x1) / 2} y={(s.z0 + s.z1) / 2 + fs * 1.1} fontSize={fs * 0.85} fill="#e2e8f0" textAnchor="middle">{fmt(s.area)} м²</text>
                {s.corner && <rect x={s.corner === 'start' ? s.x0 : s.x1 - 0.5} y={s.z0} width={0.5} height={s.z1 - s.z0} fill="#fbbf24" />}
              </g>
            ))}
            <rect data-testid="core" x={layout.core.x0} y={layout.core.z0} width={layout.core.x1 - layout.core.x0} height={layout.core.z1 - layout.core.z0} fill="#0f172a" stroke="#fbbf24" strokeWidth={0.2} strokeDasharray="0.6 0.4" />
            <text x={(layout.core.x0 + layout.core.x1) / 2} y={(layout.core.z0 + layout.core.z1) / 2 + fs * 0.3} fontSize={fs * 0.85} fill="#fbbf24" textAnchor="middle">ядро</text>
            <text x={L / 2} y={-D / 2 - 0.6} fontSize={fs * 0.9} fill="#a5b4fc" textAnchor="middle">
              секция {i + 1}{selectedFloors?.[i] ? ` · ${selectedFloors[i]} эт.` : ''}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
