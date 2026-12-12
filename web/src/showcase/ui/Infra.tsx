/* Панель «Инфраструктура»: объекты района с признаком infra, расстояние от центра ЖК и минуты пешком; клик — перелёт камеры. */
import { useMemo, useState } from 'react';
import { Bus, Cross, GraduationCap, Hospital, Trees, ShoppingBag, Baby, Dumbbell, Footprints, ChevronDown, ChevronUp } from 'lucide-react';
import clsx from 'clsx';
import type { EnvCatalog, EnvObject } from '../../api/client';
import { siteBounds } from '../../lib/layout';
import { plural } from '../../lib/format';
import { ZHK3D } from '../../lib/zhk3d';
import { useShowcase } from '../store';

const ICONS: Record<string, typeof Bus> = {
  clinic: Cross, hospital: Hospital, school: GraduationCap, kindergarten: Baby, shop: ShoppingBag, stop: Bus, park: Trees, alley: Trees, sports: Dumbbell,
};

export interface InfraRow {
  env: EnvObject;
  title: string;
  meters: number;
  minutes: number;
}

/** Расстояние по прямой от центра ЖК × коэффициент пути; минуты — по скорости пешехода. */
export function infraRows(env: EnvObject[], catalog: EnvCatalog | null, center: { cx: number; cz: number }): InfraRow[] {
  if (!catalog) return [];
  const { speed, factor } = catalog.walk;
  return env
    .filter((e) => catalog.types[e.type]?.infra)
    .map((e) => {
      const meters = Math.round(Math.hypot(e.x - center.cx, e.z - center.cz) * factor);
      return { env: e, title: e.name || catalog.types[e.type].title, meters, minutes: Math.max(1, Math.round(meters / speed)) };
    })
    .sort((a, b) => a.meters - b.meters);
}

export function InfraPanel({ className }: { className?: string }) {
  const env = useShowcase((s) => s.env);
  const buildings = useShowcase((s) => s.buildings);
  const catalog = useShowcase((s) => s.envCatalog);
  const focusId = useShowcase((s) => s.focusEnvId);
  const focusEnv = useShowcase((s) => s.focusEnv);
  const flyTo = useShowcase((s) => s.flyTo);
  const [open, setOpen] = useState(true);
  const center = useMemo(() => siteBounds(buildings, []), [buildings]);
  const rows = useMemo(() => infraRows(env, catalog, center), [env, catalog, center]);
  if (!rows.length) return null;
  const go = (e: EnvObject) => {
    focusEnv(e.id);
    const r = ZHK3D ? ZHK3D.resolve(e, catalog) : { w: 20, d: 20, h: 8, floors: 2, floorHeight: 3.3 };
    const h = r.floors ? r.floors * r.floorHeight : (r.h ?? 4);
    const size = Math.max(r.w, r.d, 20);
    // камера сбоку (45–55° от направления на ЖК) и сверху: ЖК не заслоняет объект
    const dx = center.cx - e.x;
    const dz = center.cz - e.z;
    const a = Math.atan2(dx, dz) + (e.x < center.cx ? -0.9 : 0.9);
    const dist = size * 0.75 + 40;
    flyTo([e.x + Math.sin(a) * dist, h + dist * 0.55 + 6, e.z + Math.cos(a) * dist], [e.x, h * 0.35, e.z]);
  };
  return (
    <section className={clsx('glass w-[290px] rounded-2xl p-3 shadow-xl', className)} data-testid="infra-panel" aria-label="Инфраструктура">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-center justify-between text-left" aria-expanded={open}>
        <span className="text-sm font-extrabold text-white">Инфраструктура</span>
        {open ? <ChevronUp className="size-4 text-slate-400" /> : <ChevronDown className="size-4 text-slate-400" />}
      </button>
      {open && (
        <ul className="mt-2 max-h-[46vh] space-y-0.5 overflow-y-auto" data-testid="infra-list">
          {rows.map((r) => {
            const Icon = ICONS[r.env.type] ?? Footprints;
            return (
              <li key={r.env.id}>
                <button type="button" onClick={() => go(r.env)} data-testid="infra-row" data-env-id={r.env.id}
                  className={clsx('flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition-colors hover:bg-white/10', focusId === r.env.id && 'bg-indigo-500/25 ring-1 ring-indigo-400')}>
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-white/10 text-indigo-200"><Icon className="size-4" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-semibold text-white">{r.title}</span>
                    <span className="block text-xs text-slate-400"><span data-testid="infra-meters">{r.meters} м</span> · <span data-testid="infra-minutes">{r.minutes} {plural(r.minutes, ['минута', 'минуты', 'минут'])}</span> пешком</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
