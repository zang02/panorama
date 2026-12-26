import Fastify, { type FastifyRequest } from 'fastify';
import jwt from '@fastify/jwt';
import rateLimit from '@fastify/rate-limit';
import multipart from '@fastify/multipart';
import fstatic from '@fastify/static';
import argon2 from 'argon2';
import path from 'node:path';
import { mkdirSync, existsSync } from 'node:fs';
import { mkdir, writeFile, rm, unlink } from 'node:fs/promises';
import { and, asc, desc, eq, gte, lte, inArray, or, sql as dsql, type SQL } from 'drizzle-orm';
import { createRenderJob, onComplexDeleted, startRenderPoller, stopRenderPoller } from './render.ts';
import { db, sql, config, newId, filesUrl, ASSET_EXT, programs, computeMortgage, slots, defaults, geometryHash, HttpError, ENV_MODEL_PATTERN, ENV_MODEL_MAX } from './lib.ts';
import { users, complexes, buildings, units, env, leads, assets, audit, renderJobs, financeCatalog } from './db/schema.ts';
import { quote, installment, financing, defaultFinish, validateCatalog, FINANCE_CATALOG_SCHEMA, QUOTE_BODY, COMPLEX_FINANCE, LEAD_FINANCE, SALES_STAGES, HANDOVER_RE } from './finance.ts';
import { importExport } from './importer.ts';
import { renumberComplex } from './numbering.ts';
import { JOINTS, type Joints } from './sections.ts';
import { layoutsCatalog, buildingGeometry, normalizeBuilding, layoutUnitRows, MATERIALS, LAYOUTS, LIQUIDITY, sectionFloors, unitCeiling } from './layouts.ts';
import { parkingUnitRows } from './parking.ts';
import { finishesCatalog, envCatalog, finishFields, FINISH_IDS, ENV_TYPES } from './finishes.ts';
import { LINES, VIEW_KINDS, VIEW_SIDES, marketOf, type ViewIn } from './market.ts';
import { TERRACE_KINDS, kindsOf, terraceOf } from './terraces.ts';
import type { components } from './types/api.d.ts';

type S = components['schemas'];
declare module '@fastify/jwt' {
  interface FastifyJWT { payload: { sub: string; email: string; role: 'admin' | 'editor' }; user: { sub: string; email: string; role: 'admin' | 'editor' } }
}

// ---------- JSON-схемы (по openapi) ----------
const nul = (t: string, extra: object = {}) => ({ type: [t, 'null'], ...extra });
const BUILDING_BODY = {
  type: 'object', required: ['name', 'code', 'kind', 'floors'],
  properties: {
    name: { type: 'string', minLength: 1 }, code: { type: 'string', minLength: 1, maxLength: 3 },
    kind: { enum: ['residential', 'parking'] }, salesStage: { enum: SALES_STAGES }, handover: nul('string', { pattern: '^20[0-9]{2}-Q[1-4]$' }), frame: { enum: ['tower', 'slab', 'terraced', 'lshape'], default: 'slab' },
    material: { enum: MATERIALS, default: 'glass' }, groundMaterial: { type: ['string', 'null'], enum: [...MATERIALS, null] }, finishMix: nul('number', { minimum: 0, maximum: 1 }), color: nul('integer'),
    floors: { type: 'integer', minimum: 1, maximum: 60 }, perFloor: { type: 'integer', minimum: 0, maximum: 2000 },
    w: nul('number', { minimum: 20, maximum: 300 }), d: nul('number', { minimum: 20, maximum: 300 }),
    rampSide: { type: ['string', 'null'], enum: ['start', 'end', null] }, rampAt: nul('number'), storageBays: nul('integer', { minimum: 0, maximum: 60 }), phase: nul('string', { maxLength: 8, pattern: '^[A-Z0-9]+$' }),
    views: { type: ['array', 'null'], maxItems: 100, items: { type: 'object', required: ['side', 'kind', 'floorMin'], additionalProperties: false, properties: { side: { enum: VIEW_SIDES }, kind: { enum: VIEW_KINDS }, floorMin: { type: 'integer', minimum: 1 }, section: { type: ['integer', 'null'], minimum: 1 } } } },
    joints: { type: ['object', 'null'], additionalProperties: false, properties: { start: { enum: JOINTS }, end: { enum: JOINTS } } },
    line: { type: ['string', 'null'], enum: [...LINES, null] },
    terraces: { type: ['array', 'null'], maxItems: 500, items: { type: 'object', required: ['unit', 'kind'], additionalProperties: false, properties: { unit: { type: 'string', minLength: 1, maxLength: 12 }, kind: { enum: TERRACE_KINDS } } } },
    finishes: { type: ['array', 'null'], maxItems: 3, items: { enum: FINISH_IDS } },
    layout: nul('string', { maxLength: 40, pattern: '^[a-z0-9][a-z0-9-]*$' }), sections: { type: 'integer', minimum: 1, maximum: 12, default: 1 },
    sectionFloors: { type: ['array', 'null'], maxItems: 12, items: { type: 'integer', minimum: 1, maximum: 60 } },
    x: { type: 'number', default: 0 }, z: { type: 'number', default: 0 }, rot: { type: 'number', default: 0 },
    ptype: { type: ['string', 'null'], enum: ['above', 'underground', 'guest', null] }, model: nul('string'),
  },
};
const UNIT_BODY = {
  type: 'object',
  properties: {
    status: { enum: ['free', 'reserved', 'sold'] }, price: { type: 'number', minimum: 0 }, area: { type: 'number', exclusiveMinimum: 0 },
    rooms: { type: 'integer', minimum: 0, maximum: 10 }, purpose: nul('string'), view: nul('string'),
    mortgageOverride: { type: ['array', 'null'], items: { type: 'string' } },
    quotas: { type: 'array', uniqueItems: true, items: { type: 'string' } },
  },
};
const ENV_BODY = {
  type: 'object', required: ['type', 'name', 'x', 'z'],
  properties: {
    type: { enum: ENV_TYPES },
    name: { type: 'string', minLength: 1 }, x: { type: 'number' }, z: { type: 'number' }, rot: { type: 'number', default: 0 },
    w: nul('number', { exclusiveMinimum: 0, maximum: 1000 }), d: nul('number', { exclusiveMinimum: 0, maximum: 1000 }),
    floors: nul('integer', { minimum: 1, maximum: 40 }),
    css: nul('string'), customCss: nul('string', { maxLength: 8000 }),
    model: nul('string', { maxLength: ENV_MODEL_MAX, pattern: ENV_MODEL_PATTERN }),
  },
};
const RENDER_JOB_BODY = {
  type: 'object', required: ['kind'],
  properties: { kind: { enum: ['frames', 'panos'] }, quality: { enum: ['preview', 'final'], default: 'preview' } },
};
const DISTRICT = nul('string', { maxLength: 40, pattern: '^[a-z0-9][a-z0-9-]*$' });
const GEO = { type: ['object', 'null'], required: ['lat', 'lon', 'northDeg', 'utcOffset'], additionalProperties: false, properties: {
  lat: { type: 'number', minimum: -90, maximum: 90 }, lon: { type: 'number', minimum: -180, maximum: 180 },
  northDeg: { type: 'number', minimum: 0, maximum: 360, exclusiveMaximum: 360 }, utcOffset: { type: 'number', minimum: -12, maximum: 14 }, mountainsDeg: { type: ['number', 'null'], minimum: 0, maximum: 360, exclusiveMaximum: 360 } } };
const COMPLEX_BODY = { type: 'object', required: ['name'], properties: { name: { type: 'string', minLength: 1, maxLength: 120 }, district: DISTRICT, geo: GEO, finance: COMPLEX_FINANCE } };
const LEAD_BODY = {
  type: 'object', required: ['unitId', 'name', 'phone'],
  properties: { unitId: { type: 'string' }, name: { type: 'string', minLength: 1, maxLength: 120 }, phone: { type: 'string', minLength: 5, maxLength: 30 }, comment: nul('string', { maxLength: 1000 }), finish: { enum: [...FINISH_IDS, null] }, finance: LEAD_FINANCE },
};
const UNITS_QUERY = {
  type: 'object',
  properties: {
    category: { enum: ['apartment', 'commercial', 'parking', 'storage'] }, status: { enum: ['free', 'reserved', 'sold'] }, buildingId: { type: 'string' },
    rooms: { type: 'string', pattern: '^\\d+(,\\d+)*$' }, floorMin: { type: 'integer' }, floorMax: { type: 'integer' },
    priceMin: { type: 'number' }, priceMax: { type: 'number' }, areaMin: { type: 'number' }, areaMax: { type: 'number' },
    no: { type: 'integer', minimum: 1 }, terrace: { type: 'string', pattern: '^(any|garden|setback|roof|cantilever)(,(any|garden|setback|roof|cantilever))*$' }, finish: { type: 'string', pattern: '^[a-z]+(,[a-z]+)*$' }, plan: { type: 'string', pattern: '^(through|corner|single)(,(through|corner|single))*$' }, kitchen: { enum: ['studio', 'separate'] }, views: { type: 'string', pattern: '^(mountains|lake|landmark|city|park)(,(mountains|lake|landmark|city|park))*$' }, liquid: { type: 'boolean' }, line: { type: 'string', pattern: '^(first|alley|inner|yard)(,(first|alley|inner|yard))*$' }, mortgage: { type: 'string' }, program: { type: 'string' }, method: { enum: ['full', 'installment', 'tradein', 'mortgage'] }, limit: { type: 'integer', minimum: 1, maximum: 500, default: 100 }, offset: { type: 'integer', minimum: 0, default: 0 },
  },
};

// ---------- сериализаторы ----------
const iso = (d: Date) => d.toISOString();
const bOut = (b: typeof buildings.$inferSelect): S['Building'] => ({
  id: b.id, complexId: b.complexId, name: b.name, code: b.code, kind: b.kind as any, frame: b.frame as any, material: b.material as any,
  color: b.color, floors: b.floors, perFloor: b.perFloor, x: b.x, z: b.z, rot: b.rot, ptype: b.ptype as any, model: b.model,
  layout: b.layout, sections: b.sections, sectionFloors: b.sectionFloors ?? null, w: b.w, d: b.d, rampSide: b.rampSide as any, rampAt: b.rampAt, storageBays: b.storageBays ?? null, phase: b.phase ?? null,
  salesStage: (b.salesStage ?? 'ddu') as any, handover: b.handover ?? null,
  line: (b.line ?? null) as any, joints: (b.joints ?? null) as any, views: (b.views ?? []) as any, terraces: (b.terraces ?? []) as any, finishes: b.finishes as any, groundMaterial: b.groundMaterial as any, finishMix: b.finishMix, geometry: (b.geometry ?? buildingGeometry(b)) as any,
});
const eOut = (e: typeof env.$inferSelect): S['EnvObject'] => ({
  id: e.id, complexId: e.complexId, type: e.type as any, name: e.name, x: e.x, z: e.z, rot: e.rot, css: e.css, customCss: e.customCss, model: e.model, w: e.w, d: e.d, floors: e.floors,
});
type BI = { kind: string; salesStage: string; finishes: string[]; finishMix: number | null; layout: string | null; sections: number; sectionFloors: number[] | null; floors: number; line: string | null; joints: Joints; views: ViewIn[]; terraces: { unit: string; kind: string }[] };
type BInfo = Map<string, BI>;
const ceilingOf = (u: typeof units.$inferSelect, b: BI | undefined): number | null => {
  const lay = b?.layout ? LAYOUTS.get(b.layout) : undefined;
  if (!b || !lay) return null;
  const sf = sectionFloors({ ...b, code: "" })[(u.section ?? 1) - 1] ?? b.floors;
  return unitCeiling(lay, u.category, u.floor, sf, u.side ?? 'front');
};
const terraceIn = (u: typeof units.$inferSelect, b: BI | undefined) => {
  const lay = b?.layout ? LAYOUTS.get(b.layout) : undefined;
  return b && lay ? terraceOf(b, u, lay.depth) : null;
};
const marketIn = (u: typeof units.$inferSelect, b: BI | undefined) =>
  marketOf(u, b, b?.layout ? LAYOUTS.get(b.layout) : undefined, b ? sectionFloors({ ...b, code: '' }) : [], LIQUIDITY);
type FC = { catalog: any; cfin: any };
const uOut = (u: typeof units.$inferSelect, bi: BInfo, fc: FC): S['Unit'] => ({
  id: u.id, complexId: u.complexId, buildingId: u.buildingId, category: u.category as any, number: u.number, no: u.no ?? 0, npNo: u.npNo ?? null, label: u.label ?? '', floor: u.floor, idx: u.idx,
  rooms: u.rooms, area: u.area, price: u.price, status: u.status as any, view: u.view, purpose: u.purpose,
  mortgageOverride: u.mortgageOverride ?? null, mortgage: u.mortgage, quotas: u.quotas ?? [],
  financing: financing(fc.catalog, { category: u.category, price: u.price, quotas: u.quotas, floor: u.floor, idx: u.idx }, bi.get(u.buildingId) ?? {}, { finance: fc.cfin }),
  section: u.section, side: u.side as any, corner: u.corner, facade: u.facade as any, plan: u.plan, depth: u.depth,
  spotType: u.spotType as any, nearLift: u.nearLift, ceiling: ceilingOf(u, bi.get(u.buildingId)), terrace: terraceIn(u, bi.get(u.buildingId)) as any, ...marketIn(u, bi.get(u.buildingId)) as any, ...finishFields(u, bi.get(u.buildingId)),
});

export async function buildApp() {
  mkdirSync(config.assetsDir, { recursive: true });
  const app = Fastify({ logger: process.env.LOG ? { level: 'info' } : false, bodyLimit: 50 * 1024 * 1024, trustProxy: config.trustProxy });
  await app.register(jwt, { secret: config.jwtSecret, sign: { expiresIn: '12h' } });
  await app.register(rateLimit, { global: false });
  await app.register(multipart, { limits: { fileSize: 50 * 1024 * 1024, files: 1 } });

  const errBody = (code: string, message: string, details?: unknown) => ({ error: { code, message, ...(details !== undefined ? { details } : {}) } });
  app.setErrorHandler((err: any, _req, reply) => {
    if (err instanceof HttpError) return reply.status(err.status).send(errBody(err.code, err.message, err.details));
    if (err.validation) return reply.status(422).send(errBody('validation', err.message, err.validation));
    if (err.statusCode === 429) return reply.status(429).send(errBody('rate_limited', 'Слишком много запросов'));
    if (err.statusCode === 413 || err.code === 'FST_REQ_FILE_TOO_LARGE') return reply.status(413).send(errBody('too_large', 'Файл слишком большой'));
    if (err.statusCode === 400 || err.statusCode === 415) return reply.status(422).send(errBody('validation', err.message));
    app.log.error(err);
    return reply.status(500).send(errBody('internal', 'Внутренняя ошибка'));
  });
  // ---------- статика: прототип (/proto), новый фронт (/app), 3D-модели (/static/models) ----------
  const webIndex = path.join(config.webDistDir, 'index.html');
  if (existsSync(config.texturesDir)) await app.register(fstatic, { root: config.texturesDir, prefix: '/static/textures/', decorateReply: false });
  await app.register(fstatic, { root: existsSync(config.modelsDir) ? config.modelsDir : config.repoRoot, prefix: '/static/models/', serve: existsSync(config.modelsDir) });
  if (existsSync(config.protoDir)) await app.register(fstatic, { root: config.protoDir, prefix: '/proto/', decorateReply: false });
  if (existsSync(config.webDistDir)) await app.register(fstatic, {
    root: config.webDistDir, prefix: '/app/', decorateReply: false, wildcard: true,
    setHeaders: (reply, p) => reply.header('Cache-Control', p.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache'),
  });
  app.get('/', (_req, reply) => reply.redirect(existsSync(webIndex) ? '/app/' : '/proto/'));
  app.get('/app', (_req, reply) => reply.redirect('/app/'));
  app.get('/proto', (_req, reply) => reply.redirect('/proto/'));

  app.setNotFoundHandler((req, reply) => {
    // SPA: клиентские маршруты нового фронта отдаются index.html
    if (req.method === 'GET' && req.url.startsWith('/app/') && existsSync(webIndex)) return reply.header('Cache-Control', 'no-cache').sendFile('index.html', config.webDistDir);
    return reply.status(404).send(errBody('not_found', 'Не найдено'));
  });

  const auth = (role: 'editor' | 'admin') => async (req: FastifyRequest) => {
    try { await req.jwtVerify(); } catch { throw new HttpError(401, 'unauthorized', 'Требуется вход'); }
    if (role === 'admin' && req.user.role !== 'admin') throw new HttpError(403, 'forbidden', 'Недостаточно прав');
    if (req.user.role !== 'admin' && req.user.role !== 'editor') throw new HttpError(403, 'forbidden', 'Недостаточно прав');
  };
  const editor = { onRequest: auth('editor') }, admin = { onRequest: auth('admin') };
  const who = (req: FastifyRequest) => { try { return (req.user as any)?.email ?? 'anonymous'; } catch { return 'anonymous'; } };
  const log = async (req: FastifyRequest, action: string, entity: string, entityId: string | null, complexId: string | null) => {
    await db.insert(audit).values({ id: newId('a'), user: who(req), action, entity, entityId, complexId });
  };
  const binfo = async (where: SQL | undefined): Promise<BInfo> =>
    new Map((await db.select({ id: buildings.id, salesStage: buildings.salesStage, kind: buildings.kind, finishes: buildings.finishes, finishMix: buildings.finishMix, layout: buildings.layout, sections: buildings.sections, sectionFloors: buildings.sectionFloors, floors: buildings.floors, line: buildings.line, joints: buildings.joints, views: buildings.views, terraces: buildings.terraces }).from(buildings).where(where)).map((b) => [b.id, b]));
  const touch = (cid: string) => db.update(complexes).set({ updatedAt: new Date() }).where(eq(complexes.id, cid));
  const catalogOf = async (): Promise<any> => {
    const [row] = await db.select().from(financeCatalog);
    if (!row) throw new HttpError(500, 'internal', 'Каталог способов покупки не заполнен');
    return row.data;
  };
  const fcOf = async (c: { finance: unknown }): Promise<FC> => ({ catalog: await catalogOf(), cfin: c.finance ?? null });
  const checkFinance = (f: any, catalog: any) => {
    if (f?.programs != null) {
      const ids = new Set<string>(catalog.programs.map((p: any) => p.id));
      const bad = f.programs.filter((x: string) => !ids.has(x));
      if (bad.length) throw new HttpError(422, 'validation', `finance.programs: неизвестная программа ${bad.join(', ')}`);
    }
  };
  const needComplex = async (id: string) => {
    const [c] = await db.select().from(complexes).where(eq(complexes.id, id));
    if (!c) throw new HttpError(404, 'not_found', 'ЖК не найден');
    return c;
  };
  const fullComplex = async (id: string): Promise<S['Complex']> => {
    const c = await needComplex(id);
    const [bs, es] = await Promise.all([
      db.select().from(buildings).where(eq(buildings.complexId, id)).orderBy(asc(buildings.seq)),
      db.select().from(env).where(eq(env.complexId, id)).orderBy(asc(env.seq)),
    ]);
    return { id: c.id, name: c.name, district: c.district ?? null, geo: (c.geo as any) ?? null, finance: (c.finance as any) ?? null, buildings: bs.map(bOut), env: es.map(eOut), geometryHash: geometryHash(bs, es), updatedAt: iso(c.updatedAt) };
  };
  /** Элемент ComplexExport.complexes: экспорт и снимок для сервиса рендера. */
  const exportComplex = async (id: string) => {
    const c = await fullComplex(id);
    const us = await db.select().from(units).where(eq(units.complexId, id)).orderBy(asc(units.seq));
    const bi: BInfo = new Map(c.buildings.map((b) => [b.id, { salesStage: b.salesStage ?? 'ddu', kind: b.kind, finishes: (b.finishes ?? []) as string[], finishMix: b.finishMix ?? null, layout: b.layout ?? null, sections: b.sections ?? 1, sectionFloors: b.sectionFloors ?? null, floors: b.floors, line: (b.line ?? null) as string | null, joints: (b.joints ?? null) as Joints, views: (b.views ?? []) as ViewIn[], terraces: (b.terraces ?? []) as any }]));
    const fc = await fcOf({ finance: c.finance });
    return { complex: c, item: { id, name: c.name, district: c.district ?? null, geo: c.geo ?? null, finance: c.finance ?? null, buildings: c.buildings, units: us.map((u) => uOut(u, bi, fc)), env: c.env } };
  };
  /** Внешний адрес сайта: PUBLIC_URL, иначе схема и хост запроса (X-Forwarded-*, если прокси доверенный). */
  const publicBase = (req: FastifyRequest) => config.publicUrl ?? `${req.protocol}://${req.host}`;
  const urlOf = (req: FastifyRequest, p: string) => filesUrl(publicBase(req), p);

  await app.register(async (r) => {
    // ---- служебное, вход ----
    r.get('/health', async () => ({ status: 'ok', version: '1.15.0' }));
    r.post('/auth/login', { schema: { body: { type: 'object', required: ['email', 'password'], properties: { email: { type: 'string' }, password: { type: 'string' } } } } }, async (req) => {
      const { email, password } = req.body as any;
      const [u] = await db.select().from(users).where(eq(users.email, email));
      if (!u || !(await argon2.verify(u.passwordHash, password).catch(() => false))) throw new HttpError(401, 'unauthorized', 'Неверный email или пароль');
      const token = await r.jwt.sign({ sub: u.id, email: u.email, role: u.role as any });
      await db.insert(audit).values({ id: newId('a'), user: u.email, action: 'login', entity: 'user', entityId: u.id });
      return { token, user: { id: u.id, email: u.email, role: u.role } };
    });
    r.get('/auth/me', { onRequest: async (req) => { try { await req.jwtVerify(); } catch { throw new HttpError(401, 'unauthorized', 'Требуется вход'); } } }, async (req) =>
      ({ id: req.user.sub, email: req.user.email, role: req.user.role }));
    r.get('/layouts', async () => layoutsCatalog);
    r.get('/finishes', async () => finishesCatalog);
    r.get('/env-catalog', async () => envCatalog);
    r.get('/mortgage/programs', async () => programs);

    // ---- способы покупки (v1.9) ----
    r.get('/finance', async () => catalogOf());
    r.put('/finance', { ...admin, schema: { body: FINANCE_CATALOG_SCHEMA } }, async (req) => {
      const cat = req.body as any;
      const why = validateCatalog(cat);
      if (why) throw new HttpError(422, 'validation', why);
      await db.insert(financeCatalog).values({ id: 1, data: cat }).onConflictDoUpdate({ target: financeCatalog.id, set: { data: cat, updatedAt: new Date() } });
      await log(req, 'update', 'finance', null, null);
      return catalogOf();
    });
    r.post('/finance/quote', { schema: { body: QUOTE_BODY } }, async (req) => {
      const b = req.body as any;
      if (b.unitId == null && b.price == null) throw new HttpError(422, 'validation', 'Нужен unitId или price');
      const catalog = await catalogOf();
      const prog = b.programId === 'installment' ? null : catalog.programs.find((p: any) => p.id === b.programId && p.enabled !== false);
      if (b.programId !== 'installment' && !prog) throw new HttpError(404, 'not_found', 'Программа не найдена');
      let finish: string | null = b.finish ?? null, priceMln: number = b.price, stage = 'ddu', cvars: Record<string, string> = {};
      if (b.unitId != null) {
        const [u] = await db.select().from(units).where(eq(units.id, b.unitId));
        if (!u) throw new HttpError(404, 'not_found', 'Объект не найден');
        const [[bl], [cx]] = await Promise.all([
          db.select().from(buildings).where(eq(buildings.id, u.buildingId)),
          db.select({ finance: complexes.finance }).from(complexes).where(eq(complexes.id, u.complexId)),
        ]);
        priceMln = u.price; stage = bl?.salesStage ?? 'ddu'; cvars = (cx?.finance as any)?.variants ?? {};
        const fp = finishFields(u, bl).finishPrices;
        if (b.finish != null) {
          if (!fp || !(b.finish in fp)) throw new HttpError(422, 'validation', 'Такой отделки у объекта нет');
          priceMln = fp[b.finish];
          finish = b.finish;
        } else finish = defaultFinish(u, bl);
      }
      if (!prog) return installment(catalog, priceMln, b.dp, b.term);
      return quote(prog, priceMln * 1e6, b.dp, b.term, {
        finish, income: b.income, object: b.object ?? (stage === 'ready' ? 'ready' : 'ddu'), variant: b.variant ?? cvars[prog.id] ?? 'standard',
        op: b.op, social: b.social, deposit: b.deposit,
      });
    });

    // ---- ЖК ----
    r.get('/complexes', async () => {
      const rows = await sql`select c.id, c.name, c.district, c.geo,
        (select count(*)::int from buildings b where b.complex_id = c.id) as "buildingCount",
        (select count(*)::int from units u where u.complex_id = c.id) as "unitCount",
        (select count(*)::int from units u where u.complex_id = c.id and u.status = 'free') as "freeCount"
        from complexes c order by c.name, c.id`; // контракт 1.1: устойчивый порядок
      return rows;
    });
    r.post('/complexes', { ...editor, schema: { body: COMPLEX_BODY } }, async (req, reply) => {
      const id = newId('c');
      checkFinance((req.body as any).finance, await catalogOf());
      await db.insert(complexes).values({ id, name: (req.body as any).name, district: (req.body as any).district ?? null, geo: (req.body as any).geo ?? null, finance: (req.body as any).finance ?? null });
      await log(req, 'create', 'complex', id, id);
      return reply.status(201).send(await fullComplex(id));
    });
    r.post('/complexes/import', editor, async (req, reply) => {
      const ids = await importExport(req.body);
      for (const id of ids) await log(req, 'import', 'complex', id, id);
      return reply.status(201).send(await fullComplex(ids[0]));
    });
    r.get('/complexes/:cid', async (req) => fullComplex((req.params as any).cid));
    r.put('/complexes/:cid', { ...editor, schema: { body: COMPLEX_BODY } }, async (req) => {
      const { cid } = req.params as any; await needComplex(cid);
      if ((req.body as any).finance !== undefined) checkFinance((req.body as any).finance, await catalogOf());
      await db.update(complexes).set({ name: (req.body as any).name, district: (req.body as any).district ?? null, ...((req.body as any).geo !== undefined ? { geo: (req.body as any).geo } : {}), ...((req.body as any).finance !== undefined ? { finance: (req.body as any).finance } : {}), updatedAt: new Date() }).where(eq(complexes.id, cid));
      await log(req, 'update', 'complex', cid, cid);
      return fullComplex(cid);
    });
    r.delete('/complexes/:cid', admin, async (req, reply) => {
      const { cid } = req.params as any; await needComplex(cid);
      await db.delete(complexes).where(eq(complexes.id, cid));
      await onComplexDeleted(cid);
      await rm(path.join(config.assetsDir, cid), { recursive: true, force: true });
      await log(req, 'delete', 'complex', cid, cid);
      return reply.status(204).send();
    });
    r.get('/complexes/:cid/export', editor, async (req) => {
      const { cid } = req.params as any;
      return { v: 3, activeId: cid, complexes: [(await exportComplex(cid)).item] };
    });

    // ---- корпуса ----
    const bvals = (b: any, strict = true) => ({
      name: b.name, code: b.code, kind: b.kind, frame: b.frame ?? 'slab', material: b.material ?? 'glass', color: b.color ?? null,
      ...(({ generated: _g, ...n }) => n)(normalizeBuilding(b, strict)), geometry: null as any, x: b.x ?? 0, z: b.z ?? 0, rot: b.rot ?? 0, ptype: b.kind === 'parking' ? (b.ptype ?? null) : null, model: b.model ?? null,
      salesStage: b.salesStage ?? 'ddu', handover: b.handover ?? null,
    });
    /** Правило 2: перегенерация объектов, совпавшие по number сохраняют правки. */
    const regenerate = async (tx: typeof db, row0: typeof buildings.$inferSelect, resetPrice = new Set<string>()) => {
      let b = row0;
      if (b.kind === 'parking' && b.ptype === 'underground' && b.w && b.d) {
        // подземный паркинг: лифты — из жилых корпусов ЖК на момент сохранения; места заново, по номеру сохраняются правки
        const res = await tx.select().from(buildings).where(and(eq(buildings.complexId, b.complexId), eq(buildings.kind, 'residential')));
        const have = await tx.select().from(units).where(eq(units.buildingId, b.id));
        const keep = new Map(have.map((u) => [u.number, u]));
        const { geometry, rows } = parkingUnitRows(b, res, keep, (p) => newId(p), computeMortgage);
        await tx.delete(units).where(eq(units.buildingId, b.id));
        for (let i = 0; i < rows.length; i += 500) await tx.insert(units).values(rows.slice(i, i + 500));
        [b] = await tx.update(buildings).set({ geometry, perFloor: geometry!.levels[0].spots }).where(eq(buildings.id, b.id)).returning();
        return b;
      }
      if (b.layout) {
        // корпус с шаблоном: квартиры заново по шаблону, по номеру сохраняются id, status, price, purpose, mortgageOverride
        const have = await tx.select().from(units).where(eq(units.buildingId, b.id));
        const keep = new Map<string, any>(have.map((u) => [u.number, resetPrice.has(u.number) ? { ...u, price: undefined } : u]));
        await tx.delete(units).where(eq(units.buildingId, b.id));
        const rows = layoutUnitRows(b, keep, (p) => newId(p), computeMortgage);
        for (let i = 0; i < rows.length; i += 500) await tx.insert(units).values(rows.slice(i, i + 500));
        return b;
      }
      await tx.update(units).set({ section: null, side: null, corner: false, facade: null, plan: null, depth: null, spotType: null, nearLift: null }).where(and(eq(units.buildingId, b.id), dsql`${units.section} is not null`));
      const want = new Map(slots(b).map((s) => [s.number, s]));
      const have = await tx.select().from(units).where(eq(units.buildingId, b.id));
      const kill = have.filter((u) => !want.has(u.number)).map((u) => u.id);
      for (let i = 0; i < kill.length; i += 1000) await tx.delete(units).where(inArray(units.id, kill.slice(i, i + 1000)));
      const seen = new Set<string>();
      for (const u of have) {
        const s = want.get(u.number);
        if (!s || seen.has(u.number)) { if (s) await tx.delete(units).where(eq(units.id, u.id)); continue; }
        seen.add(u.number);
        if (s.floor !== u.floor || s.idx !== u.idx || s.category !== u.category) {
          const row = { ...u, floor: s.floor, idx: s.idx, category: s.category };
          await tx.update(units).set({ floor: s.floor, idx: s.idx, category: s.category, mortgage: u.mortgageOverride ?? computeMortgage(row) }).where(eq(units.id, u.id));
        }
      }
      const fresh = [...want.values()].filter((s) => !seen.has(s.number)).map((s) => {
        const d = defaults(s);
        const row = { id: newId('u'), complexId: b.complexId, buildingId: b.id, category: s.category, number: s.number, floor: s.floor, idx: s.idx, status: 'free', mortgageOverride: null, ...d };
        return { ...row, mortgage: computeMortgage(row) };
      });
      for (let i = 0; i < fresh.length; i += 500) await tx.insert(units).values(fresh.slice(i, i + 500));
      return b;
    };
    r.post('/complexes/:cid/buildings', { ...editor, schema: { body: BUILDING_BODY } }, async (req, reply) => {
      const { cid } = req.params as any; await needComplex(cid);
      const b = await db.transaction(async (tx) => {
        const rows = await tx.insert(buildings).values({ id: newId('b'), complexId: cid, ...bvals(req.body) }).returning();
        const nb = await regenerate(tx as any, rows[0]);
        await renumberComplex(tx, cid);
        return nb;
      });
      await touch(cid); await log(req, 'create', 'building', b.id, cid);
      return reply.status(201).send(bOut(b));
    });
    r.put('/buildings/:id', { ...editor, schema: { body: BUILDING_BODY } }, async (req) => {
      const { id } = req.params as any;
      const [ex] = await db.select().from(buildings).where(eq(buildings.id, id));
      if (!ex) throw new HttpError(404, 'not_found', 'Корпус не найден');
      const b = await db.transaction(async (tx) => {
        // v1.11: террасы не переданы — прежние; прежний список при новой этажности — лишнее снимаем; у квартир со сменой террасы цена заново
        const body = req.body as any, was = kindsOf(ex);
        const next = body.terraces === undefined ? ex.terraces : (body.terraces ?? []);
        const same = next.length === ex.terraces.length && next.every((t: any, i: number) => t.unit === ex.terraces[i].unit && t.kind === ex.terraces[i].kind);
        const [row] = await tx.update(buildings).set(bvals({ ...body, terraces: next, line: body.line === undefined ? ex.line : body.line, views: body.views === undefined ? ex.views : body.views, joints: body.joints === undefined ? ex.joints : body.joints }, !same)).where(eq(buildings.id, id)).returning();
        const now = kindsOf(row);
        const reset = new Set([...was.keys(), ...now.keys()].filter((k) => was.get(k) !== now.get(k)).map((k) => `${row.code}-${k}`));
        if (JSON.stringify(row.joints ?? null) !== JSON.stringify(ex.joints ?? null)) { // v1.15: другой состав крайних секций — цены корпуса заново
          for (const u of await tx.select({ number: units.number }).from(units).where(eq(units.buildingId, id))) reset.add(u.number);
        }
        if (row.line !== ex.line) { // v1.12: другая линия — цены коммерции заново
          for (const u of await tx.select({ number: units.number }).from(units).where(and(eq(units.buildingId, id), eq(units.category, 'commercial')))) reset.add(u.number);
        }
        const nb = await regenerate(tx as any, row, reset);
        await renumberComplex(tx, row.complexId);
        return nb;
      });
      await touch(b.complexId); await log(req, 'update', 'building', id, b.complexId);
      return bOut(b);
    });
    r.delete('/buildings/:id', editor, async (req, reply) => {
      const { id } = req.params as any;
      const b = await db.transaction(async (tx) => {
        const [d] = await tx.delete(buildings).where(eq(buildings.id, id)).returning();
        if (d) await renumberComplex(tx, d.complexId);
        return d;
      });
      if (!b) throw new HttpError(404, 'not_found', 'Корпус не найден');
      await touch(b.complexId); await log(req, 'delete', 'building', id, b.complexId);
      return reply.status(204).send();
    });

    // ---- объекты ----
    r.get('/complexes/:cid/units', { schema: { querystring: UNITS_QUERY } }, async (req) => {
      const { cid } = req.params as any; const q = req.query as any;
      const cx = await needComplex(cid);
      const w: (SQL | undefined)[] = [eq(units.complexId, cid)];
      if (q.category) w.push(eq(units.category, q.category));
      if (q.status) w.push(eq(units.status, q.status));
      if (q.no !== undefined) w.push(eq(units.no, q.no));
      if (q.terrace) { // v1.11: номера квартир с террасами — из Building.terraces
        const bs = await db.select({ code: buildings.code, terraces: buildings.terraces }).from(buildings).where(eq(buildings.complexId, cid));
        const nums = bs.flatMap((b) => b.terraces.filter((t) => ['any', t.kind].some((k) => q.terrace.split(',').includes(k))).map((t) => `${b.code}-${t.unit}`));
        w.push(eq(units.category, 'apartment'), nums.length ? inArray(units.number, nums) : dsql`false`);
      }
      if (q.plan) { // v1.11: сквозная, угловая, на одну сторону
        const by: Record<string, SQL> = { through: eq(units.side, 'through'), corner: eq(units.corner, true), single: and(inArray(units.side, ['front', 'back', 'start', 'end']), eq(units.corner, false))! };
        w.push(eq(units.category, 'apartment'), or(...q.plan.split(',').map((p: string) => by[p])));
      }
      const fset: string[] | null = q.finish ? q.finish.split(',') : null;
      if (fset?.some((x) => !FINISH_IDS.includes(x))) throw new HttpError(422, 'validation', 'Неизвестная отделка');
      if (q.buildingId) w.push(eq(units.buildingId, q.buildingId));
      if (q.rooms) { w.push(inArray(units.rooms, q.rooms.split(',').map(Number))); w.push(eq(units.category, 'apartment')); } // v1.4: только квартиры
      if (q.floorMin !== undefined) w.push(gte(units.floor, q.floorMin));
      if (q.floorMax !== undefined) w.push(lte(units.floor, q.floorMax));
      if (q.priceMin !== undefined) w.push(gte(units.price, q.priceMin));
      if (q.priceMax !== undefined) w.push(lte(units.price, q.priceMax));
      if (q.areaMin !== undefined) w.push(gte(units.area, q.areaMin));
      if (q.areaMax !== undefined) w.push(lte(units.area, q.areaMax));
      if (q.mortgage) {
        if (!programs.some((p) => p.id === q.mortgage)) throw new HttpError(422, 'validation', 'Неизвестная программа ипотеки');
        w.push(dsql`${units.mortgage} @> ${JSON.stringify([q.mortgage])}::jsonb`);
      }
      const where = and(...w);
      const order = [asc(units.buildingId), asc(units.floor), asc(units.idx), asc(units.id)];
      const [bi, fc] = await Promise.all([binfo(eq(buildings.complexId, cid)), fcOf(cx)]);
      const vq: string[] | null = q.views ? q.views.split(',') : null; // v1.13
      const lines: string[] | null = q.line ? q.line.split(',') : null;
      if (q.program || q.method || fset || q.kitchen || lines || vq || q.liquid !== undefined) {
        // v1.9: фильтры по вычисляемому Unit.financing — считаем по всем объектам выборки, затем страница
        if (q.program && !fc.catalog.programs.some((p: any) => p.id === q.program)) throw new HttpError(422, 'validation', 'Неизвестная программа каталога');
        const all = (await db.select().from(units).where(where).orderBy(...order)).map((u) => uOut(u, bi, fc))
          .filter((u) => !fset || fset.some((x) => u.finishPrices?.[x] != null))
          .filter((u) => (!q.kitchen || u.kitchen === q.kitchen) && (!lines || lines.includes(u.line ?? '')) && (!vq || u.views!.some((v) => vq.includes(v))) && (q.liquid === undefined || u.liquid === q.liquid)) // v1.12
          .filter((u) => (!q.program || u.financing.programs.includes(q.program)) && (!q.method || u.financing.methods.includes(q.method)));
        return { items: all.slice(q.offset, q.offset + q.limit), total: all.length, limit: q.limit, offset: q.offset };
      }
      const [items, [{ n }]] = await Promise.all([
        db.select().from(units).where(where).orderBy(...order).limit(q.limit).offset(q.offset),
        db.select({ n: dsql<number>`count(*)::int` }).from(units).where(where),
      ]);
      return { items: items.map((u) => uOut(u, bi, fc)), total: n, limit: q.limit, offset: q.offset };
    });
    r.get('/units/:id', async (req) => {
      const [u] = await db.select().from(units).where(eq(units.id, (req.params as any).id));
      if (!u) throw new HttpError(404, 'not_found', 'Объект не найден');
      const [cx] = await db.select({ finance: complexes.finance }).from(complexes).where(eq(complexes.id, u.complexId));
      return uOut(u, await binfo(eq(buildings.id, u.buildingId)), await fcOf(cx));
    });
    r.put('/units/:id', { ...editor, schema: { body: UNIT_BODY } }, async (req) => {
      const { id } = req.params as any; const body = req.body as any;
      const [u] = await db.select().from(units).where(eq(units.id, id));
      if (!u) throw new HttpError(404, 'not_found', 'Объект не найден');
      if (Array.isArray(body.mortgageOverride) && body.mortgageOverride.some((m: string) => !programs.some((p) => p.id === m)))
        throw new HttpError(422, 'validation', 'Неизвестная программа ипотеки в mortgageOverride');
      const catalog = await catalogOf();
      if (Array.isArray(body.quotas) && body.quotas.some((x: string) => !catalog.quotas.some((q: any) => q.id === x)))
        throw new HttpError(422, 'validation', 'Неизвестная квота в quotas');
      const patch: Partial<typeof units.$inferInsert> = {};
      for (const k of ['status', 'price', 'area', 'rooms', 'purpose', 'view', 'mortgageOverride', 'quotas'] as const) if (k in body) (patch as any)[k] = body[k];
      const merged = { ...u, ...patch };
      patch.mortgage = merged.mortgageOverride ?? computeMortgage(merged);
      const [row] = await db.update(units).set(patch).where(eq(units.id, id)).returning();
      await touch(u.complexId); await log(req, 'update', 'unit', id, u.complexId);
      const [cx] = await db.select({ finance: complexes.finance }).from(complexes).where(eq(complexes.id, u.complexId));
      return uOut(row, await binfo(eq(buildings.id, row.buildingId)), { catalog, cfin: cx?.finance ?? null });
    });

    // ---- район ----
    const evals = (b: any) => ({ type: b.type, name: b.name, x: b.x, z: b.z, rot: b.rot ?? 0, css: b.css ?? null, customCss: b.customCss ?? null, model: b.model ?? null, w: b.w ?? null, d: b.d ?? null, floors: b.floors ?? null });
    r.post('/complexes/:cid/env', { ...editor, schema: { body: ENV_BODY } }, async (req, reply) => {
      const { cid } = req.params as any; await needComplex(cid);
      const [e] = await db.insert(env).values({ id: newId('e'), complexId: cid, ...evals(req.body) }).returning();
      await touch(cid); await log(req, 'create', 'env', e.id, cid);
      return reply.status(201).send(eOut(e));
    });
    r.put('/env/:id', { ...editor, schema: { body: ENV_BODY } }, async (req) => {
      const [e] = await db.update(env).set(evals(req.body)).where(eq(env.id, (req.params as any).id)).returning();
      if (!e) throw new HttpError(404, 'not_found', 'Объект района не найден');
      await touch(e.complexId); await log(req, 'update', 'env', e.id, e.complexId);
      return eOut(e);
    });
    r.delete('/env/:id', editor, async (req, reply) => {
      const [e] = await db.delete(env).where(eq(env.id, (req.params as any).id)).returning();
      if (!e) throw new HttpError(404, 'not_found', 'Объект района не найден');
      await touch(e.complexId); await log(req, 'delete', 'env', e.id, e.complexId);
      return reply.status(204).send();
    });

    // ---- заявки ----
    const lOut = (l: typeof leads.$inferSelect, unitLabel: string | null = null) => ({ id: l.id, complexId: l.complexId, unitId: l.unitId, name: l.name, phone: l.phone, comment: l.comment, finish: l.finish as any, finance: (l.finance ?? null) as any, unitLabel, createdAt: iso(l.createdAt) });
    r.post('/leads', { schema: { body: LEAD_BODY }, config: { rateLimit: { max: config.leadsRateLimit, timeWindow: '1 minute' } } }, async (req, reply) => {
      const b = req.body as any;
      const [u] = await db.select({ complexId: units.complexId, label: units.label }).from(units).where(eq(units.id, b.unitId));
      if (!u) throw new HttpError(404, 'not_found', 'Объект не найден');
      const [l] = await db.insert(leads).values({ id: newId('l'), complexId: u.complexId, unitId: b.unitId, name: b.name, phone: b.phone, comment: b.comment ?? null, finish: b.finish ?? null, finance: b.finance ?? null }).returning();
      await log(req, 'create', 'lead', l.id, u.complexId);
      return reply.status(201).send(lOut(l, u.label));
    });
    r.get('/leads', { ...editor, schema: { querystring: { type: 'object', properties: { complexId: { type: 'string' } } } } }, async (req) => {
      const { complexId } = req.query as any;
      const rows = await db.select().from(leads).where(complexId ? eq(leads.complexId, complexId) : undefined).orderBy(desc(leads.createdAt));
      const ids = [...new Set(rows.map((l) => l.unitId))];
      const lab = new Map<string, string | null>();
      for (let i = 0; i < ids.length; i += 1000) for (const x of await db.select({ id: units.id, label: units.label }).from(units).where(inArray(units.id, ids.slice(i, i + 1000)))) lab.set(x.id, x.label);
      return rows.map((l) => lOut(l, lab.get(l.unitId) ?? null));
    });

    // ---- файлы ----
    const aOut = (req: FastifyRequest, a: typeof assets.$inferSelect): S['Asset'] =>
      ({ id: a.id, complexId: a.complexId, kind: a.kind as any, filename: a.filename, url: urlOf(req, a.path), size: a.size });
    r.get('/complexes/:cid/assets', { schema: { querystring: { type: 'object', properties: { kind: { enum: ['render', 'model', 'pano', 'css'] } } } } }, async (req) => {
      const { cid } = req.params as any; const { kind } = req.query as any; await needComplex(cid);
      const rows = await db.select().from(assets).where(and(eq(assets.complexId, cid), kind ? eq(assets.kind, kind) : undefined)).orderBy(asc(assets.filename));
      return rows.map((a) => aOut(req, a));
    });
    r.post('/complexes/:cid/assets', editor, async (req, reply) => {
      const { cid } = req.params as any; await needComplex(cid);
      let kind = '', file: { name: string; buf: Buffer } | null = null;
      for await (const part of req.parts()) {
        if (part.type === 'file') file = { name: part.filename, buf: await part.toBuffer() };
        else if (part.fieldname === 'kind') kind = String(part.value);
      }
      if (!ASSET_EXT[kind]) throw new HttpError(422, 'validation', 'kind: render | model | pano | css');
      if (!file) throw new HttpError(422, 'validation', 'Нужен файл');
      const ext = path.extname(file.name).toLowerCase();
      if (!ASSET_EXT[kind].includes(ext)) throw new HttpError(415, 'unsupported', `Тип файла не допускается для ${kind}`);
      if (ext === '.glb' && file.buf.subarray(0, 4).toString('latin1') !== 'glTF') throw new HttpError(415, 'unsupported', 'Не похоже на GLB');
      const id = newId('f'), rel = `${cid}/${id}${ext}`;
      await mkdir(path.join(config.assetsDir, cid), { recursive: true });
      await writeFile(path.join(config.assetsDir, rel), file.buf);
      const [a] = await db.insert(assets).values({ id, complexId: cid, kind, filename: path.basename(file.name), path: rel, size: file.buf.length }).returning();
      await log(req, 'create', 'asset', id, cid);
      return reply.status(201).send(aOut(req, a));
    });
    r.delete('/assets/:id', editor, async (req, reply) => {
      const [a] = await db.delete(assets).where(eq(assets.id, (req.params as any).id)).returning();
      if (!a) throw new HttpError(404, 'not_found', 'Файл не найден');
      await unlink(path.join(config.assetsDir, a.path)).catch(() => {});
      await log(req, 'delete', 'asset', a.id, a.complexId);
      return reply.status(204).send();
    });
    // Файлы публичны; CORS — чтобы кадры и манифесты грузились текстурами и fetch с другого origin (dev-серверы фронтов)
    await r.register(fstatic, { root: config.assetsDir, prefix: '/files/', decorateReply: false, setHeaders: (reply) => reply.header('Access-Control-Allow-Origin', '*') });

    // ---- серверный рендер (contract/renderer-api.md) ----
    const jOut = (req: FastifyRequest, j: typeof renderJobs.$inferSelect): S['RenderJob'] => ({
      id: j.id, complexId: j.complexId, kind: j.kind as any, state: j.state as any, quality: j.quality as any, progress: j.progress,
      geometryHash: j.geometryHash, error: j.error, createdAt: iso(j.createdAt), finishedAt: j.finishedAt ? iso(j.finishedAt) : null,
      manifestUrl: j.state === 'done' && j.manifestPath ? urlOf(req, j.manifestPath) : null,
    });
    r.post('/complexes/:cid/render-jobs', { ...editor, schema: { body: RENDER_JOB_BODY } }, async (req, reply) => {
      const { cid } = req.params as any; await needComplex(cid);
      if (!config.rendererUrl) throw new HttpError(501, 'unsupported', 'Серверный рендер не настроен: задайте RENDERER_URL');
      const { kind, quality = 'preview' } = req.body as { kind: 'frames' | 'panos'; quality?: 'preview' | 'final' };
      const { complex, item } = await exportComplex(cid);
      const j = await createRenderJob({ complexId: cid, kind, quality, geometryHash: complex.geometryHash, baseUrl: publicBase(req), snapshot: item });
      await log(req, 'create', 'render-job', j.id, cid);
      return reply.status(202).send(jOut(req, j));
    });
    r.get('/complexes/:cid/render-jobs', async (req) => {
      const { cid } = req.params as any; await needComplex(cid);
      const rows = await db.select().from(renderJobs).where(eq(renderJobs.complexId, cid)).orderBy(desc(renderJobs.createdAt), desc(renderJobs.seq)).limit(100);
      return rows.map((j) => jOut(req, j));
    });
    r.get('/render-jobs/:id', editor, async (req) => {
      const [j] = await db.select().from(renderJobs).where(eq(renderJobs.id, (req.params as any).id));
      if (!j) throw new HttpError(404, 'not_found', 'Задача не найдена');
      return jOut(req, j);
    });

    // ---- журнал ----
    r.get('/audit', { ...admin, schema: { querystring: { type: 'object', properties: { complexId: { type: 'string' }, limit: { type: 'integer', minimum: 1, maximum: 500, default: 100 } } } } }, async (req) => {
      const { complexId, limit } = req.query as any;
      const rows = await db.select().from(audit).where(complexId ? eq(audit.complexId, complexId) : undefined).orderBy(desc(audit.seq)).limit(limit);
      return rows.map((a): S['AuditEntry'] => ({ id: a.id, at: iso(a.at), user: a.user, action: a.action as any, entity: a.entity, entityId: a.entityId, complexId: a.complexId }));
    });
  }, { prefix: '/api/v1' });

  app.addHook('onClose', async () => stopRenderPoller());
  startRenderPoller();
  return app;
}
