import clsx from 'clsx';
import { forwardRef, type SelectHTMLAttributes } from 'react';
import { CONTROL } from './Input';

export type Option<V extends string = string> = { value: V; label: string };

export type SelectProps = SelectHTMLAttributes<HTMLSelectElement> & {
  options: readonly Option[];
  /** Первый пункт с пустым значением, например «Все». */
  placeholder?: string;
};

/** Обычный select с общим оформлением (родной список — доступен с клавиатуры и на мобильных). */
export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select({ options, placeholder, className, ...rest }, ref) {
  return (
    <select ref={ref} className={clsx(CONTROL, 'h-10 pr-8', className)} {...rest}>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
});
