# BE3 (S3 TypeScript) — контракт 1.7

Предыдущий агент сделал district, storageBays (колонка, валидация, порт `storage_bays`/`isStore`), `lane`/`promenade` через env-catalog. Я добавил недостающее:
- `Building.phase`: колонка (миграция 0005), JSON-схема входа (`^[A-Z0-9]+$`, ≤8, null), валидация в `normalizeBuilding`, выход, экспорт/импорт, `geometryHash` (только если phase задана).
- Лимит `EnvObject.w/d` поднят до 1000 (схема POST/PUT env и импорт) — в showcase улицы до 785 м; координатор исправил openapi так же.
- `src/types/api.d.ts` перегенерирован (`npm run types`), `npm run build` — dist пересобран.

Проверки (пустая база zhk9_s3, сид showcase.json): `contract/tests` — 97 passed, 1 skipped; свои `test/*.mjs` (v16, v17) — 4/4. Старт сервера на пустой базе с сидом showcase (~8 900 помещений): ~4 с (массовая вставка по 500, ускорение не нужно).

Замечания: паркинг пересобирается по всем жилым корпусам ЖК (без фильтра по очереди) — как S2; лифты берутся только при пересечении контура, результат совпадает с эталоном. `node --test test/` (каталогом) не работает — запускать `node --test test/*.mjs`.
