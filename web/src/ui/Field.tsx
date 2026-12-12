import clsx from 'clsx';
import { cloneElement, useId, type ReactElement, type ReactNode } from 'react';

export type FieldProps = {
  label: string;
  error?: string | null;
  hint?: ReactNode;
  className?: string;
  /** Один элемент управления: получает id, aria-invalid и aria-describedby. */
  children: ReactElement<{ id?: string; 'aria-invalid'?: boolean; 'aria-describedby'?: string }>;
};

/** Подпись, поле и сообщение об ошибке; связывает их для скринридера. */
export function Field({ label, error, hint, className, children }: FieldProps) {
  const id = useId();
  const msgId = `${id}-msg`;
  const hasMsg = Boolean(error || hint);
  return (
    <div className={clsx('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-xs font-semibold tracking-wide text-slate-400">
        {label}
      </label>
      {cloneElement(children, { id, 'aria-invalid': error ? true : undefined, 'aria-describedby': hasMsg ? msgId : undefined })}
      {hasMsg && (
        <p id={msgId} role={error ? 'alert' : undefined} className={clsx('text-xs', error ? 'text-rose-400' : 'text-slate-500')}>
          {error ?? hint}
        </p>
      )}
    </div>
  );
}
