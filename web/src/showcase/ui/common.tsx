/* Мелкие общие элементы интерфейса витрины. */
import { useEffect, useState } from 'react';
import clsx from 'clsx';
import type { UnitStatus } from '../../lib/status';
import { STATUS } from '../../lib/status';

export function useMediaQuery(q: string): boolean {
  const [m, setM] = useState(() => (typeof window === 'undefined' ? false : window.matchMedia(q).matches));
  useEffect(() => {
    const mq = window.matchMedia(q);
    const on = () => setM(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [q]);
  return m;
}

/** Телефон и планшет: узкое окно либо низкое ландшафтное сенсорное (телефон на боку). Десктоп ≥1024 px остаётся прежним. */
export const useIsMobile = () => useMediaQuery('(max-width: 1023px), (max-height: 500px) and (pointer: coarse)');
/** Основной ввод — палец (подсказки без hover). */
export const useIsTouch = () => useMediaQuery('(pointer: coarse)');

export function StatusDot({ status, className }: { status: UnitStatus; className?: string }) {
  return <span className={clsx('inline-block size-2.5 shrink-0 rounded-full', className)} style={{ background: STATUS[status].color }} />;
}

export function StatusBadge({ status }: { status: UnitStatus }) {
  const s = STATUS[status];
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold" style={{ background: `${s.color}22`, color: s.color }}>
      <StatusDot status={status} />
      {s.label}
    </span>
  );
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
  testId,
  dense,
}: {
  value: T;
  options: { value: T; label: React.ReactNode; title?: string }[];
  onChange: (v: T) => void;
  label: string;
  testId?: string;
  /** Узкие кнопки: для длинных рядов (категории). */
  dense?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label={label} data-testid={testId} className="flex rounded-xl bg-ink-950/60 p-0.5 ring-1 ring-white/5">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          title={o.title}
          onClick={() => onChange(o.value)}
          className={clsx(
            'min-h-8 min-w-0 flex-auto whitespace-nowrap rounded-[10px] font-semibold transition-colors',
            dense ? 'px-1 text-[12px]' : 'px-2 text-[13px]',
            value === o.value ? 'bg-indigo-500 text-white shadow' : 'text-slate-400 hover:text-slate-100',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function IconButton({ label, onClick, children, className, testId, disabled }: { label: string; onClick?: () => void; children: React.ReactNode; className?: string; testId?: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      data-testid={testId}
      disabled={disabled}
      onClick={onClick}
      className={clsx(
        'grid size-10 shrink-0 place-items-center rounded-xl text-slate-200 transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-indigo-400 disabled:opacity-40',
        className,
      )}
    >
      {children}
    </button>
  );
}
