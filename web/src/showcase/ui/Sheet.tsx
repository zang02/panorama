/* Нижняя шторка для телефона и планшета: три положения (свёрнута, половина, на весь экран), перетаскивание за ручку.
   Стоит над нижней таб-панелью (высота --tab-h + безопасная зона --sab). */
import { useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { useMediaQuery } from './common';

export type SheetState = 'peek' | 'half' | 'full';

/** Высота таб-панели без безопасной зоны (px): держать в соответствии с --tab-h в styles.css. */
export const TAB_H = 56;

export function sheetHeight(state: SheetState, vh: number, short = false): number {
  const room = vh - (short ? 48 : TAB_H);
  return state === 'peek' ? (short ? 84 : 104) : state === 'half' ? Math.round(room * (short ? 0.62 : 0.56)) : Math.round(room - (short ? 8 : 64));
}

export function Sheet({ state, onState, onHeight, header, children }: { state: SheetState; onState: (s: SheetState) => void; onHeight?: (h: number) => void; header: React.ReactNode; children: React.ReactNode }) {
  const short = useMediaQuery('(max-height: 500px) and (pointer: coarse)');
  const [vh, setVh] = useState(() => window.innerHeight);
  const [live, setLive] = useState<number | null>(null);
  const drag = useRef<{ y: number; h: number } | null>(null);
  useEffect(() => {
    const on = () => setVh(window.innerHeight);
    window.addEventListener('resize', on);
    window.visualViewport?.addEventListener('resize', on);
    return () => {
      window.removeEventListener('resize', on);
      window.visualViewport?.removeEventListener('resize', on);
    };
  }, []);
  const h = live ?? sheetHeight(state, vh, short);
  useEffect(() => onHeight?.(h), [h, onHeight]);

  const snap = (height: number) => {
    const opts: SheetState[] = ['peek', 'half', 'full'];
    onState(opts.reduce((best, s) => (Math.abs(sheetHeight(s, vh, short) - height) < Math.abs(sheetHeight(best, vh, short) - height) ? s : best), 'peek' as SheetState));
  };
  return (
    <section
      className={clsx('glass fixed inset-x-0 z-20 flex flex-col rounded-t-3xl shadow-[0_-12px_40px_rgba(0,0,0,.35)]', live === null && 'transition-[height] duration-300')}
      style={{ height: h, bottom: 'calc(var(--tab-h) + var(--sab))', maxHeight: 'calc(100dvh - var(--tab-h) - var(--sab) - var(--sat) - 8px)' }}
      data-testid="sheet"
      data-state={state}
      aria-label="Список объектов"
    >
      <div
        className="shrink-0 touch-none select-none px-4 pb-1 pt-1"
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest('button:not([data-testid=sheet-handle])')) return; // кнопки в шапке — обычные касания
          drag.current = { y: e.clientY, h };
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          setLive(Math.max(sheetHeight('peek', vh, short), Math.min(sheetHeight('full', vh, short), d.h + d.y - e.clientY)));
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          drag.current = null;
          // короткое касание по ручке переключает положение, перетаскивание притягивается к ближайшему
          if (d && Math.abs(e.clientY - d.y) < 8) onState(state === 'peek' ? 'half' : state === 'half' ? 'full' : 'peek');
          else if (d) snap(live ?? h);
          setLive(null);
        }}
        onPointerCancel={() => {
          drag.current = null;
          setLive(null);
        }}
        data-testid="sheet-handle"
        role="button"
        aria-label="Потяните, чтобы раскрыть список"
      >
        <div className="mx-auto mb-1 grid h-5 w-24 place-items-center">
          <div className="h-1.5 w-11 rounded-full bg-white/25" />
        </div>
        {header}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4" data-testid="sheet-body">{children}</div>
    </section>
  );
}
