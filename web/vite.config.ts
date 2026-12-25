import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';

// Общий модуль объектов района (прототип и витрина): frontend-proto/js/shared, в Docker копируется рядом с web/
const shared = fileURLToPath(new URL('../frontend-proto/js/shared', import.meta.url));

// Бэкенд для dev-сервера: любой стек по контракту (S2 — :8002, S3 — :8003)
const api = process.env.ZHK_API ?? 'http://127.0.0.1:8003';
const proxy = { '/api': api, '/static': api, '/proto': api };

// Сборка для оболочки Capacitor: VITE_NATIVE=1 — относительные пути и hash-роутер, результат в web/dist-native (mobile/capacitor.config.ts → webDir)
const native = process.env.VITE_NATIVE === '1';

/** Печатает версию сборки в service worker, чтобы браузер видел новый sw.js и обновлял кэш оболочки. */
function stampServiceWorker(outDir: string): Plugin {
  return {
    name: 'zhk-sw-stamp',
    apply: 'build',
    closeBundle() {
      const f = resolve(outDir, 'sw.js');
      if (!existsSync(f)) return;
      writeFileSync(f, readFileSync(f, 'utf8').replace('__BUILD__', Date.now().toString(36)));
    },
  };
}
// Сборка без сервера: VITE_DEMO=1 — снимок ответов API, текстуры и модели лежат рядом со страницей, результат в web/dist-demo (любой статический хостинг)
const demo = process.env.VITE_DEMO === '1';
function demoData(outDir: string): Plugin {
  return {
    name: 'zhk-demo-data',
    apply: 'build',
    transformIndexHtml: (html) => html.replace('<title>ЖК — выбор квартиры</title>', `<title>ЖК Панорама — демо</title>
    <meta name="robots" content="noindex" />
    <meta name="claude:search" content="Демо 3D-витрины жилых комплексов: модель района, фильтры квартир и коммерции, вид из окна, технические данные квартиры, ипотечный калькулятор, паркинг, заявки и админка. Работает на телефоне без сервера, правки хранятся на устройстве." />`),
    closeBundle() {
      const web = fileURLToPath(new URL('.', import.meta.url));
      const d = JSON.parse(gunzipSync(readFileSync(resolve(web, 'demo/api.json.gz'))).toString('utf8')) as { complexes: unknown; common: unknown; complex: Record<string, unknown>; units: Record<string, unknown> };
      const to = resolve(web, outDir, 'demo');
      mkdirSync(to, { recursive: true });
      const put = (name: string, v: unknown) => writeFileSync(resolve(to, `${name}.json`), JSON.stringify(v));
      put('complexes', d.complexes);
      put('common', d.common);
      for (const [id, c] of Object.entries(d.complex)) put(`complex-${id}`, c);
      for (const [id, u] of Object.entries(d.units)) put(`units-${id}`, u);
      cpSync(resolve(web, '../assets/textures'), resolve(web, outDir, 'static/textures'), { recursive: true, filter: (f) => !/[\\/]2k$/.test(f) }); // версии 2k витрина не загружает
      // модели — текстом, один файл на набор (base64 в JSON): часть хостингов не отдаёт .glb, src/demo/server.ts разворачивает их обратно
      cpSync(resolve(web, '../assets/models'), resolve(web, outDir, 'static/models'), { recursive: true, filter: (f) => !f.endsWith('.glb') && !/[\\/]previews$/.test(f) });
      for (const set of readdirSync(resolve(web, '../assets/models'))) {
        const dir = resolve(web, '../assets/models', set);
        const pack = Object.fromEntries(readdirSync(dir).filter((f) => f.endsWith('.glb')).map((f) => [f, readFileSync(resolve(dir, f)).toString('base64')]));
        writeFileSync(resolve(web, outDir, 'static/models', set, 'models.json'), JSON.stringify(pack));
      }
      writeFileSync(resolve(web, outDir, '.nojekyll'), '');
    },
  };
}
const outDir = native ? 'dist-native' : demo ? 'dist-demo' : 'dist';

export default defineConfig({
  base: native || demo ? './' : '/app/',
  // Отдельный кэш на каждый dev-сервер, если их запущено несколько (VITE_CACHE_DIR)
  cacheDir: process.env.VITE_CACHE_DIR ?? 'node_modules/.vite',
  plugins: [react(), tailwindcss(), stampServiceWorker(outDir), ...(demo ? [demoData(outDir)] : [])],
  resolve: { alias: { '@shared': shared } },
  server: { host: '127.0.0.1', port: Number(process.env.PORT ?? 5173), strictPort: true, proxy, fs: { allow: ['..'] } },
  preview: { host: '127.0.0.1', port: Number(process.env.PORT ?? 4173), strictPort: true, proxy },
  build: { outDir, chunkSizeWarningLimit: 1600, sourcemap: false },
});
