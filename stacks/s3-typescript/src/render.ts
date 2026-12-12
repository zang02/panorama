/**
 * Оркестрация серверного рендера по contract/renderer-api.md.
 *
 * Задача сначала сохраняется в БД (queued, geometryHash и снимок экспорта ЖК), затем уходит в сервис рендера.
 * Фоновый опрос переносит state и progress, после done скачивает файлы в ассеты (кадры — render, панорамы — pano),
 * переписывает ссылки манифеста на абсолютные URL и сохраняет его ассетом render-<jobId>.json. На ЖК и kind
 * хранятся два последних готовых набора. Незавершённые задачи подхватываются после перезапуска бэкенда:
 * всё состояние — в таблице render_jobs. Опрос рассчитан на один экземпляр бэкенда.
 */
import path from 'node:path';
import { mkdir, rm, unlink, writeFile } from 'node:fs/promises';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { db, config, newId, filesUrl, ASSET_EXT } from './lib.ts';
import { assets, complexes, renderJobs } from './db/schema.ts';

export type RenderJobRow = typeof renderJobs.$inferSelect;
type JobInput = Pick<RenderJobRow, 'complexId' | 'kind' | 'quality' | 'geometryHash' | 'baseUrl'> & { snapshot: unknown };
/** Ответ GET /jobs/{id} сервиса рендера. */
type Remote = { id?: string; state?: string; progress?: number; error?: string | null; files?: unknown };

const ACTIVE = ['queued', 'running'];
const KEEP_SETS = 2;
const IDLE_POLL_MS = 5000;
const SUBMIT_TIMEOUT_MS = 10_000, POLL_TIMEOUT_MS = 10_000, FILE_TIMEOUT_MS = 120_000;
const COMPLEX_GONE = 'ЖК удалён во время рендера';

/** Сервис рендера не ответил (сеть, таймаут, 5xx): ошибка временная, задача повторяется. */
class Unavailable extends Error {}
/** Сервис ответил, но результат принять нельзя: задача завершается с этой ошибкой. */
class Rejected extends Error {}

const reason = (e: unknown) => {
  const err = e as { name?: string; message?: string; cause?: { code?: string } };
  return err.cause?.code ?? (err.name === 'TimeoutError' ? 'таймаут' : err.message ?? String(e));
};
const discard = (res: Response) => { res.body?.cancel().catch(() => {}); };
const remoteMessage = async (res: Response) => {
  const j = (await res.json().catch(() => null)) as { message?: string; error?: { message?: string } } | null;
  return j?.message ?? j?.error?.message ?? `HTTP ${res.status}`;
};

async function call(method: string, p: string, opts: { body?: unknown; timeoutMs?: number } = {}): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(config.rendererUrl + p, {
      method, signal: AbortSignal.timeout(opts.timeoutMs ?? POLL_TIMEOUT_MS),
      ...(opts.body !== undefined ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(opts.body) } : {}),
    });
  } catch (e) {
    throw new Unavailable(`Сервис рендера недоступен (${reason(e)})`);
  }
  if (res.status >= 500) { discard(res); throw new Unavailable(`Сервис рендера недоступен (HTTP ${res.status})`); }
  return res;
}

const jobPath = (remoteId: string) => `/jobs/${encodeURIComponent(remoteId)}`;
/** Удалить задачу в сервисе рендера (освобождает его файлы); ошибки не важны. */
function dropRemote(remoteId: string | null) {
  if (remoteId && config.rendererUrl) call('DELETE', jobPath(remoteId)).then(discard, () => {});
}
const progressOf = (r: Remote) => Math.round(Math.min(0.99, Math.max(0, Number(r.progress) || 0)) * 1000) / 1000;
const whereActive = (id: string) => and(eq(renderJobs.id, id), inArray(renderJobs.state, ACTIVE));

/** Начало недоступности сервиса для задачи: после config.rendererTimeoutMs задача failed. */
const downSince = new Map<string, number>();

async function fail(j: RenderJobRow, error: string, cancelRemote = false) {
  downSince.delete(j.id);
  await db.update(renderJobs).set({ state: 'failed', error, finishedAt: new Date(), snapshot: null }).where(whereActive(j.id));
  if (cancelRemote) dropRemote(j.remoteId);
}

async function unavailable(j: RenderJobRow, e: Unavailable) {
  const since = downSince.get(j.id) ?? Date.now();
  downSince.set(j.id, since);
  if (Date.now() - since >= config.rendererTimeoutMs) await fail(j, `${e.message}: нет ответа дольше ${Math.round(config.rendererTimeoutMs / 1000)} с`);
}

/** Отправка в сервис. grace=false — недоступность сразу завершает задачу (ответ на POST), true — терпим до таймаута. */
async function submit(j: RenderJobRow, grace: boolean) {
  if (!j.snapshot) return fail(j, 'Нет снимка ЖК для сервиса рендера');
  try {
    const res = await call('POST', '/jobs', {
      body: { kind: j.kind, quality: j.quality, geometryHash: j.geometryHash, complex: j.snapshot }, timeoutMs: SUBMIT_TIMEOUT_MS,
    });
    if (!res.ok) return fail(j, `Сервис рендера отклонил задачу: ${await remoteMessage(res)}`);
    const r = (await res.json()) as Remote;
    if (!r.id) return fail(j, 'Сервис рендера не вернул id задачи');
    downSince.delete(j.id);
    const upd = await db.update(renderJobs).set({ remoteId: r.id, state: r.state === 'running' ? 'running' : 'queued', progress: progressOf(r) })
      .where(whereActive(j.id)).returning({ id: renderJobs.id });
    if (!upd.length) dropRemote(r.id); // задачу успели завершить (например, удалили ЖК)
  } catch (e) {
    if (!(e instanceof Unavailable)) throw e;
    return grace ? unavailable(j, e) : fail(j, e.message);
  }
}

async function poll(j: RenderJobRow & { remoteId: string }) {
  const res = await call('GET', jobPath(j.remoteId));
  if (res.status === 404) { discard(res); return fail(j, 'Сервис рендера не знает задачу (сервис перезапущен или задача удалена)'); }
  if (!res.ok) return fail(j, `Сервис рендера: ${await remoteMessage(res)}`, true);
  const r = (await res.json()) as Remote;
  downSince.delete(j.id);
  if (r.state === 'failed') return fail(j, `Рендер не удался: ${r.error || 'сервис не сообщил причину'}`, true);
  if (r.state === 'done') return ingest(j, r);
  const state = r.state === 'running' ? 'running' : 'queued', progress = progressOf(r);
  if (state !== j.state || progress !== j.progress) await db.update(renderJobs).set({ state, progress }).where(whereActive(j.id));
}

/** Относительный путь файла из сервиса: только безопасные сегменты, без «..» и абсолютных путей. */
const SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const safeRel = (f: string) => {
  const segs = f.split('/');
  return segs.length <= 4 && segs.every((s) => SEGMENT.test(s)) ? segs.join('/') : null;
};

async function fetchFile(remoteId: string, f: string): Promise<Buffer> {
  const res = await call('GET', `${jobPath(remoteId)}/files/${f.split('/').map(encodeURIComponent).join('/')}`, { timeoutMs: FILE_TIMEOUT_MS });
  if (!res.ok) { discard(res); throw new Rejected(`файл ${f} не отдан сервисом (HTTP ${res.status})`); }
  return Buffer.from(await res.arrayBuffer());
}

/** Ссылки на кадры (frames: list[].img) и панорамы (panos: points[].file) — на абсолютные URL ассетов. */
function rewriteManifest(m: unknown, j: RenderJobRow, urls: Map<string, string>) {
  if (!m || typeof m !== 'object' || Array.isArray(m)) throw new Rejected('манифест — не JSON-объект');
  const man = m as Record<string, unknown>;
  const [listKey, fileKey] = j.kind === 'frames' ? ['list', 'img'] : ['points', 'file'];
  const items = man[listKey];
  if (!Array.isArray(items) || !items.length) throw new Rejected(`в манифесте нет ${listKey}`);
  for (const it of items as Record<string, unknown>[]) {
    const url = urls.get(String(it?.[fileKey]));
    if (!url) throw new Rejected(`манифест ссылается на отсутствующий файл ${String(it?.[fileKey])}`);
    it[fileKey] = url;
  }
  man.hash ??= j.geometryHash;
}

/** Задача done в сервисе: файлы — в ассеты, манифест — ассетом, задача — done, старые наборы — удалить. */
async function ingest(j: RenderJobRow & { remoteId: string }, r: Remote) {
  const files = Array.isArray(r.files) ? r.files.filter((f): f is string => typeof f === 'string') : [];
  if (!files.includes('manifest.json')) return fail(j, 'В результате рендера нет manifest.json', true);
  const kind = j.kind === 'frames' ? 'render' : 'pano';
  const dirRel = `${j.complexId}/render-${j.id}`, manRel = `${dirRel}.json`;
  const dirAbs = path.join(config.assetsDir, dirRel), manAbs = path.join(config.assetsDir, manRel);
  const cleanup = () => Promise.all([rm(dirAbs, { recursive: true, force: true }), rm(manAbs, { force: true })]);
  try {
    let manifest: unknown;
    try { manifest = JSON.parse((await fetchFile(j.remoteId, 'manifest.json')).toString('utf8')); } catch (e) {
      throw e instanceof Unavailable || e instanceof Rejected ? e : new Rejected('manifest.json — не JSON');
    }
    const rows: (typeof assets.$inferInsert)[] = [];
    const urls = new Map<string, string>();
    for (const f of files) {
      const rel = f === 'manifest.json' ? null : safeRel(f);
      if (!rel || !ASSET_EXT[kind].includes(path.extname(rel).toLowerCase())) continue; // в ассеты — только изображения
      const buf = await fetchFile(j.remoteId, f);
      await mkdir(path.dirname(path.join(dirAbs, rel)), { recursive: true });
      await writeFile(path.join(dirAbs, rel), buf);
      rows.push({ id: newId('f'), complexId: j.complexId, kind, filename: `render-${j.id}-${path.basename(rel)}`, path: `${dirRel}/${rel}`, size: buf.length, jobId: j.id });
      urls.set(f, filesUrl(j.baseUrl, `${dirRel}/${rel}`));
    }
    rewriteManifest(manifest, j, urls);
    const manBuf = Buffer.from(JSON.stringify(manifest));
    await mkdir(path.dirname(manAbs), { recursive: true });
    await writeFile(manAbs, manBuf);
    rows.push({ id: newId('f'), complexId: j.complexId, kind, filename: `render-${j.id}.json`, path: manRel, size: manBuf.length, jobId: j.id });

    // Запись — одной транзакцией; блокировка строки ЖК не даёт удалить его, пока ассеты не записаны.
    const outcome = await db.transaction(async (tx) => {
      const [cur] = await tx.select({ state: renderJobs.state }).from(renderJobs).where(eq(renderJobs.id, j.id)).for('update');
      if (!cur || !ACTIVE.includes(cur.state)) return 'stale';
      const [cx] = await tx.select({ id: complexes.id }).from(complexes).where(eq(complexes.id, j.complexId)).for('share');
      if (!cx) return 'gone';
      for (let i = 0; i < rows.length; i += 500) await tx.insert(assets).values(rows.slice(i, i + 500));
      await tx.update(renderJobs).set({ state: 'done', progress: 1, error: null, finishedAt: new Date(), manifestPath: manRel, snapshot: null })
        .where(eq(renderJobs.id, j.id));
      return 'done';
    });
    if (outcome === 'gone') {
      await rm(path.join(config.assetsDir, j.complexId), { recursive: true, force: true });
      return fail(j, COMPLEX_GONE, true);
    }
    if (outcome === 'stale') { await cleanup(); return dropRemote(j.remoteId); }
  } catch (e) {
    await cleanup();
    if (e instanceof Unavailable) return unavailable(j, e);
    return fail(j, `Не удалось принять результат рендера: ${e instanceof Rejected ? e.message : reason(e)}`, true);
  }
  downSince.delete(j.id);
  dropRemote(j.remoteId);
  await prune(j.complexId, j.kind);
}

/** Удалить готовый набор: ассеты (строки и файлы) и саму задачу. */
async function dropSet(complexId: string, jobId: string) {
  const gone = await db.transaction(async (tx) => {
    const rows = await tx.delete(assets).where(eq(assets.jobId, jobId)).returning({ path: assets.path });
    await tx.delete(renderJobs).where(eq(renderJobs.id, jobId));
    return rows;
  });
  await Promise.all(gone.map((a) => unlink(path.join(config.assetsDir, a.path)).catch(() => {})));
  await rm(path.join(config.assetsDir, `${complexId}/render-${jobId}`), { recursive: true, force: true });
}

/** Хранить KEEP_SETS последних готовых наборов на ЖК и kind. */
async function prune(complexId: string, kind: string) {
  const done = await db.select({ id: renderJobs.id }).from(renderJobs)
    .where(and(eq(renderJobs.complexId, complexId), eq(renderJobs.kind, kind), eq(renderJobs.state, 'done')))
    .orderBy(desc(renderJobs.finishedAt), desc(renderJobs.seq));
  for (const old of done.slice(KEEP_SETS)) await dropSet(complexId, old.id);
}

async function step(j: RenderJobRow) {
  const [cx] = await db.select({ id: complexes.id }).from(complexes).where(eq(complexes.id, j.complexId));
  if (!cx) return fail(j, COMPLEX_GONE, true);
  try {
    if (!j.remoteId) return await submit(j, true);
    return await poll({ ...j, remoteId: j.remoteId });
  } catch (e) {
    if (e instanceof Unavailable) return unavailable(j, e);
    throw e;
  }
}

// ---------- фоновый опрос ----------
const inFlight = new Set<string>(); // задачи, которые сейчас обрабатываются (обработчик POST или опрос)
let timer: NodeJS.Timeout | undefined;
let running = false, busy = false, again = false;

function schedule(ms: number) {
  if (!running) return;
  clearTimeout(timer);
  timer = setTimeout(tick, ms);
}
function wake() {
  if (busy) again = true;
  else schedule(0);
}

async function tick() {
  busy = true;
  let active = 0;
  try {
    const jobs = await db.select().from(renderJobs).where(inArray(renderJobs.state, ACTIVE)).orderBy(asc(renderJobs.seq));
    active = jobs.length;
    for (const j of jobs) {
      if (!running) break;
      if (inFlight.has(j.id)) continue;
      inFlight.add(j.id);
      try { await step(j); } catch (e) { console.error(`[render] задача ${j.id}:`, e); } finally { inFlight.delete(j.id); }
    }
  } catch (e) {
    console.error('[render] опрос задач:', e);
  } finally {
    busy = false;
    const next = again ? 0 : active ? config.renderPollMs : IDLE_POLL_MS;
    again = false;
    schedule(next);
  }
}

/** Запуск опроса (если задан RENDERER_URL): сразу подхватывает незавершённые задачи из БД. */
export function startRenderPoller() {
  if (!config.rendererUrl || running) return;
  running = true;
  schedule(0);
}
export function stopRenderPoller() {
  running = false;
  clearTimeout(timer);
}

/** Создать задачу: запись в БД, затем отправка в сервис. Сервис недоступен — задача сразу failed с причиной. */
export async function createRenderJob(input: JobInput): Promise<RenderJobRow> {
  const id = newId('rj');
  inFlight.add(id);
  try {
    const [j] = await db.insert(renderJobs).values({ id, ...input, state: 'queued', progress: 0 }).returning();
    await submit(j, false);
    const [cur] = await db.select().from(renderJobs).where(eq(renderJobs.id, id));
    return cur;
  } finally {
    inFlight.delete(id);
    wake();
  }
}

/** ЖК удалён: незавершённые задачи — failed (и отмена в сервисе), готовые наборы удалены вместе с ассетами ЖК. */
export async function onComplexDeleted(complexId: string) {
  const active = await db.update(renderJobs).set({ state: 'failed', error: COMPLEX_GONE, finishedAt: new Date(), snapshot: null })
    .where(and(eq(renderJobs.complexId, complexId), inArray(renderJobs.state, ACTIVE))).returning({ id: renderJobs.id, remoteId: renderJobs.remoteId });
  for (const a of active) { downSince.delete(a.id); dropRemote(a.remoteId); }
  await db.delete(renderJobs).where(and(eq(renderJobs.complexId, complexId), eq(renderJobs.state, 'done')));
}
