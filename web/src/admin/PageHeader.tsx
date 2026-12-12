import type { ReactNode } from 'react';
import { EmptyState, Spinner } from '../ui';
import { useComplex, useSelectedComplex } from './api';

export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-center gap-3">
      <h1 className="mr-auto text-2xl font-extrabold">{title}</h1>
      {children}
    </div>
  );
}

/** Раздел, которому нужен выбранный ЖК: пока он не загружен, показывает ожидание или подсказку. */
export function WithComplex({ children }: { children: (c: NonNullable<ReturnType<typeof useComplex>['data']>) => ReactNode }) {
  const id = useSelectedComplex((s) => s.id);
  const q = useComplex(id);
  if (!id) return <EmptyState title="ЖК не выбран" text="Создайте ЖК в разделе «ЖК» или выберите его в шапке." />;
  if (q.isLoading || !q.data) return <Spinner showLabel />;
  return <>{children(q.data)}</>;
}
