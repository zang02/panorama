import clsx from 'clsx';
import { X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { focusableIn, useLayer, useRestoreFocus, useScrollLock } from './layers';

export type ModalProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** Кнопки внизу окна. */
  footer?: ReactNode;
  /** modal — по центру, drawer — шторка справа. */
  variant?: 'modal' | 'drawer';
  width?: 'sm' | 'md' | 'lg';
};

const WIDTH = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl' } as const;

/** Модальное окно или шторка: Esc закрывает, Tab не уходит за окно, фокус возвращается на кнопку-источник. */
export function Modal({ open, onClose, title, children, footer, variant = 'modal', width = 'md' }: ModalProps) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  useLayer(open, onClose, panel);
  useScrollLock(open);
  useRestoreFocus(open);
  // При открытии фокус — на первое поле окна, иначе на само окно
  useEffect(() => {
    if (!open) return;
    const first = body.current ? focusableIn(body.current)[0] : undefined;
    (first ?? panel.current)?.focus();
  }, [open]);
  if (!open) return null;
  const drawer = variant === 'drawer';
  return createPortal(
    <div className={clsx('fixed inset-0 z-50 flex bg-black/60', drawer ? 'justify-end' : 'items-center justify-center p-4')} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        tabIndex={-1}
        className={clsx(
          'flex max-h-full w-full flex-col border border-white/10 bg-ink-850 shadow-2xl shadow-black/50',
          drawer ? 'h-full max-w-md rounded-l-2xl' : clsx('rounded-2xl', WIDTH[width]),
        )}
      >
        <header className="flex items-center justify-between gap-4 border-b border-white/10 px-5 py-3.5">
          <h2 id={id} className="text-lg font-extrabold">
            {title}
          </h2>
          <button
            type="button"
            aria-label="Закрыть"
            onClick={onClose}
            className="grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-indigo-400"
          >
            <X className="size-4" />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4" ref={body}>
          {children}
        </div>
        {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-white/10 px-5 py-3.5">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}
