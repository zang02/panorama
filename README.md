# ЖК-платформа: панорамный выбор свободных квартир

Сайт для продажи квартир в жилых комплексах. Покупатель облетает ЖК в 3D или по фото-рендерам, видит свободные
квартиры подсвеченными, наводит — получает планировку, цену и ипотечные программы, оставляет заявку. Менеджер ведёт
ЖК, корпуса, квартиры, район и рендеры в админке. Ориентир по продукту — панорамный выбор BI Group.

Корпуса строятся из секций с реальными планировками (контракт 1.2). С контракта 1.3: подземный паркинг под ЖК
раскладывается по нормам (места 2,5 × 5,3 м, проезды 6 м, колонны с шагом 8,1 м, лифты из секций над ним) и
смотрится в прозрачном 3D-режиме и в окне плана уровня; объекты района (поликлиника, больница, школа, детсад,
остановка, аллея, супермаркет) — в реальных габаритах; цены — в тенге, ипотека — программы Казахстана; у квартир
три отделки (черновая, предчистовая, чистовая) со своими ценами.

Проект построен «от контракта»: API описан один раз (`contract/openapi.yaml`), а фронтенды и бэкенды
взаимозаменяемы — любой фронтенд работает с любым бэкендом, это проверяют одни и те же тесты.

## Состав

| Каталог | Что это |
| --- | --- |
| `contract/` | OpenAPI 3.1 (версия 1.3), эталонные генераторы (`tools/layouts.py`, `parking.py`, `finishes.py`), каталоги шаблонов, отделок и объектов района, ипотечные правила, демо-данные, 72 контрактных теста, API сервиса рендера и его заглушка |
| `stacks/s2-python/` | Бэкенд на Python: FastAPI, SQLAlchemy, Alembic, Postgres |
| `stacks/s3-typescript/` | Бэкенд на TypeScript: Fastify, Drizzle, Postgres |
| `web/` | Новый фронтенд: React, React Three Fiber, Tailwind — витрина (`/app/`) и админка (`/app/admin`) |
| `frontend-proto/` | Прототип на vanilla JS и three.js (`/proto/`): витрина, админка, варианты облёта и тура; работает с API и без него |
| `services/renderer/` | Сервис рендера на Blender: кадры облёта и панорамы 360° с точными полигонами квартир |
| `assets/models/` | 3D-модели Kenney (CC0): City Kit Commercial и Car Kit, с каталогами размеров |
| `deploy/` | Шлюз nginx и образ фронтендов |
| `e2e/` | Браузерные тесты (Playwright): прототип и новый фронтенд, на обоих бэкендах |
| `docs/` | Разведка, брифы и отчёты этапов |

## Запуск в Docker

```bash
cp .env.example .env          # задайте JWT_SECRET и пароли
docker compose --profile s2 up --build -d     # бэкенд на Python
# или
docker compose --profile s3 up --build -d     # бэкенд на TypeScript
```

Сайт: http://localhost:8080/app/ — витрина, `/app/admin` — админка, `/proto/` — прототип. Внутри: Postgres 16,
API, сервис рендера, nginx. Первая сборка образа рендера долгая: Blender (bpy) около 430 МБ и Chromium.

Витрина из пяти ЖК (Аврора и линейка Arena City: Park, Balance, Sport, Life; `contract/seed/showcase.json`) загружается при запуске (по умолчанию, без `SEED_PATH`; `demo-project.json` с одной «Авророй» — только для тестов): в пустую базу — целиком, в непустую — только ЖК, которых в базе нет по названию (существующие данные не меняются; отключить — `SEED_SYNC=0`); одна «Аврора» — `contract/seed/demo-project.json` (сид тестов, `SEED_PATH`). База лежит в томе Docker и переживает перезапуски,
поэтому после обновления проекта в ней остаётся демо прошлой версии (например, без подземного паркинга).
Чтобы загрузить новое демо, удалите тома и запустите заново — **все данные в базе будут стёрты**:

```bash
docker compose --profile s2 down -v
docker compose --profile s2 up --build -d
```

Не стирая данные, новое демо можно добавить вторым ЖК: в админке «ЖК» → «Импорт JSON» → файл `contract/seed/demo-project.json`.

## Запуск для разработки

```bash
# Postgres 16 локально, база zhk
cd stacks/s3-typescript && npm ci && DATABASE_URL=postgres://zhk@127.0.0.1:5432/zhk npm run dev   # :8003
# или: cd stacks/s2-python && pip install -r requirements.txt && DATABASE_URL=postgresql+psycopg://zhk@127.0.0.1:5432/zhk uvicorn app.main:app --port 8002
cd web && npm ci && ZHK_API=http://127.0.0.1:8003 npm run dev                                       # :5173/app/
cd services/renderer && pip install -r requirements.txt && playwright install chromium && python service.py   # :8490
```

Бэкенд с `RENDERER_URL=http://127.0.0.1:8490` запускает рендер; без него задачи рендера отвечают 501.
Для проверки без Blender есть заглушка: `python3 contract/tools/fake_renderer.py --port 8490`.

## Тесты

```bash
cd contract && ZHK_BASE_URL=http://127.0.0.1:8003/api/v1 python -m pytest -q      # 42 контрактных теста
ZHK_SITE=http://127.0.0.1:8003 python -m pytest -q e2e                              # браузерные тесты
```

CI (`.github/workflows/ci.yml`) гоняет контракт на обоих бэкендах, сборку фронтенда, браузерные тесты и сборку всей
платформы в Docker.

## Учётные записи по умолчанию

admin@example.com / admin12345 и editor@example.com / editor12345 — только для разработки, в `.env` задайте свои.
