# BE3 — стек S3 (TypeScript), контракт 1.3

Результат: `cd contract && ZHK_BASE_URL=http://127.0.0.1:8403/api/v1 python3 -m pytest -q` — **72 passed, 0 failed** (с fake_renderer; без рендера 71 passed, 1 skipped), включая test_v13.py. Тесты не менялись. База zhk4_be3, порт 8403.

Импорт демо 1.3 (1309 объектов, паркинг 552 места, генерация + пакетная вставка по 500): **0,23–0,30 с** (POST /complexes/import).

Что сделано (stacks/s3-typescript):
- `src/parking.ts` — порт `contract/tools/parking.py` один в один (+1e-6 в делениях, сортировки, `_r` до 0,001, `_r1` половина вверх); `parkingUnitRows` для сервера и импорта.
- `src/finishes.ts` — отделки (`firstPrice`, `finishPrices`, `mortgageByFinish`), каталоги finishes.json и env-catalog.json читаются из contract/.
- `layouts.ts`: цена квартиры — в первой отделке корпуса; `normalizeBuilding` — валидация w/d, уровней 1..3, rampSide, finishes (422).
- Миграция `drizzle/0003_v13_parking_finishes.sql` (w, d, ramp_side, ramp_at, finishes, geometry; spot_type, near_lift; env w/d/floors; leads.finish); существующим жилым корпусам проставляются три отделки.
- `app.ts`: GET /finishes, GET /env-catalog, новые поля корпуса/объекта района/заявки, новые типы района, перегенерация паркинга при создании и изменении (по номеру сохраняются status, price, purpose, mortgageOverride), geometry и perFloor считает сервер, finishPrices/mortgageByFinish — при каждом чтении. geometryHash расширен. health — 1.3.0.
- `importer.ts`: паркинг с w/d генерируется после жилых корпусов (лифты), правки берутся из файла по номеру; env w/d/floors.
- Типы `src/types/api.d.ts` перегенерированы из openapi 1.3; `dist/` пересобран.

Ошибок в контракте не найдено. Замечание: схема perFloor в API ослаблена до 0..2000 (как в openapi), а «1..60» для старой сетки проверяется в коде. Лифты паркинга — снимок на момент сохранения паркинга (как в брифе).

Сервер сейчас остановлен; запуск: `DATABASE_URL=postgres://zhk@127.0.0.1:5432/zhk4_be3 PORT=8403 node dist/index.js` (RENDERER_URL — по необходимости).
