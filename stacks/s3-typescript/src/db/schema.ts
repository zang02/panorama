import { pgTable, text, integer, doublePrecision, timestamp, jsonb, bigserial, index } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  role: text('role').notNull(),
});

export const complexes = pgTable('complexes', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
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
  color: integer('color'),
  floors: integer('floors').notNull(),
  perFloor: integer('per_floor').notNull(),
  x: doublePrecision('x').notNull().default(0),
  z: doublePrecision('z').notNull().default(0),
  rot: doublePrecision('rot').notNull().default(0),
  ptype: text('ptype'),
  model: text('model'),
}, (t) => [index('buildings_complex_idx').on(t.complexId)]);

export const units = pgTable('units', {
  id: text('id').primaryKey(),
  seq: bigserial('seq', { mode: 'number' }).notNull(),
  complexId: text('complex_id').notNull().references(() => complexes.id, { onDelete: 'cascade' }),
  buildingId: text('building_id').notNull().references(() => buildings.id, { onDelete: 'cascade' }),
  category: text('category').notNull(),
  number: text('number').notNull(),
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
}, (t) => [index('units_complex_idx').on(t.complexId, t.buildingId, t.floor, t.idx)]);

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
});

export const leads = pgTable('leads', {
  id: text('id').primaryKey(),
  complexId: text('complex_id').notNull().references(() => complexes.id, { onDelete: 'cascade' }),
  unitId: text('unit_id').notNull(),
  name: text('name').notNull(),
  phone: text('phone').notNull(),
  comment: text('comment'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const assets = pgTable('assets', {
  id: text('id').primaryKey(),
  complexId: text('complex_id').notNull().references(() => complexes.id, { onDelete: 'cascade' }),
  kind: text('kind').notNull(),
  filename: text('filename').notNull(),
  path: text('path').notNull(),
  size: integer('size').notNull(),
});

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
