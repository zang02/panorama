import clsx from 'clsx';

const SIZE = { sm: 'size-4', md: 'size-5', lg: 'size-8' } as const;

/** Вращающееся кольцо без семантики — для кнопок и других мест, где состояние уже озвучено. */
export function SpinnerIcon({ className }: { className?: string }) {
  return (
    <svg className={clsx('shrink-0 animate-spin', className)} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export type SpinnerProps = {
  size?: keyof typeof SIZE;
  /** Текст для скринридера; видимым становится при showLabel. */
  label?: string;
  showLabel?: boolean;
  className?: string;
};

/** Индикатор загрузки с role="status". */
export function Spinner({ size = 'md', label = 'Загрузка…', showLabel = false, className }: SpinnerProps) {
  return (
    <span role="status" className={clsx('inline-flex items-center gap-2.5 text-slate-400', className)}>
      <SpinnerIcon className={clsx(SIZE[size], 'text-indigo-400')} />
      <span className={showLabel ? 'text-sm' : 'sr-only'}>{label}</span>
    </span>
  );
}
