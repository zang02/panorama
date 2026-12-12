import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';

// Общий модуль объектов района (прототип и витрина): frontend-proto/js/shared, в Docker копируется рядом с web/
const shared = fileURLToPath(new URL('../frontend-proto/js/shared', import.meta.url));

// Бэкенд для dev-сервера: любой стек по контракту (S2 — :8002, S3 — :8003)
const api = process.env.ZHK_API ?? 'http://127.0.0.1:8003';
const proxy = { '/api': api, '/static': api, '/proto': api };

export default defineConfig({
  base: '/app/',
  // Отдельный кэш на каждый dev-сервер, если их запущено несколько (VITE_CACHE_DIR)
  cacheDir: process.env.VITE_CACHE_DIR ?? 'node_modules/.vite',
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@shared': shared } },
  server: { host: '127.0.0.1', port: Number(process.env.PORT ?? 5173), strictPort: true, proxy, fs: { allow: ['..'] } },
  preview: { host: '127.0.0.1', port: Number(process.env.PORT ?? 4173), strictPort: true, proxy },
  build: { outDir: 'dist', chunkSizeWarningLimit: 1600, sourcemap: false },
});
