# Бриф BE3 — S3 (TypeScript/Fastify) на контракт 1.5

Эталон — `contract/tools/parking.py` (`_plan`, `generate_parking_units`, константы STORAGE_*) и `contract/openapi.yaml` 1.5.0.
1. `src/parking.ts`: перенеси кладовые (замена мест в первом ряду, блоки `bay < STORAGE_BAYS`, ячейка 2,5 × 3,4 от проезда,
   проход за ячейками в `tech`, `levels[].storages`), `lanes` (aisle/entry/link), порядок и `idx` единиц (на уровне сначала места,
   затем кладовые; номер `{code}{уровень}-К{nn}`, цена = площадь × STORAGE_PRICE[уровень] с округлением 0,1 «половина вверх»).
2. Категория `storage` везде, где перечислены категории (валидация, фильтры, статистика, импорт). Миграции не нужны, если колонка — строка.
3. Мелочь: ограничения и сообщения об ошибках как у S2.
4. Проверка: `ZHK_BASE_URL=http://127.0.0.1:8303/api/v1 ZHK_SKIP_RENDER=1 python3 -m pytest contract/tests -q` — все (83 прошли,
   1 пропущен на S2). Пересобери `dist/` (как этап 4: `npm run build`). База zhk6_s3 (создай `CREATE DATABASE`), запуск как раньше.
Отчёт `docs/stage6/reports/BE3.md`.
