import { pgTable, text, integer, doublePrecision, timestamp, jsonb, boolean, bigserial, index } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  role: text('role').notNull(),
});

export const complexes = pgTable('complexes', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  district: text('district'),
  geo: jsonb('geo'),
  /** v1.9: набор программ ЖК { programs, variants } или null. */
  finance: jsonb('finance').$type<{ programs?: string[] | null; variants?: Record<string, string> } | null>(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const buildings = pgTable('buildings', {
  id: text('id').primaryKey(),
  seq: bigserial('seq', { mode: 'number' }).notNull(),
  complexId: text('complex_id').notNull().references(() => complexes.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  code: text('code').notNull(),
  kind: text('kind').notNull(),
  frame: text('frame').notNull().default('slab'),
  material: text('material').notNull().default('glass'),
  groundMaterial: text('ground_material'),
  finishMix: doublePrecision('finish_mix'),
  color: integer('color'),
  floors: integer('floors').notNull(),
  perFloor: integer('per_floor').notNull(),
  x: doublePrecision('x').notNull().default(0),
  z: doublePrecision('z').notNull().default(0),
  rot: doublePrecision('rot').notNull().default(0),
  ptype: text('ptype'),
  model: text('model'),
  layout: text('layout'),
  sections: integer('sections').notNull().default(1),
  sectionFloors: jsonb('section_floors').$type<number[] | null>(),
  w: doublePrecision('w'),
  d: doublePrecision('d'),
  rampSide: text('ramp_side'),
  rampAt: doublePrecision('ramp_at'),
  storageBays: integer('storage_bays'),
  phase: text('phase'),
  salesStage: text('sales_stage').notNull().default('ddu'),
  handover: text('handover'),
  /** v1.13: виды из окон. */
  joints: jsonb('joints').$type<{ start: 'wall' | 'yard' | null; end: 'wall' | 'yard' | null } | null>(),
  views: jsonb('views').$type<{ side: string; kind: string; floorMin: number; section: number | null }[]>().notNull().default([]),
  /** v1.12: линия уличного фасада (first | alley | inner). */
  line: text('line'),
  /** v1.11: квартиры с террасами [{unit, kind}]. */
  terraces: jsonb('terraces').$type<{ unit: string; kind: string }[]>().notNull().default([]),
  finishes: jsonb('finishes').$type<string[]>().notNull().default([]),
  geometry: jsonb('geometry').$type<any>(),
}, (t) => [index('buildings_complex_idx').on(t.complexId)]);

export const units = pgTable('units', {
  id: text('id').primaryKey(),
  seq: bigserial('seq', { mode: 'number' }).notNull(),
  complexId: text('complex_id').notNull().references(() => complexes.id, { onDelete: 'cascade' }),
  buildingId: text('building_id').notNull().references(() => buildings.id, { onDelete: 'cascade' }),
  category: text('category').notNull(),
  number: text('number').notNull(),
  /** v1.10: реальная нумерация (numbering.ts), пересчитывается по ЖК целиком. */
  no: integer('no'),
  npNo: integer('np_no'),
  label: text('label'),
  floor: integer('floor').notNull(),
  idx: integer('idx').notNull(),
  rooms: integer('rooms').notNull().default(0),
  area: doublePrecision('area').notNull(),
  price: doublePrecision('price').notNull(),
  status: text('status').notNull().default('free'),
  view: text('view'),
  purpose: text('purpose'),
  mortgageOverride: jsonb('mortgage_override').$type<string[] | null>(),
  mortgage: jsonb('mortgage').$type<string[]>().notNull().default([]),
  quotas: jsonb('quotas').$type<string[]>().notNull().default([]),
  section: integer('section'),
  side: text('side'),
  corner: boolean('corner').notNull().default(false),
  facade: jsonb('facade').$type<{ side: string; from: number; to: number }[] | null>(),
  plan: jsonb('plan').$type<number[][] | null>(),
  depth: doublePrecision('depth'),
  spotType: text('spot_type'),
  nearLift: jsonb('near_lift').$type<{ code: string; section: number; distance: number } | null>(),
}, (t) => [index('units_complex_idx').on(t.complexId, t.buildingId, t.floor, t.idx), index('units_no_idx').on(t.complexId, t.category, t.no)]);

export const env = pgTable('env', {
  id: text('id').primaryKey(),
  seq: bigserial('seq', { mode: 'number' }).notNull(),
  complexId: text('complex_id').notNull().references(() => complexes.id, { onDelete: 'cascade' }),
  type: text('type').notNull(),
  name: text('name').notNull(),
  x: doublePrecision('x').notNull(),
  z: doublePrecision('z').notNull(),
  rot: doublePrecision('rot').notNull().default(0),
  css: text('css'),
  customCss: text('custom_css'),
  /** v1.1: ключ готовой модели «набор/модель» из assets/models/<набор>/catalog.json; null — процедурная модель. */
  model: text('model'),
  w: doublePrecision('w'),
  d: doublePrecision('d'),
  floors: integer('floors'),
});

export const leads = pgTable('leads', {
  id: text('id').primaryKey(),
  complexId: text('complex_id').notNull().references(() => complexes.id, { onDelete: 'cascade' }),
  unitId: text('unit_id').notNull(),
  name: text('name').notNull(),
  phone: text('phone').notNull(),
  comment: text('comment'),
  finish: text('finish'),
  finance: jsonb('finance').$type<any>(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const assets = pgTable('assets', {
  id: text('id').primaryKey(),
  complexId: text('complex_id').notNull().references(() => complexes.id, { onDelete: 'cascade' }),
  kind: text('kind').notNull(),
  filename: text('filename').notNull(),
  path: text('path').notNull(),
  size: integer('size').notNull(),
  /** Задача рендера, создавшая файл (кадр, панорама, манифест); null — загружен вручную. */
  jobId: text('job_id'),
}, (t) => [index('assets_job_idx').on(t.jobId)]);

/**
 * Задачи серверного рендера. complex_id без внешнего ключа: задача переживает удаление ЖК
 * и остаётся в состоянии failed с понятной ошибкой.
 */
export const renderJobs = pgTable('render_jobs', {
  id: text('id').primaryKey(),
  seq: bigserial('seq', { mode: 'number' }).notNull(),
  complexId: text('complex_id').notNull(),
  kind: text('kind').notNull(),
  quality: text('quality').notNull().default('preview'),
  state: text('state').notNull().default('queued'),
  progress: doublePrecision('progress').notNull().default(0),
  geometryHash: text('geometry_hash').notNull(),
  error: text('error'),
  /** id задачи в сервисе рендера; null — ещё не отправлена. */
  remoteId: text('remote_id'),
  /** Снимок экспорта ЖК для сервиса рендера; очищается, когда задача завершена. */
  snapshot: jsonb('snapshot'),
  /** База абсолютных URL файлов результата (PUBLIC_URL или адрес запроса, создавшего задачу). */
  baseUrl: text('base_url').notNull(),
  /** Путь манифеста результата внутри каталога ассетов. */
  manifestPath: text('manifest_path'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
}, (t) => [index('render_jobs_complex_idx').on(t.complexId, t.createdAt), index('render_jobs_state_idx').on(t.state)]);

export const audit = pgTable('audit', {
  id: text('id').primaryKey(),
  seq: bigserial('seq', { mode: 'number' }).notNull(),
  at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  user: text('user').notNull(),
  action: text('action').notNull(),
  entity: text('entity').notNull(),
  entityId: text('entity_id'),
  complexId: text('complex_id'),
}, (t) => [index('audit_complex_idx').on(t.complexId)]);

/** v1.9: каталог способов покупки — одна запись (id = 1), на пустой базе из contract/finance-programs.json. */
export const financeCatalog = pgTable('finance_catalog', {
  id: integer('id').primaryKey().default(1),
  data: jsonb('data').$type<any>().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
