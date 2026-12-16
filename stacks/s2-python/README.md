# S2: FastAPI + SQLAlchemy 2 + Alembic

API контракта v1.3 (`contract/openapi.yaml`). Документация: `/api/v1/docs`. Миграции Alembic и сид демо-ЖК «Аврора»
выполняются при старте. Дополнительно раздаёт `/proto/` (прототип), `/app/` (`web/dist`), `/static/models/`.

## Секционные шаблоны (1.2)

Корпус с `layout` (см. `GET /layouts`, `contract/layouts.json`) строится из секций; квартиры, их фасады, планы и
`Building.geometry` генерирует эталонный модуль `contract/tools/layouts.py` (импортируется напрямую). При изменении
корпуса квартиры пересоздаются, по номеру сохраняются status, price, purpose, mortgageOverride. Корпус без `layout` — сетка.
Миграция `0003_v12_layouts`; импорт/сид вставляют квартиры пакетно.

## Паркинг и отделки (1.3)

Подземный паркинг (`w`, `d`) генерирует эталон `contract/tools/parking.py`; `geometry` хранится в `buildings.geometry`
и пересобирается при создании/изменении паркинга (лифты — из жилых корпусов на этот момент). Отделки и цены по ним —
`contract/tools/finishes.py`; `GET /finishes`, `GET /env-catalog` читают `contract/*.json`. Миграция `0004_v13_parking_finishes`.

## Arena City (1.6)

Миграция `0005_v16_arena` (`buildings.ground_material`, `buildings.finish_mix`). `Unit.ceiling` вычисляется, не хранится.
`SEED_PATH` — файл сида (по умолчанию `contract/seed/demo-project.json`; многопроектный `showcase.json` грузится за ~5 с).
Тесты стека: `python3 -m pytest tests -q` (сервер на `S2_BASE_URL`).

## Запуск

    pip install -r requirements.txt
    uvicorn app.main:app --port 8002 --no-proxy-headers     # Postgres 16: 127.0.0.1:5432, пользователь zhk, база zhk_s2
    cd ../../contract && ZHK_BASE_URL=http://127.0.0.1:8002/api/v1 python3 -m pytest -q

Логины демо: admin@example.com / admin12345, editor@example.com / editor12345.

## Переменные окружения (см. `.env.example`)

| Переменная | По умолчанию | Назначение |
| --- | --- | --- |
| `DATABASE_URL` | `postgresql+psycopg://zhk@127.0.0.1:5432/zhk_s2` | база |
| `JWT_SECRET`, `ZHK_ADMIN_*`, `ZHK_EDITOR_*` | dev-значения | секрет токенов и учётные записи (создаются при старте) |
| `PORT` | 8002 (в образе) | порт, если запуск через Dockerfile |
| `ASSETS_DIR` | `data/assets`, в образе `/data/assets` | каталог загруженных файлов и результатов рендера |
| `RENDERER_URL` | — | адрес сервиса рендера; без него `POST render-jobs` отвечает 501 |
| `RENDER_POLL_INTERVAL`, `RENDER_POLL_RETRIES` | 1 с, 10 | период опроса сервиса и число подряд неудачных опросов до `failed` |
| `FORWARDED_ALLOW_IPS` | `127.0.0.1` | адреса/сети прокси через запятую или `*`; только от них берутся `X-Forwarded-*` |
| `PUBLIC_URL` | — | явный внешний адрес сайта для абсолютных URL (вместо `X-Forwarded-*`) |
| `LEADS_RATE_LIMIT`, `LEADS_RATE_WINDOW` | 20, 60 | лимит заявок с одного IP за окно (секунды) |
| `PROTO_DIR`, `WEB_DIST_DIR`, `MODELS_DIR`, `CONTRACT_DIR` | каталоги репозитория | статика и контракт |

За nginx: `FORWARDED_ALLOW_IPS` = адрес nginx (в корневом compose `*`, сеть изолирована). Тогда лимит заявок считается по
реальному IP клиента, а абсолютные URL ассетов и манифестов строятся по `X-Forwarded-Proto/Host`. Это делает
`app/urls.py`, поэтому uvicorn запускается с `--no-proxy-headers` (его `--proxy-headers` не знает про `X-Forwarded-Host`).

## Рендер

`POST /complexes/{id}/render-jobs` сохраняет задачу (`queued`, geometryHash, снимок экспорта ЖК) в таблице `render_jobs`.
Фоновый поток (`app/render.py`) отправляет её в сервис рендера (`contract/renderer-api.md`), переносит `state` и
`progress`, после `done` скачивает файлы в ассеты (кадры — `render`, панорамы — `pano`), переписывает `img`/`file`
манифеста на абсолютные URL, сохраняет `render-<jobId>.json` и пишет `manifestUrl`. На ЖК и тип хранятся два последних
готовых набора, ассеты старых удаляются. Состояние в БД: после перезапуска опрос продолжается. Сервис недоступен,
не знает задачу или ЖК удалён — `failed` с пояснением в `error`.

Проверка без Blender: `python3 contract/tools/fake_renderer.py --port 8491`, бэкенд с `RENDERER_URL=http://127.0.0.1:8491`.

## Импорт

`POST /complexes/import` создаёт все ЖК файла (формат v3, идентификаторы заменяются), в ответе — первый из них.

## Docker

Контекст сборки — корень репозитория (в образ копируются только `contract/` и этот стек):

    docker build -f stacks/s2-python/Dockerfile -t zhk-api-s2 .
    docker compose -f stacks/s2-python/docker-compose.yml up --build     # автономно: Postgres + API
    docker compose --profile s2 up --build                               # вся платформа (корневой compose)

Образ работает от непривилегированного пользователя, ассеты в томе `/data/assets`, `HEALTHCHECK` — `/api/v1/health`.
Статику фронтендов в образ не кладут: смонтируйте и задайте `PROTO_DIR`/`WEB_DIST_DIR`/`MODELS_DIR`
(в корневом compose её раздаёт nginx). Сборка в песочнице не проверялась (нет демона Docker): проверена раскладка
каталогов образа и запуск `CMD` вручную.
