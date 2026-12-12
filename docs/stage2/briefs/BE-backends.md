# Бриф BE2 и BE3 — бэкенды до контракта 1.1 и оркестрация рендера

BE2 работает в `stacks/s2-python` (FastAPI, SQLAlchemy, Alembic): порт 8402, база zhk_be2, заглушка рендера 8491.
BE3 работает в `stacks/s3-typescript` (Fastify, Drizzle): порт 8403, база zhk_be3, заглушка рендера 8492.
Зона — только свой стек. Контракт: `contract/openapi.yaml` 1.1, `contract/renderer-api.md`, тесты
`contract/tests` (42 шт.) — не правь.

## Шаг 1 — быстро, другие агенты ждут

- `env.model`: миграция (Alembic 0002 или новая миграция drizzle-kit), валидация pattern и maxLength, поле входит в
  geometryHash, импорт и экспорт.
- Валидация `RenderJobInput` (422).
- `GET /complexes/{id}/render-jobs`: публично, новые сверху, 404 для неизвестного ЖК; без рендера — `[]`.
- Поля RenderJob 1.1.
- Без `RENDERER_URL` `POST render-jobs` → 501, и тест жизненного цикла пропускается.

Когда шаг 1 проходит все тесты, кроме рендера, создай пустой файл `docs/stage2/reports/be2-step1.done`
(BE3 — `be3-step1.done`). По нему координатор обновит снимок для фронтенд-агентов.

## Шаг 2 — оркестрация рендера по `contract/renderer-api.md`

- Переменная `RENDERER_URL`. Задача в БД (`queued`) с geometryHash и снимком экспорта ЖК; `POST /jobs` в сервис.
- Фоновый опрос (поток или async), переживает перезапуск бэкенда; перенос state и progress в задачу.
- Приём файлов в ассеты: кадры — render, панорамы — pano. Переписать `img`/`file` в манифесте на абсолютные URL,
  сохранить манифест ассетом `render-<jobId>.json`, записать `manifestUrl`.
- Хранить два последних готовых набора на ЖК и kind; старые ассеты удалять.
- ЖК удалён во время рендера → `failed`; сервис недоступен → `failed` с понятной ошибкой.
- Все 42 теста проходят с заглушкой `python3 contract/tools/fake_renderer.py --port <твой>` и бэкендом с
  `RENDERER_URL=http://127.0.0.1:<порт>`.

## Шаг 3 — поставка

- Dockerfile и docker-compose.yml стека: сервис renderer (build `../../services/renderer` — его делает агент R; если
  Dockerfile ещё нет, оставь сервис закомментированным с пометкой) и `RENDERER_URL`.
- `.dockerignore`.
- README: запуск, переменные, рендер.
- BE2: проверь импорт нескольких ЖК из одного файла (сейчас возвращается только первый) и приведи к контракту.

## Отчёт

`docs/stage2/reports/BE2-s2.md` или `BE3-s3.md`: тесты (passed/failed/skipped) без `RENDERER_URL` и с
заглушкой, время теста рендера, что изменилось в схеме БД.
