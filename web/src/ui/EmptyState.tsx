import type { ReactNode } from 'react';

export function EmptyState({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-white/10 px-6 py-12 text-center">
      <p className="text-base font-bold text-slate-200">{title}</p>
      {text && <p className="max-w-md text-sm text-slate-400">{text}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}
