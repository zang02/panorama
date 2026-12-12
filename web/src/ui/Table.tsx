import clsx from 'clsx';
import type { HTMLAttributes, TdHTMLAttributes, ThHTMLAttributes } from 'react';

/** Таблица с горизонтальной прокруткой и залипающей шапкой. */
export function Table({ className, children, caption, ...rest }: HTMLAttributes<HTMLTableElement> & { caption?: string }) {
  return (
    <div className="overflow-auto rounded-2xl border border-white/10">
      <table className={clsx('w-full border-collapse text-left text-sm', className)} {...rest}>
        {caption && <caption className="sr-only">{caption}</caption>}
        {children}
      </table>
    </div>
  );
}

export const THead = ({ className, ...p }: HTMLAttributes<HTMLTableSectionElement>) => (
  <thead className={clsx('sticky top-0 z-10 bg-ink-800 text-xs uppercase tracking-wide text-slate-400', className)} {...p} />
);
export const TBody = (p: HTMLAttributes<HTMLTableSectionElement>) => <tbody className="divide-y divide-white/5" {...p} />;
export const Tr = ({ className, ...p }: HTMLAttributes<HTMLTableRowElement>) => (
  <tr className={clsx('hover:bg-white/[0.03] aria-selected:bg-indigo-500/10', className)} {...p} />
);
export const Th = ({ className, ...p }: ThHTMLAttributes<HTMLTableCellElement>) => (
  <th scope="col" className={clsx('whitespace-nowrap px-3 py-2.5 font-semibold', className)} {...p} />
);
export const Td = ({ className, ...p }: TdHTMLAttributes<HTMLTableCellElement>) => <td className={clsx('px-3 py-2 align-middle', className)} {...p} />;
