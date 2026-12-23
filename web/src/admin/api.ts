/* Запросы админки: обёртки над типизированным клиентом с разбором ошибок формата контракта { error: { code, message } }. */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { api, API_BASE, ApiError, type AssetKind, type Asset } from '../api/client';
import { useAuth } from '../auth/store';

/** Достаёт данные или бросает ApiError с сообщением сервера (в формате контракта и в запасном виде). */
export function ok<T>(r: { data?: T; error?: unknown; response: Response }): T {
  if (r.response.ok && r.error === undefined) return r.data as T;
  const body = (r.error ?? {}) as { error?: { code?: string; message?: string }; code?: string; message?: string };
  const e = body.error ?? body;
  throw new ApiError(r.response.status, e.code ?? 'error', e.message ?? (r.response.statusText || 'Ошибка запроса'));
}

/** Сообщение об ошибке для людей; 501 рендера и 403 — со своими пояснениями. */
export function errorText(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 403) return 'Недостаточно прав для этого действия';
    if (e.status === 501) return 'Сервер рендера не подключён';
    return e.message;
  }
  return e instanceof Error ? e.message : 'Что-то пошло не так';
}

/** Выбранный ЖК — общий для всех разделов, запоминается между сеансами. */
export const useSelectedComplex = create<{ id: string | null; set: (id: string | null) => void }>()(
  persist((set) => ({ id: null, set: (id) => set({ id }) }), { name: 'zhk-admin-complex' }),
);

export const keys = {
  complexes: ['complexes'] as const,
  complex: (id: string) => ['complex', id] as const,
  units: (id: string) => ['units', id] as const,
  assets: (id: string) => ['assets', id] as const,
  jobs: (id: string) => ['jobs', id] as const,
  leads: ['leads'] as const,
  audit: ['audit'] as const,
  mortgage: ['mortgage'] as const,
  finance: ['finance'] as const,
};

/** После правки геометрии обновляем всё, что от неё зависит. */
export function useInvalidateComplex() {
  const qc = useQueryClient();
  return (id: string) =>
    Promise.all([
      qc.invalidateQueries({ queryKey: keys.complexes }),
      qc.invalidateQueries({ queryKey: keys.complex(id) }),
      qc.invalidateQueries({ queryKey: keys.units(id) }),
      qc.invalidateQueries({ queryKey: keys.audit }),
    ]);
}

export const useComplexes = () => useQuery({ queryKey: keys.complexes, queryFn: async () => ok(await api.GET('/complexes')) });

export const useComplex = (id: string | null) =>
  useQuery({
    queryKey: keys.complex(id ?? ''),
    enabled: !!id,
    queryFn: async () => ok(await api.GET('/complexes/{complexId}', { params: { path: { complexId: id! } } })),
  });

export const useMortgagePrograms = () =>
  useQuery({ queryKey: keys.mortgage, staleTime: Infinity, queryFn: async () => ok(await api.GET('/mortgage/programs')) });

/** v1.9: каталог способов покупки и ипотеки (общий для витрины и админки). */
export const useFinance = () =>
  useQuery({ queryKey: keys.finance, staleTime: 30_000, queryFn: async () => ok(await api.GET('/finance')) as import('../lib/finance').FinanceCatalog });

export const useAssets = (id: string | null) =>
  useQuery({
    queryKey: keys.assets(id ?? ''),
    enabled: !!id,
    queryFn: async () => ok(await api.GET('/complexes/{complexId}/assets', { params: { path: { complexId: id! } } })),
  });

/** Загрузка файла (multipart): клиент openapi-fetch не умеет формы, поэтому fetch напрямую. */
export async function uploadAsset(complexId: string, kind: AssetKind, file: File): Promise<Asset> {
  const form = new FormData();
  form.append('kind', kind);
  form.append('file', file);
  const token = useAuth.getState().token;
  const res = await fetch(`${API_BASE}/complexes/${complexId}/assets`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: form,
  });
  const body = await res.json().catch(() => ({}));
  if (res.status === 401) useAuth.getState().logout();
  if (res.status === 413) throw new ApiError(413, 'too_large', 'Файл слишком большой для этого типа');
  if (res.status === 415) throw new ApiError(415, 'unsupported_type', 'Тип файла не подходит: проверьте расширение и вид (рендер, модель, панорама, CSS)');
  if (!res.ok) throw new ApiError(res.status, body?.error?.code ?? 'error', body?.error?.message ?? 'Не удалось загрузить файл');
  return body as Asset;
}

/** Скачивание данных как файла в браузере. */
export function downloadFile(name: string, content: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export const useFinishes = () =>
  useQuery({ queryKey: ['finishes'], staleTime: Infinity, queryFn: async () => ok(await api.GET('/finishes')) });

export const useEnvCatalog = () =>
  useQuery({ queryKey: ['env-catalog'], staleTime: Infinity, queryFn: async () => ok(await api.GET('/env-catalog')) });

export { formatPriceShort as mln } from '../lib/format';
/** Доплата за м² в млн ₸ → «+35 тыс. ₸/м²». */
export const perSqm = (v: number) => `${v > 0 ? '+' : ''}${new Intl.NumberFormat('ru-RU').format(Math.round(v * 1000))} тыс. ₸/м²`;

export const FINISH_SHORT: Record<string, string> = { rough: 'Черновая', whitebox: 'Предчистовая', turnkey: 'Чистовая' };
