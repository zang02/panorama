import { cloneElement, useId, useLayoutEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

type Anchor = { x: number; top: number; bottom: number };

export type TooltipProps = {
  content: ReactNode;
  /** Один элемент-триггер: получает aria-describedby с текстом подсказки. */
  children: ReactElement<{ 'aria-describedby'?: string }>;
  side?: 'top' | 'bottom';
};

/**
 * Подсказка при наведении и фокусе. Рисуется в портале, поэтому не обрезается прокручиваемыми таблицами.
 * Текст всегда есть в DOM (визуально скрыт) — скринридер читает его как описание триггера.
 */
export function Tooltip({ content, children, side = 'top' }: TooltipProps) {
  const id = useId();
  const wrap = useRef<HTMLSpanElement>(null);
  const tip = useRef<HTMLSpanElement>(null);
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const [left, setLeft] = useState(0);

  const show = () => {
    const r = wrap.current?.getBoundingClientRect();
    if (r) setAnchor({ x: r.left + r.width / 2, top: r.top, bottom: r.bottom });
  };
  const hide = () => setAnchor(null);

  // Не даём подсказке вылезти за край окна
  useLayoutEffect(() => {
    if (!anchor || !tip.current) return;
    const w = tip.current.offsetWidth;
    setLeft(Math.min(Math.max(anchor.x - w / 2, 8), window.innerWidth - w - 8));
  }, [anchor]);

  return (
    <span ref={wrap} className="inline-flex" onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={hide}>
      {cloneElement(children, { 'aria-describedby': id })}
      <span id={id} className="sr-only">
        {content}
      </span>
      {anchor &&
        createPortal(
          <span
            ref={tip}
            aria-hidden="true"
            style={{ left, top: side === 'top' ? anchor.top - 8 : anchor.bottom + 8 }}
            className={
              'pointer-events-none fixed z-[90] max-w-72 rounded-lg border border-white/10 bg-ink-950 px-2.5 py-1.5 text-xs font-medium text-slate-200 shadow-xl shadow-black/40 ' +
              (side === 'top' ? '-translate-y-full' : '')
            }
          >
            {content}
          </span>,
          document.body,
        )}
    </span>
  );
}
