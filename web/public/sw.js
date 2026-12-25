/* Service worker «ЖК Панорама». Без внешних сервисов.
   - оболочка (index, офлайн-страница, манифест, иконки): кэшируется при установке, переходы — сеть сначала, офлайн — оболочка;
   - /assets/* (хэшированные файлы сборки): сначала кэш;
   - /static/textures|models (текстуры, модели): сначала кэш, потом сеть (долгоживущий кэш, не сбрасывается при обновлении);
   - /api/*: сначала сеть, при отсутствии сети — последний успешный ответ. Запросы с авторизацией (админка) и /auth/ не кэшируются. */
const BUILD = '__BUILD__';
const SHELL = `zhk-shell-${BUILD}`;
const ASSETS = 'zhk-assets';
const STATIC = 'zhk-static-v1';
const API = 'zhk-api-v1';
const LIMITS = { [ASSETS]: 220, [STATIC]: 320, [API]: 60 };
const SHELL_FILES = ['./', 'offline.html', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/emblem.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL).then((c) => c.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      // clients.claim() намеренно нет: страница, открытая до установки, остаётся без SW до следующей загрузки (без подмены ответов на лету)
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('zhk-shell-') && k !== SHELL).map((k) => caches.delete(k)))),
  );
});

async function trim(name) {
  const cache = await caches.open(name);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - LIMITS[name]; i++) await cache.delete(keys[i]);
}

async function put(name, request, response) {
  if (!response || !response.ok || response.type === 'opaque') return;
  const cache = await caches.open(name);
  await cache.put(request, response);
  await trim(name);
}

function withTimeout(promise, ms) {
  return Promise.race([promise, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
}

async function cacheFirst(event, name) {
  const request = event.request;
  const hit = await caches.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  event.waitUntil(put(name, request, res.clone())); // запись в кэш доживает до конца, даже если ответ уже отдан странице
  return res;
}

async function networkFirstApi(event) {
  const request = event.request;
  try {
    const res = await withTimeout(fetch(request), 10000);
    if (!request.headers.has('Authorization') && !new URL(request.url).pathname.includes('/auth/')) event.waitUntil(put(API, request, res.clone()));
    return res;
  } catch (e) {
    const hit = request.headers.has('Authorization') ? undefined : await caches.match(request);
    if (hit) return hit;
    return new Response(JSON.stringify({ error: { code: 'offline', message: 'Нет соединения с сервером' } }), {
      status: 503,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}

async function navigation(request) {
  try {
    const res = await withTimeout(fetch(request), 6000);
    if (res.ok) {
      const cache = await caches.open(SHELL);
      cache.put('./', res.clone());
    }
    return res;
  } catch (e) {
    return (await caches.match('./')) || (await caches.match('offline.html')) || Response.error();
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const scope = new URL(self.registration.scope);
  if (req.mode === 'navigate' && url.origin === location.origin && url.pathname.startsWith(scope.pathname)) {
    event.respondWith(navigation(req));
  } else if (url.origin === location.origin && url.pathname.startsWith(scope.pathname + 'assets/')) {
    event.respondWith(cacheFirst(event, ASSETS));
  } else if (/\/static\/(textures|models)\//.test(url.pathname)) {
    event.respondWith(cacheFirst(event, STATIC));
  } else if (url.origin === location.origin && url.pathname.startsWith(scope.pathname + 'demo/')) {
    event.respondWith(networkFirstApi(event)); // демо-сборка без сервера: снимок данных лежит рядом со страницей
  } else if (url.pathname.startsWith('/api/')) {
    event.respondWith(networkFirstApi(event));
  } else if (url.origin === location.origin && url.pathname.startsWith(scope.pathname) && SHELL_FILES.some((f) => f !== './' && url.pathname === scope.pathname + f)) {
    event.respondWith(caches.match(req).then((hit) => hit || fetch(req)));
  }
});
