/* Типизированный клиент API по contract/openapi.yaml (типы: npm run gen:api).
   Работает с любым бэкендом контракта: S2 (Python) или S3 (TypeScript), одинаковые пути /api/v1. */
import createClient, { type Middleware } from 'openapi-fetch';
import type { components, paths } from './schema';
import { useAuth } from '../auth/store';
import { SERVER_ORIGIN } from '../lib/base';

export type Schemas = components['schemas'];
export type ComplexSummary = Schemas['ComplexSummary'];
export type Complex = Schemas['Complex'];
export type ComplexInput = Schemas['ComplexInput'];
export type Geo = Schemas['Geo'];
export type Building = Schemas['Building'];
export type BuildingInput = Schemas['BuildingInput'];
export type Unit = Schemas['Unit'];
export type UnitInput = Schemas['UnitInput'];
export type UnitPage = Schemas['UnitPage'];
export type EnvObject = Schemas['EnvObject'];
export type EnvInput = Schemas['EnvInput'];
export type EnvType = Schemas['EnvType'];
export type MortgageProgram = Schemas['MortgageProgram'];
export type FinishId = Schemas['FinishId'];
export type FinishCatalog = Schemas['FinishCatalog'];
export type EnvCatalog = Schemas['EnvCatalog'];
export type ParkingGeometry = Schemas['ParkingGeometry'];
export type BuildingGeometry = Schemas['BuildingGeometry'];
export type LeadInput = Schemas['LeadInput'];
export type Lead = Schemas['Lead'];
export type Asset = Schemas['Asset'];
export type AssetKind = Schemas['AssetKind'];
export type RenderJob = Schemas['RenderJob'];
export type RenderJobInput = Schemas['RenderJobInput'];
export type AuditEntry = Schemas['AuditEntry'];
export type ComplexExport = Schemas['ComplexExport'];
export type User = Schemas['User'];

export const API_BASE = `${SERVER_ORIGIN}/api/v1`;

/** Ошибка API в формате Error контракта: { code, message } */
export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const authMiddleware: Middleware = {
  onRequest({ request }) {
    const token = useAuth.getState().token;
    if (token && !request.headers.has('Authorization')) request.headers.set('Authorization', `Bearer ${token}`);
    return request;
  },
  onResponse({ response }) {
    // Токен истёк или отозван — выходим, чтобы админка показала вход
    if (response.status === 401 && useAuth.getState().token) useAuth.getState().logout();
    return response;
  },
};

export const api = createClient<paths>({ baseUrl: API_BASE, fetch: (r) => globalThis.fetch(r) });
api.use(authMiddleware);

/** Достаёт data из ответа openapi-fetch или бросает ApiError с сообщением сервера. */
export function unwrap<T>(r: { data?: T; error?: unknown; response: Response }): T {
  if (r.error !== undefined || !r.response.ok) {
    // Контракт: { error: { code, message, details? } }
    const body = (r.error ?? {}) as { error?: { code?: string; message?: string } };
    const e = body.error ?? {};
    throw new ApiError(r.response.status, e.code ?? 'error', e.message ?? (r.response.statusText || 'Ошибка запроса'));
  }
  return r.data as T;
}

/** Абсолютный URL ассета/манифеста: сервер отдаёт абсолютные, но поддерживаем и путь от корня. */
export const absUrl = (url: string) => (/^https?:\/\//.test(url) ? url : new URL(url, SERVER_ORIGIN || window.location.origin).toString());
