# S3: TypeScript (Fastify 5 + Drizzle + postgres.js)

Бэкенд ЖК-платформы по `contract/openapi.yaml` 1.2. Порт `$PORT` (по умолчанию 8003), база `zhk_s3`.

## Запуск
```
npm install
export DATABASE_URL=postgres://zhk@127.0.0.1:5432/zhk_s3   # база должна существовать
npm run dev                  # tsx, без сборки
npm run build && npm start   # tsc -> dist/, затем node dist/index.js (как в Docker)
```
При старте применяются миграции drizzle, создаются пользователи и демо-ЖК «Аврора».

Тесты: `cd ../../contract && ZHK_BASE_URL=http://127.0.0.1:8003/api/v1 python3 -m pytest -q`

## Переменные окружения
| Переменная | По умолчанию | Назначение |
| --- | --- | --- |
| `PORT`, `HOST` | 8003, 0.0.0.0 | адрес |
| `DATABASE_URL` | `postgres://zhk@127.0.0.1:5432/zhk_s3` | Postgres |
| `JWT_SECRET`, `ZHK_ADMIN_*`, `ZHK_EDITOR_*` | см. `.env.example` | секрет и стартовые пользователи |
| `ASSETS_DIR` | `./data/assets` (в образе `/data/assets`) | файлы, отдаются на `/api/v1/files/` |
| `RENDERER_URL` | не задан | сервис рендера; без него `POST render-jobs` -> 501 |
| `RENDER_POLL_MS`, `RENDERER_TIMEOUT` | 1000, 60 | период опроса, мс; сколько секунд терпеть недоступность сервиса |
| `TRUST_PROXY` | выключен | `true` или список адресов/подсетей: реальный IP клиента (лимит `/leads`) и схема/хост из `X-Forwarded-*` |
| `PUBLIC_URL` | из запроса | внешний адрес сайта для абсолютных URL |
| `LEADS_RATE_LIMIT` | 30 | заявок в минуту с одного IP |
| `PROTO_DIR`, `WEB_DIST_DIR`, `MODELS_DIR` | каталоги репозитория | статика `/proto/`, `/app/`, `/static/models/`; нет каталога — не раздаётся |
| `MORTGAGE_RULES_PATH`, `SEED_PATH` | `contract/...` | правила ипотеки, демо-данные |

## Секционные шаблоны (1.2)
Корпус с `layout` (comfort-8, comfort-4, compact-11, premium-2) строится из секций; квартиры, фасады и план генерирует `src/layouts.ts`
(порт `contract/tools/layouts.py`, площади и размеры — из `contract/layouts.json`, путь `LAYOUTS_PATH`). Изменение корпуса пересоздаёт
квартиры, по номеру сохраняются id, status, price, purpose, mortgageOverride. Без `layout` — сетка прототипа (`perFloor` обязателен). `GET /layouts` — каталог.

## Серверный рендер
Задача (`POST /complexes/{id}/render-jobs`) пишется в таблицу `render_jobs` (`queued`, geometryHash, снимок экспорта ЖК)
и отправляется в сервис рендера (`contract/renderer-api.md`). Фоновый опрос переносит state/progress, после `done`
скачивает файлы в ассеты (кадры — `render`, панорамы — `pano`), переписывает ссылки манифеста на абсолютные URL,
сохраняет манифест ассетом `render-<jobId>.json` и пишет `manifestUrl`. Хранятся два последних набора на ЖК и kind.
Состояние только в БД: незавершённые задачи подхватываются после перезапуска. Опрос рассчитан на один экземпляр API.
Сервис недоступен дольше `RENDERER_TIMEOUT` (или при создании) — задача `failed` с причиной; ЖК удалён — `failed`.
Для проверки без Blender: `python3 contract/tools/fake_renderer.py --port 8492` и `RENDERER_URL=http://127.0.0.1:8492`.

## Docker
Контекст сборки — корень репозитория: `docker build -f stacks/s3-typescript/Dockerfile -t zhk-s3 .`
(`Dockerfile.dockerignore` оставляет в контексте только `contract/` и этот стек). Образ: двухэтапная сборка,
запуск `node dist/index.js` без компиляции на лету, пользователь `node`, `HEALTHCHECK` на `/api/v1/health`,
ассеты в томе `/data/assets`, статика фронтендов не включена. За nginx задайте `TRUST_PROXY=true`.
`docker-compose.yml` стека поднимает API с Postgres; полная платформа — compose в корне репозитория.
Образ в песочнице не собирался (Docker Hub закрыт).

## Заметки
- Миграции: `npm run db:generate` (drizzle-kit) -> `drizzle/`; 0001 добавляет `env.model` и `render_jobs`.
- Типы из openapi: `npm run types` -> `src/types/api.d.ts`.
