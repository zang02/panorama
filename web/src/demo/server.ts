/* Демо-сборка без сервера (VITE_DEMO=1): ответы API контракта отдаёт сам браузер из снимка (web/demo/api.json.gz → demo/*.json),
   правки хранятся на этом устройстве (localStorage). Нужна, чтобы открыть приложение на телефоне по ссылке и поставить на экран «Домой».
   Поддержано: вся витрина, заявки, правки статуса/цены/квот объектов, объекты района, каталог ипотеки, название и условия ЖК.
   То, что считает сервер (корпуса, генерация квартир, загрузка файлов, рендер, импорт), отвечает 501 с понятным текстом. */
import type { AuditEntry, Building, Complex, ComplexSummary, EnvObject, Lead, LeadInput, Unit, UnitInput } from '../api/client';

const KEY = 'zhk-demo-v1';
interface Saved {
  units: Record<string, UnitInput>;
  /** Насколько правки статусов изменили число свободных помещений ЖК. */
  free: Record<string, number>;
  leads: Lead[];
  audit: AuditEntry[];
  finance: unknown | null;
  env: Record<string, EnvObject[]>;
  complex: Record<string, Partial<Complex>>;
}
const empty = (): Saved => ({ units: {}, free: {}, leads: [], audit: [], finance: null, env: {}, complex: {} });
let saved: Saved = empty();
try {
  saved = { ...empty(), ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Saved>) };
} catch { /* хранилище недоступно — правки живут до закрытия страницы */ }
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* нет места или приватный режим */ } };

const real = window.fetch.bind(window);
const files = new Map<string, Promise<unknown>>();
/** Часть снимка: demo/<имя>.json рядом со страницей. */
function file<T>(name: string): Promise<T> {
  let p = files.get(name);
  if (!p) {
    p = real(`./demo/${name}.json`).then((r) => { if (!r.ok) throw new Error(`demo/${name}: ${r.status}`); return r.json(); });
    p.catch(() => files.delete(name));
    files.set(name, p);
  }
  return p as Promise<T>;
}

const json = (body: unknown, status = 200) => new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const fail = (status: number, code: string, message: string) => json({ error: { code, message } }, status);
const needServer = () => fail(501, 'demo', 'Это действие считает сервер. В демо-версии без сервера работают витрина, заявки, статусы и цены, ипотека и объекты района.');
const uid = (p: string) => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const log = (action: string, entity: string, entityId: string, complexId: string | null) => {
  saved.audit.unshift({ id: uid('au'), at: new Date().toISOString(), user: DEMO_USER.email, action, entity, entityId, complexId } as unknown as AuditEntry);
  saved.audit.length = Math.min(saved.audit.length, 200);
};
export const DEMO_USER = { id: 'demo', email: 'demo@zhk.local', role: 'admin' };

const summaries = () => file<ComplexSummary[]>('complexes');
const withEdits = (u: Unit): Unit => (saved.units[u.id] ? ({ ...u, ...saved.units[u.id] } as Unit) : u);
async function unitsOf(cid: string): Promise<Unit[]> {
  return (await file<Unit[]>(`units-${cid}`)).map(withEdits);
}
async function complexOf(cid: string): Promise<Complex> {
  const c = await file<Complex>(`complex-${cid}`);
  return { ...c, ...saved.complex[cid], env: saved.env[cid] ?? c.env };
}
async function find<T>(pick: (cid: string) => Promise<T | undefined>): Promise<[string, T] | null> {
  // сначала уже загруженные ЖК: без сети остальные части снимка могут быть недоступны
  const list = [...(await summaries())].sort((a, b) => Number(files.has(`units-${b.id}`)) - Number(files.has(`units-${a.id}`)));
  for (const c of list) {
    const hit = await pick(c.id);
    if (hit) return [c.id, hit];
  }
  return null;
}

const num = (q: URLSearchParams, k: string) => (q.get(k) == null || q.get(k) === '' ? null : Number(q.get(k)));
/** Фильтры списка объектов (их использует таблица админки): те же параметры, что у GET /complexes/{id}/units. */
function filterUnits(list: Unit[], q: URLSearchParams): Unit[] {
  const lim = (v: number, lo: string, hi: string) => (num(q, lo) == null || v >= num(q, lo)!) && (num(q, hi) == null || v <= num(q, hi)!);
  const one = (k: string, v: unknown) => !q.get(k) || q.get(k)!.split(',').includes(String(v));
  return list.filter((u) => one('category', u.category) && one('status', u.status) && one('buildingId', u.buildingId) && one('rooms', u.rooms) && one('floor', u.floor) && one('no', u.no)
    && lim(u.floor, 'floorMin', 'floorMax') && lim(u.price, 'priceMin', 'priceMax') && lim(u.area, 'areaMin', 'areaMax')
    && (!q.get('phase') || one('phase', (u as { phase?: string }).phase)) && (!q.get('program') || !!u.financing?.programs.includes(q.get('program')!)) && (!q.get('method') || !!u.financing?.methods.includes(q.get('method') as never)));
}

async function handle(method: string, path: string, q: URLSearchParams, body: () => Promise<Record<string, unknown>>): Promise<Response> {
  const s = path.split('/').filter(Boolean);
  if (path === '/health') return json({ status: 'ok' });
  if (path === '/auth/login') return json({ token: 'demo', user: DEMO_USER });
  if (path === '/auth/me') return json(DEMO_USER);
  if (path === '/finance') {
    if (method === 'GET') return json(saved.finance ?? (await file<Record<string, unknown>>('common'))['/finance']);
    if (method === 'PUT') { saved.finance = await body(); log('update', 'finance', 'finance', null); keep(); return json(saved.finance); }
  }
  if (method === 'GET' && ['/env-catalog', '/finishes', '/layouts', '/mortgage/programs'].includes(path)) return json((await file<Record<string, unknown>>('common'))[path]);
  if (path === '/audit') return json(saved.audit);
  if (path === '/leads') {
    if (method === 'GET') return json(q.get('complexId') ? saved.leads.filter((l) => l.complexId === q.get('complexId')) : saved.leads);
    const b = (await body()) as unknown as LeadInput;
    const phone = String(b.phone ?? '').trim();
    if (!String(b.name ?? '').trim() || phone.length < 5) return fail(422, 'validation', 'Укажите имя и телефон');
    const hit = b.unitId ? await find(async (c) => (await unitsOf(c)).find((u) => u.id === b.unitId)) : null;
    const lead = { ...b, id: uid('l'), complexId: hit?.[0] ?? '', createdAt: new Date().toISOString(), unitLabel: hit?.[1].label ?? null } as Lead;
    saved.leads.unshift(lead); keep();
    return json(lead, 201);
  }
  if (s[0] === 'complexes') {
    if (s.length === 1) {
      if (method !== 'GET') return needServer();
      return json((await summaries()).map((c) => ({ ...c, ...(saved.complex[c.id]?.name ? { name: saved.complex[c.id].name } : {}), freeCount: c.freeCount + (saved.free[c.id] ?? 0) })));
    }
    const cid = s[1];
    if (!(await summaries()).some((c) => c.id === cid)) return s[1] === 'import' ? needServer() : fail(404, 'not_found', 'Жилой комплекс не найден');
    if (s.length === 2) {
      if (method === 'GET') return json(await complexOf(cid));
      if (method === 'PUT') {
        const { name, geo, finance } = await body();
        saved.complex[cid] = { ...saved.complex[cid], ...(name ? { name } : {}), ...(geo !== undefined ? { geo } : {}), ...(finance !== undefined ? { finance } : {}) } as Partial<Complex>;
        log('update', 'complex', cid, cid); keep();
        return json(await complexOf(cid));
      }
      return needServer();
    }
    if (s[2] === 'units' && method === 'GET') {
      const all = filterUnits(await unitsOf(cid), q);
      const limit = num(q, 'limit') ?? 100, offset = num(q, 'offset') ?? 0;
      return json({ items: all.slice(offset, offset + limit), total: all.length, limit, offset });
    }
    if (method === 'GET' && (s[2] === 'assets' || s[2] === 'render-jobs')) return json([]);
    if (s[2] === 'env' && method === 'POST') {
      const e = { model: null, floors: null, w: null, d: null, rot: 0, ...(await body()), id: uid('e'), complexId: cid } as unknown as EnvObject;
      saved.env[cid] = [...(await complexOf(cid)).env, e]; log('create', 'env', e.id, cid); keep();
      return json(e, 201);
    }
    return needServer();
  }
  if (s[0] === 'units' && s.length === 2) {
    const hit = await find(async (c) => (await unitsOf(c)).find((u) => u.id === s[1]));
    if (!hit) return fail(404, 'not_found', 'Объект не найден');
    if (method === 'PUT') {
      const b = (await body()) as UnitInput;
      saved.units[s[1]] = { ...saved.units[s[1]], ...b };
      if (b.status) saved.free[hit[0]] = (saved.free[hit[0]] ?? 0) + Number(b.status === 'free') - Number(hit[1].status === 'free');
      // цена изменена вручную — цены отделок сдвигаются на ту же сумму, как на сервере
      if (b.price != null && hit[1].finishPrices) {
        const d = b.price - hit[1].price;
        (saved.units[s[1]] as Record<string, unknown>).finishPrices = Object.fromEntries(Object.entries(hit[1].finishPrices).map(([k, v]) => [k, v == null ? v : Math.round((v + d) * 10) / 10]));
      }
      log('update', 'unit', s[1], hit[0]); keep();
      return json({ ...hit[1], ...saved.units[s[1]] });
    }
    return method === 'GET' ? json(hit[1]) : needServer();
  }
  if (s[0] === 'env' && s.length === 2) {
    const hit = await find(async (c) => (await complexOf(c)).env.find((e) => e.id === s[1]));
    if (!hit) return fail(404, 'not_found', 'Объект района не найден');
    const list = (await complexOf(hit[0])).env;
    if (method === 'DELETE') { saved.env[hit[0]] = list.filter((e) => e.id !== s[1]); log('delete', 'env', s[1], hit[0]); keep(); return json(null, 204); }
    const next = { ...hit[1], ...(await body()), id: s[1] } as EnvObject;
    saved.env[hit[0]] = list.map((e) => (e.id === s[1] ? next : e)); log('update', 'env', s[1], hit[0]); keep();
    return json(next);
  }
  if (s[0] === 'buildings' && s.length === 2 && method === 'PUT') {
    const hit = await find(async (c) => (await complexOf(c)).buildings.find((b) => b.id === s[1]));
    if (!hit) return fail(404, 'not_found', 'Корпус не найден');
    const b = (await body()) as unknown as Building, old = hit[1] as unknown as Record<string, unknown>;
    // без сервера меняются только название, цвет, отделка фасада, стадия и срок сдачи: остальное пересчитывает квартиры
    const free = new Set(['name', 'color', 'material', 'groundMaterial', 'salesStage', 'deadline', 'frame']);
    if (Object.entries(b).some(([k, v]) => !free.has(k) && JSON.stringify(v ?? null) !== JSON.stringify(old[k] ?? null))) return needServer();
    const next = { ...hit[1], ...b };
    saved.complex[hit[0]] = { ...saved.complex[hit[0]], buildings: (await complexOf(hit[0])).buildings.map((x) => (x.id === s[1] ? next : x)) };
    log('update', 'building', s[1], hit[0]); keep();
    return json(next);
  }
  return needServer();
}

/** Вход в админку без пароля: данные только на этом устройстве. */
export function installDemo(): void {
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    const i = url.pathname.indexOf('/api/v1/');
    const own = url.host === location.host; // в оболочке iOS адрес capacitor://localhost, у него origin — null
    if (own && i >= 0) {
      const req = input instanceof Request ? input : new Request(url, init);
      try {
        return await handle(req.method, url.pathname.slice(i + 7), url.searchParams, () => req.json() as Promise<Record<string, unknown>>);
      } catch (e) {
        return fail(503, 'offline', `Не удалось прочитать данные демо: ${(e as Error).message}`);
      }
    }
    // /static/… лежит рядом со страницей, а сайт может открываться из подпапки
    const glb = own && url.pathname.match(/\/static\/models\/([\w-]+)\/([\w-]+\.glb)$/);
    if (glb) { // модели набора лежат одним файлом: static/models/<набор>/models.json → {имя: base64}
      try {
        const bin = atob((await file<Record<string, string>>(`../static/models/${glb[1]}/models`))[glb[2]]);
        return new Response(Uint8Array.from(bin, (c) => c.charCodeAt(0)), { headers: { 'Content-Type': 'model/gltf-binary' } });
      } catch {
        return new Response(null, { status: 404 });
      }
    }
    if (own && url.pathname.startsWith('/static/')) return real(`.${url.pathname}${url.search}`, init);
    return real(input, init);
  };
}
/** Забыть все правки и заявки, сделанные на этом устройстве. */
export function resetDemo(): void {
  saved = empty();
  try { localStorage.removeItem(KEY); } catch { /* недоступно */ }
}
