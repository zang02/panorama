/* Окно «3D-вид в отделке» (этап 11): макет квартиры в разрезе (ZHK3D.interior, общий с прототипом), собственный небольшой рендерер.
   Отделка — то же состояние, что в карточке и калькуляторе (finish/onFinish приходят из UnitCard). Закрытие освобождает память (dispose). */
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as THREE from 'three';
import clsx from 'clsx';
import { RotateCcw, RotateCw, X } from 'lucide-react';
import type { Building, FinishId, Unit } from '../../api/client';
import { FINISH_LABEL, FINISH_ORDER } from '../../lib/finish';
import { formatPriceShort, unitKind } from '../../lib/format';
import { interior, type InteriorViewer } from '../../lib/interior';
import { terraces } from '../../lib/terraces';
import { unitLabel } from '../../lib/numbering';
import { useLayer } from '../../ui/layers';
import { useIsMobile } from './common';

const FIXTURES = new Set(['bath', 'shower', 'toilet', 'sink']);
const DOOR_COLOR = '9a6a3c';
const CUT_COLOR = '23252b';

/** Что видно в сцене (для проверок и подписи): стены — по тёмному срезу, окна — группы kind=window, двери — по цвету створки, сантехника и мебель — по kind. */
function sceneStats(g: THREE.Group | null) {
  const s = { walls: 0, windows: 0, doors: 0, fixtures: 0, furniture: 0 };
  const furn = new Set(Object.keys(interior().FURNITURE ?? {}));
  g?.traverse((o) => {
    const k = String(o.userData?.kind ?? '');
    if (k === 'window') s.windows++;
    else if (FIXTURES.has(k)) s.fixtures++;
    else if (furn.has(k)) s.furniture++;
    const m = (o as THREE.Mesh).isMesh ? ((o as THREE.Mesh).material as THREE.MeshStandardMaterial) : null;
    if (m && !Array.isArray(m) && m.color) {
      const hex = m.color.getHexString();
      if (hex === DOOR_COLOR) s.doors++;
    }
    if ((o as THREE.Mesh).isMesh && Array.isArray((o as THREE.Mesh).material) && ((o as THREE.Mesh).material as THREE.MeshStandardMaterial[]).some((m) => m.color?.getHexString() === CUT_COLOR)) s.walls++;
  });
  return s;
}

export default function InteriorView({ unit, building, finish, onFinish, onClose }: { unit: Unit; building: Building | undefined; finish: FinishId | null; onFinish: (f: FinishId) => void; onClose: () => void }) {
  const mobile = useIsMobile();
  const root = useRef<HTMLDivElement>(null);
  const mount = useRef<HTMLDivElement>(null);
  const vw = useRef<InteriorViewer | null>(null);
  const [furniture, setFurniture] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [stats, setStats] = useState({ walls: 0, windows: 0, doors: 0, fixtures: 0, furniture: 0 });
  const offered = useMemo(() => FINISH_ORDER.filter((f) => unit.finishPrices?.[f] != null), [unit.finishPrices]);
  const apartment = unit.category === 'apartment';
  const buildFinish: string = apartment ? (finish ?? offered[0] ?? 'turnkey') : 'rough';
  const first = useRef({ finish: buildFinish, furniture });
  useLayer(true, onClose, root);

  // окно просмотра общего модуля: рендерер, камера сверху-сбоку, поворот, зум с ограничениями; закрытие — dispose
  useEffect(() => {
    const el = mount.current;
    if (!el) return;
    let v: InteriorViewer;
    try {
      v = interior().viewer(el, { unit, building, finish: first.current.finish, furniture: first.current.furniture, background: false, onChange: (x) => setStats(sceneStats(x.group)) });
    } catch (e) {
      setErr(`Не удалось запустить 3D-вид: ${(e as Error).message}`);
      return;
    }
    vw.current = v;
    (window as unknown as { __interior?: unknown }).__interior = v;
    return () => {
      v.dispose();
      vw.current = null;
      delete (window as unknown as { __interior?: unknown }).__interior;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unit.id]);

  // отделка и мебель — пересборка геометрии, камера и поворот сохраняются
  useEffect(() => {
    vw.current?.set({ finish: buildFinish, furniture });
  }, [buildFinish, furniture]);

  const rotate = (dir: 1 | -1) => vw.current?.rotate(dir);

  const price = finish && unit.finishPrices?.[finish] != null ? unit.finishPrices[finish]! : unit.price;
  const btn = 'grid size-11 place-items-center rounded-xl bg-white/10 text-white hover:bg-white/15 active:bg-white/20';

  return createPortal(
    <div className={clsx('fixed inset-0 z-[60] flex bg-black/65', mobile ? '' : 'items-center justify-center p-6')} onMouseDown={(e) => !mobile && e.target === e.currentTarget && onClose()} data-testid="interior-overlay">
      <div
        ref={root} role="dialog" aria-modal="true" aria-label="3D-вид в отделке" tabIndex={-1}
        data-testid="interior-view" data-finish={buildFinish ?? ''} data-furniture={furniture ? '1' : '0'} data-layout={mobile ? 'mobile' : 'desktop'}
        data-walls={stats.walls} data-windows={stats.windows} data-doors={stats.doors} data-fixtures={stats.fixtures} data-furniture-count={stats.furniture}
        className={clsx('flex flex-col overflow-hidden bg-ink-900 text-slate-100 shadow-2xl shadow-black/60 ring-1 ring-white/10', mobile ? 'size-full' : 'h-[min(720px,100%)] w-[min(1100px,100%)] rounded-2xl')}
        style={mobile ? { paddingTop: 'var(--sat, 0px)', paddingBottom: 'var(--sab, 0px)' } : undefined}
      >
        <header className="flex items-center gap-3 border-b border-white/10 px-4 py-2.5">
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-semibold uppercase tracking-wide text-slate-400" data-testid="interior-title">{unitLabel(unit)}{building ? ` · ${building.name}` : ''}</div>
            <div className="truncate text-base font-extrabold text-white">{apartment ? `3D-вид в отделке · ${unitKind(unit)}${unit.terrace ? ` · ${terraces().SHORT[unit.terrace.kind].toLowerCase()}` : ''}` : 'Пустой зал · коммерческое помещение'}</div>
          </div>
          {apartment && <div className="hidden text-right sm:block"><div className="text-[11px] text-slate-400">Цена в выбранной отделке</div><div className="text-lg font-extrabold tabular-nums text-white" data-testid="interior-price">{formatPriceShort(price)}</div></div>}
          <button type="button" onClick={onClose} aria-label="Закрыть 3D-вид" data-testid="interior-close" className={btn}><X className="size-5" /></button>
        </header>

        <div className="relative min-h-0 flex-1" style={{ background: 'linear-gradient(160deg,#f3f6fa,#cdd7e3)' }}>
          <div ref={mount} className="absolute inset-0" data-testid="interior-stage" />
          {err && <div className="absolute inset-0 grid place-items-center p-6 text-center text-sm font-semibold text-slate-700" role="alert" data-testid="interior-error">{err}</div>}
          <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center">
            <div className="pointer-events-auto flex gap-1.5 rounded-2xl bg-ink-900/85 p-1.5 shadow-lg ring-1 ring-white/10 backdrop-blur">
              <button type="button" onClick={() => rotate(-1)} aria-label="Повернуть влево на 90°" data-testid="interior-rot-left" className={btn}><RotateCcw className="size-5" /></button>
              <button type="button" onClick={() => rotate(1)} aria-label="Повернуть вправо на 90°" data-testid="interior-rot-right" className={btn}><RotateCw className="size-5" /></button>
            </div>
          </div>
        </div>

        <footer className="flex flex-wrap items-center gap-3 border-t border-white/10 px-4 py-3">
          {apartment && offered.length > 0 && (
            offered.length === 1 ? (
              <div className="rounded-xl bg-ink-950/60 px-3 py-2 ring-1 ring-white/5" data-testid="interior-finish-single" data-finish={offered[0]}>
                <span className="text-[13px] text-slate-400">Отделка: </span><span className="text-[14px] font-bold text-white">{offered[0] === 'turnkey' ? 'чистовая' : offered[0] === 'whitebox' ? 'предчистовая' : 'черновая'}</span>
                <span className="ml-2 text-[12px] tabular-nums text-slate-400">{formatPriceShort(unit.finishPrices![offered[0]]!)}</span>
              </div>
            ) : (
              <div role="radiogroup" aria-label="Отделка" className="grid min-w-0 basis-full gap-1 rounded-xl bg-ink-950/60 p-1 ring-1 ring-white/5 sm:max-w-xl sm:flex-1 sm:basis-0" style={{ gridTemplateColumns: `repeat(${offered.length}, minmax(0, 1fr))` }} data-testid="interior-finishes">
                {offered.map((f) => (
                  <button key={f} type="button" role="radio" aria-checked={buildFinish === f} data-testid={`interior-finish-${f}`} onClick={() => onFinish(f)}
                    className={clsx('min-h-11 min-w-0 rounded-lg px-1 py-1.5 text-center sm:px-2 transition-colors', buildFinish === f ? 'bg-indigo-500 text-white shadow' : 'text-slate-300 hover:bg-white/5')}>
                    <span className="block text-[13px] font-bold">{FINISH_LABEL[f]}</span>
                    <span className="block whitespace-nowrap text-[11px] tabular-nums opacity-80" data-testid={`interior-price-${f}`}>{formatPriceShort(unit.finishPrices![f]!)}</span>
                  </button>
                ))}
              </div>
            )
          )}
          {!(apartment && buildFinish === 'rough') && <label className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl bg-ink-950/60 px-3 text-[14px] font-semibold text-slate-100 ring-1 ring-white/5">
            <input type="checkbox" checked={furniture} onChange={(e) => setFurniture(e.target.checked)} data-testid="interior-furniture" className="size-5 accent-indigo-400" />
            С мебелью
          </label>}
          {apartment && buildFinish === 'rough' && <span className="text-[13px] text-slate-400" data-testid="interior-rough-note">Только несущие стены, окна и входная дверь</span>}
          <span className="ml-auto hidden text-xs text-slate-500 md:block">Тяните — вращение, колесо или щипок — масштаб</span>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
