# BE3 (S3 TypeScript), контракт 1.6

Сделано (порт contract/tools/*.py):
- Модель корпуса: `material` + acp/granite/plaster, `groundMaterial`, `finishMix` (0..1) — вход (POST/PUT корпуса, импорт), хранение (миграция drizzle `0004_v16_arena.sql`: колонки `ground_material`, `finish_mix`), ответ, экспорт; валидация enum и диапазона (422).
- `GET /layouts` отдаёт `contract/layouts.json` как есть (новые шаблоны arena-*, edge-поля, ground с `side: back`).
- Геометрия: `floorHeights`/`floorY`/`unitCeiling` (src/layouts.ts), `sections[].floorY`, `height = floorY[-1]`, `edgeFloorHeight/edgeCeiling` в geometry.
- Генерация: коммерция front, затем back (`side: back`, `view: во двор`, цена ×0,75), `Unit.ceiling` вычисляется при ответе (по шаблону и этажности секции), в импорте игнорируется.
- Отделки: `unitFinish` (банковское округление, как Python round) и `firstPrice(b, rough, area, floor, idx)`; `finishPrices` и `mortgageByFinish` — один ключ при finishMix; считаются на чтении, поэтому пересчёт при PUT цены/корпуса автоматический.
- EnvType берётся из `env-catalog.json` (ev_charger, amphitheater, bbq, lounge). Типы API перегенерированы (`npm run types`). Версия в /health — 1.6.0. geometryHash учитывает groundMaterial/finishMix только если заданы (старые хэши не меняются).
- Сид: `SEED_PATH` уже поддерживался; showcase.json загружается в одну транзакцию.

Результаты (пустая база zhk8_s3, порт 8303):
- Старт с showcase.json (5 ЖК, ~4300 объектов): ~3,8 с вместе с созданием БД и миграциями; с demo-project.json ~2,1 с.
- Park: 274 квартиры. `pytest contract/tests` на обоих сидах: 89 passed, 1 skipped (render); test_v16 — 6 passed.
- Свои тесты: `stacks/s3-typescript/test/v16.test.mjs` (`node --test test/v16.test.mjs`), 2 теста зелёные.
- `npm run build` выполнен, dist пересобран.

Расхождений с эталоном и ошибок в contract/** не найдено. Сервер на 8303 оставлен запущенным с demo-project.json.
