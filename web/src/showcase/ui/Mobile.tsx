/* Элементы мобильного интерфейса: нижняя таб-панель режимов, лист фильтров, предпросмотр по касанию, карточка на весь экран. */
import { useEffect, useRef, useState } from 'react';
import { Box, Camera, ChevronLeft, Layers, MapPinned, ParkingSquare, Share2, Sun, X } from 'lucide-react';
import clsx from 'clsx';
import type { Unit } from '../../api/client';
import { findParking, levelLabel } from '../../lib/parking';
import { PlanSVG } from '../../lib/plan';
import { finishOfFilters, priceIn } from '../../lib/filters';
import { unitLabel } from '../../lib/numbering';
import { formatArea, formatPriceShort, unitKind } from '../../lib/format';
import { shareLink } from '../../lib/native';
import { useShowcase, type Mode } from '../store';
import { IS_DEMO } from '../../lib/base';
import { Filters } from './Filters';
import { StatusBadge } from './common';

export const MODES: { id: Mode; label: string; icon: typeof Box }[] = [
  { id: 'scene', label: '3D', icon: Box },
  { id: 'sun', label: 'Солнце', icon: Sun },
  { id: 'photo', label: 'Фото', icon: Camera },
  { id: 'floor', label: 'Этаж', icon: Layers },
  { id: 'parking', label: 'Паркинг', icon: ParkingSquare },
];

/** Нижняя таб-панель: 3D / Фото / Этаж / Паркинг. Кнопки высотой не меньше высоты панели (≥ 48 px). */
export function TabBar() {
  const mode = useShowcase((s) => s.mode);
  const set = useShowcase((s) => s.set);
  const openMap = useShowcase((s) => s.openMap);
  const hasParking = useShowcase((s) => !!findParking(s.buildings));
  const freeSpots = useShowcase((s) => s.units.reduce((n, u) => n + (u.category === 'parking' && u.status === 'free' ? 1 : 0), 0));
  return (
    <nav
      className="glass fixed inset-x-0 bottom-0 z-30 flex rounded-none border-x-0 border-b-0 px-1 shadow-[0_-8px_30px_rgba(0,0,0,.35)]"
      style={{ height: 'calc(var(--tab-h) + var(--sab))', paddingBottom: 'var(--sab)', paddingLeft: 'max(4px, var(--sal))', paddingRight: 'max(4px, var(--sar))' }}
      data-testid="tab-bar"
    >
      <div className="flex min-w-0 flex-1 gap-1 py-1" role="tablist" aria-label="Режим просмотра" data-testid="mode-switch">
        {MODES.filter((m) => m.id !== 'parking' || hasParking).map((m) => (
          <button
            key={m.id}
            role="tab"
            type="button"
            aria-selected={mode === m.id}
            data-testid={`mode-${m.id}`}
            onClick={() => set({ mode: m.id })}
            className={clsx(
              'relative flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-bold transition-colors',
              mode === m.id ? 'bg-indigo-500/25 text-indigo-100' : 'text-slate-400 active:bg-white/10',
            )}
          >
            <m.icon className="size-5" />
            {m.label}
            {m.id === 'parking' && (
              <span data-testid="parking-free-badge" className="absolute left-1/2 top-0.5 ml-2.5 rounded-full bg-emerald-500/25 px-1.5 text-[10px] font-extrabold tabular-nums text-emerald-300">
                {freeSpots}
              </span>
            )}
          </button>
        ))}
      </div>
      <button type="button" data-testid="open-map" onClick={() => openMap({ unit: null })} className="my-1 flex min-w-0 flex-[0_0_16%] flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-bold text-slate-400 active:bg-white/10">
        <MapPinned className="size-5" />
        Карта
      </button>
    </nav>
  );
}

/** Фильтры отдельным листом: поверх шторки и сцены, внизу кнопка «Показать N». */
export function FilterSheet({ open, onClose, count }: { open: boolean; onClose: () => void; count: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) ref.current?.focus();
  }, [open]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40" data-testid="filter-sheet-root">
      <div className="absolute inset-0 bg-black/55" onClick={onClose} />
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Фильтры"
        data-testid="filter-sheet"
        className="glass absolute inset-x-0 bottom-0 mx-auto flex max-h-[92dvh] w-full max-w-xl flex-col rounded-t-3xl shadow-[0_-12px_40px_rgba(0,0,0,.45)] outline-none"
      >
        <div className="flex items-center justify-between px-4 pb-1 pt-3">
          <h2 className="text-lg font-extrabold text-white">Фильтры</h2>
          <button type="button" onClick={onClose} aria-label="Закрыть фильтры" data-testid="filter-close" className="grid size-11 place-items-center rounded-xl text-slate-300 active:bg-white/10">
            <X className="size-5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-3 pt-1" data-testid="filter-sheet-body">
          <Filters />
        </div>
        <div className="border-t border-white/10 px-4 pt-3" style={{ paddingBottom: 'calc(var(--sab) + 12px)' }}>
          <button type="button" onClick={onClose} data-testid="filter-apply" className="h-12 w-full rounded-xl bg-indigo-500 text-[15px] font-bold text-white shadow-lg shadow-indigo-500/25 active:bg-indigo-400">
            Показать: {count}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Первое касание по квартире в 3D, на этаже или кадре: план и цена; второе касание (или кнопка) открывает карточку. */
export function TapPreview({ bottom }: { bottom: string }) {
  const id = useShowcase((s) => s.previewId);
  const unit = useShowcase((s) => (id ? s.unitById.get(id) : undefined));
  const building = useShowcase((s) => s.buildings.find((b) => b.id === unit?.buildingId));
  const filters = useShowcase((s) => s.filters);
  const select = useShowcase((s) => s.select);
  const openPlan = useShowcase((s) => s.openParkingPlan);
  const clear = useShowcase((s) => s.clearPreview);
  if (!unit) return null;
  const spot = unit.category === 'parking' || unit.category === 'storage';
  const open = () => {
    select(unit.id);
    if (spot) openPlan(unit.floor, unit.id);
  };
  return (
    <div className="pointer-events-none fixed inset-x-0 z-30 flex justify-center px-3" style={{ bottom }} data-testid="tap-preview-wrap">
      <div className="glass pointer-events-auto flex w-full max-w-md gap-3 rounded-2xl p-2.5 shadow-2xl" data-testid="tap-preview" data-unit-id={unit.id} role="status">
        {!spot && (
          <div className="w-20 shrink-0 self-center">
            <PlanSVG unit={unit} finish={finishOfFilters(unit, filters)} />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate text-sm font-extrabold text-white">{unitKind(unit)}</div>
              <div className="truncate text-xs text-slate-400">
                {unitLabel(unit)} · {spot ? `уровень ${levelLabel(unit.floor)}` : `${building?.name ?? ''} · ${unit.floor} этаж`}
              </div>
            </div>
            <button type="button" onClick={clear} aria-label="Закрыть предпросмотр" data-testid="preview-close" className="-mr-1 -mt-1 grid size-11 shrink-0 place-items-center rounded-xl text-slate-400 active:bg-white/10">
              <X className="size-4" />
            </button>
          </div>
          <div className="mt-1 flex items-center gap-2">
            <span className="text-base font-extrabold tabular-nums text-white">{formatPriceShort(priceIn(unit, finishOfFilters(unit, filters)))}</span>
            <span className="text-xs font-semibold text-slate-300">{formatArea(unit.area)}</span>
            <StatusBadge status={unit.status} />
          </div>
          <button type="button" onClick={open} data-testid="preview-open" className="mt-2 h-11 w-full rounded-xl bg-indigo-500 text-[14px] font-bold text-white active:bg-indigo-400">
            Открыть карточку
          </button>
        </div>
      </div>
    </div>
  );
}

/** Адрес для «Поделиться»: публичный адрес сайта (в оболочке — VITE_PUBLIC_URL) и параметры выбора. */
function shareUrl(unit: Unit, complexId: string | null): string {
  const base = (import.meta.env.VITE_PUBLIC_URL as string | undefined) ?? `${location.origin}${import.meta.env.BASE_URL.startsWith('.') ? '/app/' : import.meta.env.BASE_URL}`;
  if (IS_DEMO) return `${location.origin}${location.pathname}#/?${new URLSearchParams({ ...(complexId ? { complex: complexId } : {}), unit: unit.id })}`;
  const q = new URLSearchParams({ ...(complexId ? { complex: complexId } : {}), unit: unit.id });
  return `${base.replace(/\/?$/, '/')}?${q}`;
}

/** Карточка объекта на весь экран: закрепляемая верхняя полоса («К списку», «Поделиться») и прокручиваемое содержимое. */
export function CardScreen({ unit, children, onBack }: { unit: Unit; children: React.ReactNode; onBack: () => void }) {
  const complexId = useShowcase((s) => s.complexId);
  const [done, setDone] = useState<string | null>(null);
  const share = async () => {
    const r = await shareLink(`${unitKind(unit)} · ${unitLabel(unit)}`, `${unitKind(unit)} ${formatArea(unit.area)}, ${formatPriceShort(unit.price)}`, shareUrl(unit, complexId));
    if (r === 'copied') {
      setDone('Ссылка скопирована');
      window.setTimeout(() => setDone(null), 2500);
    }
  };
  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-ink-900" data-testid="card-screen" role="dialog" aria-label="Карточка объекта">
      <div
        className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-ink-900/95 px-2 backdrop-blur"
        style={{ paddingTop: 'var(--sat)', paddingLeft: 'max(8px, var(--sal))', paddingRight: 'max(8px, var(--sar))' }}
      >
        <button type="button" onClick={onBack} data-testid="card-back" className="inline-flex h-12 items-center gap-1 rounded-xl pl-1 pr-3 text-[15px] font-bold text-indigo-200 active:bg-white/10">
          <ChevronLeft className="size-6" />
          К списку
        </button>
        <div className="min-w-0 flex-1 text-center text-xs font-semibold text-emerald-300" role="status" aria-live="polite">{done}</div>
        <button type="button" onClick={share} data-testid="card-share" aria-label="Поделиться" className="grid size-12 place-items-center rounded-xl text-slate-200 active:bg-white/10">
          <Share2 className="size-5" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain" data-testid="card-screen-body">
        <div className="mx-auto max-w-xl px-4 pt-4" style={{ paddingBottom: 'calc(var(--sab) + 28px)', paddingLeft: 'max(16px, var(--sal))', paddingRight: 'max(16px, var(--sar))' }}>{children}</div>
      </div>
    </div>
  );
}
