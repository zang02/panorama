# BE3 (S3 TypeScript) — контракт 1.8

- `Complex.geo`: колонка `complexes.geo jsonb` (миграция `drizzle/0006_v18_geo.sql`, журнал обновлён). Валидация по схеме `Geo` (lat/lon/northDeg [0,360)/utcOffset, все обязательны, 422) в POST/PUT `/complexes` и в импорте. PUT без поля `geo` оставляет значение, `geo: null` сбрасывает. Отдаётся в `GET /complexes/{id}`, экспорте, снимке для рендера; импорт/сид принимают.
- `guest_parking`: `ENV_TYPES` берётся из `contract/env-catalog.json`, правок не потребовалось; `GET /env-catalog` отдаёт тип, env создаётся.
- `/health` → 1.8.0; типы `src/types/api.d.ts` перегенерированы; `npm run build` — dist пересобран.
- Тесты: `test/v18.test.mjs` (geo CRUD/валидация/экспорт-импорт, guest_parking). `node --test test/*.test.mjs` — 6/6. Контракт на пустой базе zhk10_s3 (сид demo-project): 103 passed, 1 skipped. Импорт showcase.json через API — 201.
- Сервер, который я поднял на 8303 для проверки, остановлен.
