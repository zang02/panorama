import clsx from 'clsx';
import type { ReactNode } from 'react';
import { STATUS, type UnitStatus } from '../lib/status';

const TONE = {
  neutral: 'bg-white/8 text-slate-300',
  info: 'bg-indigo-500/15 text-indigo-300',
  warn: 'bg-amber-500/15 text-amber-300',
  danger: 'bg-rose-500/15 text-rose-300',
  ok: 'bg-emerald-500/15 text-emerald-300',
} as const;

export function Badge({ tone = 'neutral', children, className }: { tone?: keyof typeof TONE; children: ReactNode; className?: string }) {
  return <span className={clsx('inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold', TONE[tone], className)}>{children}</span>;
}

/** Статус квартиры: цветная точка и подпись (цвет не единственный носитель смысла). */
export function StatusBadge({ status }: { status: UnitStatus }) {
  const s = STATUS[status];
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-200">
      <span className="size-2 rounded-full" style={{ background: s.color }} aria-hidden="true" />
      {s.label}
    </span>
  );
}
