/* Загрузка данных витрины (TanStack Query): ЖК, объекты, ипотечные программы, рендер-задачи, каталоги моделей. */
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, unwrap, type Complex, type ComplexSummary, type EnvCatalog, type FinishCatalog, type MortgageProgram, type RenderJob, type Unit } from '../api/client';
import type { ModelCatalog } from './store';
import type { FinanceCatalog } from '../lib/finance';
import { serverUrl } from '../lib/base';

export const useComplexes = () =>
  useQuery({ queryKey: ['complexes'], queryFn: async (): Promise<ComplexSummary[]> => unwrap(await api.GET('/complexes')) });

export const useComplex = (id: string | null) =>
  useQuery({
    queryKey: ['complex', id],
    enabled: !!id,
    queryFn: async () => unwrap(await api.GET('/complexes/{complexId}', { params: { path: { complexId: id! } } })),
  });

/** Все объекты ЖК постранично (limit 500 — максимум контракта). Фильтрация — на клиенте, для синхронности с 3D. */
export const useAllUnits = (id: string | null) =>
  useQuery({
    queryKey: ['units', id],
    enabled: !!id,
    queryFn: async (): Promise<Unit[]> => {
      const out: Unit[] = [];
      for (let offset = 0; ; offset += 500) {
        const page = unwrap(
          await api.GET('/complexes/{complexId}/units', { params: { path: { complexId: id! }, query: { limit: 500, offset } } }),
        );
        out.push(...page.items);
        if (out.length >= page.total || page.items.length === 0) break;
      }
      return out;
    },
  });

export const useMortgagePrograms = () =>
  useQuery({
    queryKey: ['mortgage'],
    staleTime: 600_000,
    queryFn: async (): Promise<MortgageProgram[]> => unwrap(await api.GET('/mortgage/programs')),
  });

export const useRenderJobs = (id: string | null) =>
  useQuery({
    queryKey: ['render-jobs', id],
    enabled: !!id,
    retry: false,
    queryFn: async (): Promise<RenderJob[]> =>
      unwrap(await api.GET('/complexes/{complexId}/render-jobs', { params: { path: { complexId: id! } } })),
  });

/** Каталог набора моделей: /static/models/<набор>/catalog.json. */
export async function fetchCatalog(set: string): Promise<ModelCatalog | null> {
  try {
    const r = await fetch(serverUrl(`/static/models/${set}/catalog.json`));
    return r.ok ? ((await r.json()) as ModelCatalog) : null;
  } catch {
    return null;
  }
}

/** Ключ модели «набор/модель» → адрес GLB. */
export const modelUrl = (key: string) => serverUrl(`/static/models/${key}.glb`);

export const useEnvCatalog = () =>
  useQuery({ queryKey: ['env-catalog'], staleTime: 600_000, queryFn: async (): Promise<EnvCatalog> => unwrap(await api.GET('/env-catalog')) });

export const useFinishCatalog = () =>
  useQuery({ queryKey: ['finishes'], staleTime: 600_000, queryFn: async (): Promise<FinishCatalog> => unwrap(await api.GET('/finishes')) });

/** Соседние ЖК района активного ЖК (одинаковый district): объекты и корпуса без квартир, для контекста в сцене. */
export const useNeighbors = (id: string | null) => {
  const complexes = useComplexes();
  const me = complexes.data?.find((c) => c.id === id);
  const ids = useMemo(() => (me?.district ? (complexes.data ?? []).filter((c) => c.district === me.district && c.id !== me.id).map((c) => c.id).sort() : []), [complexes.data, me?.district, me?.id]);
  return useQuery({
    queryKey: ['neighbors', ids.join(',')],
    enabled: !!me,
    staleTime: 300_000,
    queryFn: async (): Promise<Complex[]> => Promise.all(ids.map(async (cid) => unwrap(await api.GET('/complexes/{complexId}', { params: { path: { complexId: cid } } })))),
  });
};

/** v1.9: каталог способов покупки и ипотеки (банки, программы с сетками, квоты, рассрочка, скидка). */
export const useFinanceCatalog = () =>
  useQuery({ queryKey: ['finance'], staleTime: 120_000, queryFn: async (): Promise<FinanceCatalog> => unwrap(await api.GET('/finance')) });
