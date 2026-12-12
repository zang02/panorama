import clsx from 'clsx';
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';

type Tone = 'info' | 'success' | 'error';
type ToastItem = { id: number; tone: Tone; text: string };
type Toasts = { show: (text: string, tone?: Tone) => void; error: (e: unknown) => void };

const Ctx = createContext<Toasts | null>(null);

const TONE: Record<Tone, string> = {
  info: 'border-white/15',
  success: 'border-emerald-500/50',
  error: 'border-rose-500/60',
};

/** Провайдер уведомлений; ошибки читаются скринридером сразу (role=alert), остальное — вежливо (role=status). */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const seq = useRef(0);
  const show = useCallback((text: string, tone: Tone = 'success') => {
    const id = ++seq.current;
    setItems((l) => [...l.slice(-3), { id, tone, text }]);
    window.setTimeout(() => setItems((l) => l.filter((t) => t.id !== id)), tone === 'error' ? 8000 : 4000);
  }, []);
  const api = useMemo<Toasts>(
    () => ({ show, error: (e) => show(e instanceof Error ? e.message : 'Что-то пошло не так', 'error') }),
    [show],
  );
  return (
    <Ctx.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed right-4 bottom-4 z-[80] flex w-80 flex-col gap-2">
        {items.map((t) => (
          <div
            key={t.id}
            role={t.tone === 'error' ? 'alert' : 'status'}
            className={clsx('pointer-events-auto rounded-xl border bg-ink-850 px-4 py-3 text-sm shadow-xl shadow-black/40', TONE[t.tone])}
          >
            {t.text}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export function useToast(): Toasts {
  const v = useContext(Ctx);
  if (!v) throw new Error('useToast вне ToastProvider');
  return v;
}
