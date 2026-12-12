# BE3 — стек S3 (TypeScript), шаги 1–3

## Сделано
- Шаг 1 (принят ранее): `env.model`, валидация RenderJobInput, `GET /complexes/{id}/render-jobs`, поля RenderJob 1.1, 501 без `RENDERER_URL`.
- Шаг 2: `src/render.ts` + подключение в `app.ts`. `POST render-jobs` пишет задачу в БД (queued, geometryHash, снимок экспорта) и отправляет `POST /jobs` в сервис; фоновый опрос в БД-состоянии переживает перезапуск; файлы (кадры — render, панорамы — pano) -> ассеты, манифест переписан на абсолютные URL и сохранён как `render-<jobId>.json`, `manifestUrl` записан; хранятся 2 последних набора на ЖК и kind; ЖК удалён -> failed; сервис недоступен -> failed с причиной (при создании сразу, при опросе после `RENDERER_TIMEOUT`, 60 с).
- Шаг 3: Dockerfile (контекст = корень репо, двухэтапный, `tsc` -> `node dist/index.js` без tsx, пользователь node, `/data/assets`, HEALTHCHECK `/api/v1/health`, `PORT` по умолчанию 8003, статика фронтендов не в образе), `Dockerfile.dockerignore` (только contract/ и стек) и `.dockerignore`, docker-compose.yml стека (renderer закомментирован: `services/renderer/Dockerfile` ещё нет), README, `.env.example`.
- За nginx: `TRUST_PROXY` (по умолчанию выключен; true или список подсетей) -> Fastify trustProxy: реальный IP для лимита `/leads`, абсолютные URL ассетов и манифестов из X-Forwarded-Proto/Host (проверено: при включённом — `https://zhk.example.com/...`, при выключенном заголовки игнорируются). `PUBLIC_URL` имеет приоритет.
- Скрипты: `npm run dev` (tsx), `build`, `start` (node dist).

## Тесты (contract, 42 шт.)
- Без `RENDERER_URL` (скомпилированный dist): 41 passed, 1 skipped.
- С заглушкой `fake_renderer.py --port 8492` и `RENDERER_URL`: 42 passed; тест жизненного цикла рендера ≈ 4,1 с.
- Вручную: перезапуск бэкенда посреди задачи — задача дошла до done; рендер остановлен — POST даёт failed «Сервис рендера недоступен (ECONNREFUSED)».

## Схема БД
Миграция `drizzle/0001_v11_env_model_render_jobs.sql`: `env.model`, таблица `render_jobs` (state, progress, remote_id, snapshot, base_url, manifest_path), `assets.job_id`.

## Не сделано / проблемы
- Образ Docker не собирался и compose не запускался (Docker Hub закрыт); проверена только компиляция и запуск `dist` локально.
- Опрос рассчитан на один экземпляр API. Реальный сервис рендера (Blender) не проверялся — только заглушка.
- Лимит `/leads` по реальному IP проверен только на передаче X-Forwarded-For (не на срабатывании 429).

## Правки в чужих зонах
- Корневой compose: при `TRUST_PROXY: "true"` nginx должен передавать `X-Forwarded-For/Proto/Host`; когда появится `services/renderer/Dockerfile`, образ api-s3 менять не нужно.
