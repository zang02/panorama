/* Нижняя шторка для мобильного: три положения (свёрнута, половина, на весь экран), перетаскивание за ручку. */
import { useEffect, useRef, useState } from 'react';
import clsx from 'clsx';

export type SheetState = 'peek' | 'half' | 'full';

export function sheetHeight(state: SheetState, vh: number): number {
  return state === 'peek' ? 136 : state === 'half' ? Math.round(vh * 0.52) : Math.round(vh * 0.92);
}

export function Sheet({ state, onState, onHeight, header, children }: { state: SheetState; onState: (s: SheetState) => void; onHeight?: (h: number) => void; header: React.ReactNode; children: React.ReactNode }) {
  const [vh, setVh] = useState(() => window.innerHeight);
  const [live, setLive] = useState<number | null>(null);
  const drag = useRef<{ y: number; h: number } | null>(null);
  useEffect(() => {
    const on = () => setVh(window.innerHeight);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  const h = live ?? sheetHeight(state, vh);
  useEffect(() => onHeight?.(h), [h, onHeight]);

  const snap = (height: number) => {
    const opts: SheetState[] = ['peek', 'half', 'full'];
    onState(opts.reduce((best, s) => (Math.abs(sheetHeight(s, vh) - height) < Math.abs(sheetHeight(best, vh) - height) ? s : best), 'peek' as SheetState));
  };
  return (
    <section
      className={clsx('glass fixed inset-x-0 bottom-0 z-20 flex flex-col rounded-t-3xl shadow-[0_-12px_40px_rgba(0,0,0,.35)]', live === null && 'transition-[height] duration-300')}
      style={{ height: h }}
      data-testid="sheet"
      data-state={state}
    >
      <div
        className="shrink-0 touch-none px-4 pb-1 pt-2"
        onPointerDown={(e) => {
          drag.current = { y: e.clientY, h };
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          setLive(Math.max(sheetHeight('peek', vh), Math.min(sheetHeight('full', vh), d.h + d.y - e.clientY)));
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          drag.current = null;
          if (d && Math.abs(e.clientY - d.y) < 6) onState(state === 'peek' ? 'half' : state === 'half' ? 'full' : 'peek');
          else if (d) snap(live ?? h);
          setLive(null);
        }}
        data-testid="sheet-handle"
        role="button"
        aria-label="Потяните, чтобы раскрыть список"
      >
        <div className="mx-auto mb-2 h-1.5 w-11 rounded-full bg-white/25" />
        {header}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6">{children}</div>
    </section>
  );
}
