import clsx from 'clsx';
import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { SpinnerIcon } from './Spinner';

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md';
  /** Показывает кольцо загрузки и блокирует кнопку. */
  loading?: boolean;
};

const VARIANT = {
  primary: 'bg-indigo-600 text-white hover:bg-indigo-500',
  secondary: 'border border-white/10 bg-ink-800 text-slate-100 hover:bg-ink-700',
  ghost: 'text-slate-300 hover:bg-white/5 hover:text-white',
  danger: 'bg-rose-600 text-white hover:bg-rose-500',
} as const;

const SIZE = { sm: 'h-8 px-3 text-sm', md: 'h-10 px-4 text-sm' } as const;

/** Кнопка. type по умолчанию button, чтобы не отправлять формы случайно. */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', loading = false, disabled, className, children, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={clsx(
        'inline-flex shrink-0 items-center justify-center gap-2 rounded-xl font-semibold transition-colors',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-400',
        'disabled:cursor-not-allowed disabled:opacity-45',
        VARIANT[variant],
        SIZE[size],
        className,
      )}
      {...rest}
    >
      {loading && <SpinnerIcon className="size-4" />}
      {children}
    </button>
  );
});
