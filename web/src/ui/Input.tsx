import clsx from 'clsx';
import { forwardRef, useEffect, useState, type InputHTMLAttributes, type TextareaHTMLAttributes } from 'react';

export const CONTROL =
  'w-full rounded-xl border border-white/10 bg-ink-900 px-3 text-sm text-slate-100 placeholder:text-slate-500 ' +
  'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-indigo-400 ' +
  'aria-[invalid=true]:border-rose-500 disabled:cursor-not-allowed disabled:opacity-50';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} className={clsx(CONTROL, 'h-10', className)} {...rest} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea(
  { className, ...rest },
  ref,
) {
  return <textarea ref={ref} className={clsx(CONTROL, 'min-h-24 py-2 font-mono', className)} {...rest} />;
});

export type NumberInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> & {
  /** null — поле пустое. */
  value: number | null;
  onChange: (value: number | null) => void;
};

/**
 * Числовое поле: хранит текст, пока человек печатает («-», «1,»), и отдаёт наружу число или null.
 * Принимает запятую как десятичный разделитель.
 */
export function NumberInput({ value, onChange, className, ...rest }: NumberInputProps) {
  const [text, setText] = useState(value === null ? '' : String(value));
  // Внешнее значение изменилось не из-за ввода — обновляем текст
  useEffect(() => {
    setText((t) => (Number(t.replace(',', '.')) === value || (t.trim() === '' && value === null) ? t : value === null ? '' : String(value)));
  }, [value]);
  return (
    <input
      inputMode="decimal"
      className={clsx(CONTROL, 'h-10 tabular-nums', className)}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        const s = e.target.value.trim().replace(',', '.');
        if (s === '') return onChange(null);
        const n = Number(s);
        onChange(Number.isFinite(n) ? n : null);
      }}
      {...rest}
    />
  );
}
