import { readFileSync } from 'node:fs';
import { randomBytes, createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import * as schema from './db/schema.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');

/** URL без завершающего «/»; пустая строка — не задан. */
const baseUrl = (v: string | undefined) => (v && v.trim() ? v.trim().replace(/\/+$/, '') : null);

/**
 * TRUST_PROXY: пусто/false — прокси не доверяем; true или * — доверяем любому;
 * иначе список адресов/подсетей через запятую (например 127.0.0.1,172.16.0.0/12).
 */
function trustProxy(v: string | undefined): boolean | string {
  const s = (v ?? '').trim();
  if (!s || s === 'false' || s === '0') return false;
  if (s === 'true' || s === '*') return true;
  return s;
}

export const config = {
  port: Number(process.env.PORT ?? 8003),
  host: process.env.HOST ?? '0.0.0.0',
  trustProxy: trustProxy(process.env.TRUST_PROXY),
  /** Внешний адрес сайта для абсолютных URL файлов; без него — адрес из запроса. */
  publicUrl: baseUrl(process.env.PUBLIC_URL),
  /** Сервис рендера (contract/renderer-api.md); без него POST render-jobs отвечает 501. */
  rendererUrl: baseUrl(process.env.RENDERER_URL),
  /** Период опроса сервиса рендера, пока есть незавершённые задачи, мс. */
  renderPollMs: Number(process.env.RENDER_POLL_MS ?? 1000),
  /** Сколько секунд терпеть недоступность сервиса рендера, прежде чем задача станет failed. */
  rendererTimeoutMs: Number(process.env.RENDERER_TIMEOUT ?? 60) * 1000,
  databaseUrl: process.env.DATABASE_URL ?? 'postgres://zhk@127.0.0.1:5432/zhk_s3',
  jwtSecret: process.env.JWT_SECRET ?? 'dev-secret-change-me-please-0123456789',
  rulesPath: process.env.MORTGAGE_RULES_PATH ?? path.resolve(root, '../../contract/mortgage-rules.json'),
  financePath: process.env.FINANCE_PATH ?? path.resolve(root, '../../contract/finance-programs.json'),
  layoutsPath: process.env.LAYOUTS_PATH ?? path.resolve(root, '../../contract/layouts.json'),
  finishesPath: process.env.FINISHES_PATH ?? path.resolve(root, '../../contract/finishes.json'),
  envCatalogPath: process.env.ENV_CATALOG_PATH ?? path.resolve(root, '../../contract/env-catalog.json'),
  seedPath: process.env.SEED_PATH ?? path.resolve(root, '../../contract/seed/showcase.json'),
  assetsDir: path.resolve(process.env.ASSETS_DIR ?? path.join(root, 'data/assets')),
  migrationsDir: path.resolve(root, 'drizzle'),
  repoRoot: path.resolve(process.env.ZHK_REPO_ROOT ?? path.join(root, '../..')),
  get protoDir() { return path.resolve(process.env.PROTO_DIR ?? path.join(this.repoRoot, 'frontend-proto')); },
  get webDistDir() { return path.resolve(process.env.WEB_DIST_DIR ?? path.join(this.repoRoot, 'web/dist')); },
  get texturesDir() { return path.resolve(process.env.TEXTURES_DIR ?? path.join(this.repoRoot, 'assets/textures')); },
  get modelsDir() { return path.resolve(process.env.MODELS_DIR ?? path.join(this.repoRoot, 'assets/models')); },
  leadsRateLimit: Number(process.env.LEADS_RATE_LIMIT ?? 30),
  admin: { email: process.env.ZHK_ADMIN_EMAIL ?? 'admin@example.com', password: process.env.ZHK_ADMIN_PASSWORD ?? 'admin12345' },
  editor: { email: process.env.ZHK_EDITOR_EMAIL ?? 'editor@example.com', password: process.env.ZHK_EDITOR_PASSWORD ?? 'editor12345' },
};

export const sql = postgres(config.databaseUrl, { max: 10, onnotice: () => {} });
export const db = drizzle(sql, { schema });

export const newId = (prefix: string) => prefix + '_' + randomBytes(5).toString('hex');

/** Допустимые расширения файлов по kind ассета. */
export const ASSET_EXT: Record<string, string[]> = {
  render: ['.png', '.jpg', '.jpeg', '.webp'], pano: ['.png', '.jpg', '.jpeg', '.webp'], model: ['.glb', '.gltf'], css: ['.css'],
};

/** Абсолютный URL файла из каталога ассетов (раздаётся на /api/v1/files/). */
export const filesUrl = (base: string, rel: string) => `${base}/api/v1/files/${rel.split('/').map(encodeURIComponent).join('/')}`;

// ---- ипотека: правила читаются из mortgage-rules.json ----
type Cond = { field: string; op: 'eq' | 'lte' | 'gte'; value: unknown };
export type Program = { id: string; name: string; short: string; all: Cond[] };
export const programs: Program[] = JSON.parse(readFileSync(config.rulesPath, 'utf8')).programs;

export function computeMortgage(u: { category: string; price: number; rooms: number; area?: number }): string[] {
  const rec = u as Record<string, unknown>;
  return programs
    .filter((p) => p.all.every((c) => {
      const v = rec[c.field] as any;
      return c.op === 'eq' ? v === c.value : c.op === 'lte' ? v <= (c.value as number) : v >= (c.value as number);
    }))
    .map((p) => p.id);
}

// ---- генерация объектов корпуса (правило 1) ----
export type GenSlot = { number: string; category: 'apartment' | 'commercial' | 'parking' | 'storage'; floor: number; idx: number };
export function slots(b: { code: string; kind: string; floors: number; perFloor: number }): GenSlot[] {
  const out: GenSlot[] = [];
  const nn = (n: number) => String(n).padStart(2, '0');
  for (let f = 1; f <= b.floors; f++) {
    for (let n = 1; n <= b.perFloor; n++) {
      if (b.kind === 'parking') out.push({ number: `${b.code}-${f}${nn(n)}`, category: 'parking', floor: f, idx: n - 1 });
      else if (f === 1) out.push({ number: `${b.code}-К${n}`, category: 'commercial', floor: f, idx: n - 1 });
      else out.push({ number: `${b.code}-${f}${nn(n)}`, category: 'apartment', floor: f, idx: n - 1 });
    }
  }
  return out;
}

export function defaults(s: GenSlot) {
  if (s.category === 'parking') return { rooms: 0, area: 13.5, price: 2.5, view: null, purpose: null };
  if (s.category === 'commercial') return { rooms: 0, area: 55 + s.idx * 5, price: 8 + s.idx * 0.5, view: 'витрина, 1-я линия', purpose: null };
  const rooms = (s.idx % 4) + 1;
  const area = Math.round((28 + rooms * 17 + s.floor * 0.3) * 10) / 10;
  return { rooms, area, price: Math.round(area * (0.28 + s.floor * 0.004) * 10) / 10, view: null, purpose: null };
}

// ---- хэш геометрии ----
export function geometryHash(buildings: Record<string, any>[], envs: Record<string, any>[]): string {
  const b = buildings.map((x) => [x.id, x.code, x.kind, x.frame, x.material, x.color, x.floors, x.perFloor, x.x, x.z, x.rot, x.ptype, x.model, x.layout ?? null, x.sections ?? 1, x.sectionFloors ?? null, x.w ?? null, x.d ?? null, x.rampSide ?? null, x.rampAt ?? null, ...(x.groundMaterial != null || x.finishMix != null ? [x.groundMaterial ?? null, x.finishMix ?? null] : []), ...(x.storageBays != null || x.phase != null ? [x.storageBays ?? null] : []), ...(x.phase != null ? [x.phase] : []), ...(x.terraces?.length ? [x.terraces.map((t: any) => [t.unit, t.kind])] : []), ...(x.joints ? [[x.joints.start ?? null, x.joints.end ?? null]] : [])]);
  const e = envs.map((x) => [x.id, x.type, x.name, x.x, x.z, x.rot, x.css, x.customCss, x.model ?? null, x.w ?? null, x.d ?? null, x.floors ?? null]);
  return createHash('sha256').update(JSON.stringify([b, e])).digest('hex').slice(0, 16);
}

/** v1.1: ключ готовой модели объекта района «набор/модель» (EnvInput.model). */
export const ENV_MODEL_PATTERN = '^[a-z0-9][a-z0-9-]*/[a-z0-9][a-z0-9-]*$';
export const ENV_MODEL_MAX = 120;
export const isEnvModel = (v: unknown) => typeof v === 'string' && v.length <= ENV_MODEL_MAX && new RegExp(ENV_MODEL_PATTERN).test(v);

export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) { super(message); }
}
