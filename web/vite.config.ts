import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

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
const outDir = native ? 'dist-native' : 'dist';

export default defineConfig({
  base: native ? './' : '/app/',
  // Отдельный кэш на каждый dev-сервер, если их запущено несколько (VITE_CACHE_DIR)
  cacheDir: process.env.VITE_CACHE_DIR ?? 'node_modules/.vite',
  plugins: [react(), tailwindcss(), stampServiceWorker(outDir)],
  resolve: { alias: { '@shared': shared } },
  server: { host: '127.0.0.1', port: Number(process.env.PORT ?? 5173), strictPort: true, proxy, fs: { allow: ['..'] } },
  preview: { host: '127.0.0.1', port: Number(process.env.PORT ?? 4173), strictPort: true, proxy },
  build: { outDir, chunkSizeWarningLimit: 1600, sourcemap: false },
});
