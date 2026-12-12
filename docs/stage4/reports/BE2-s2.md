# BE2 (S2, Python) — контракт 1.3

Порт 8402, база zhk4_be2, сервер запущен (без рендера: RENDERER_URL не задан).

**Тесты:** `contract/tests` без правок: 71 passed, 1 skipped (рендер) с ZHK_SKIP_RENDER=1; с `fake_renderer.py`: 72 passed.
`be2-step1.done` создан.

**Сделано (stacks/s2-python):**
- Миграция 0004: корпус (w, d, ramp_side, ramp_at, finishes, geometry JSONB), объект (spot_type, near_lift), район (w, d, floors), заявка (finish).
- Паркинг строго через эталон `parking.py` (import): геометрия и perFloor считаются при создании и каждом изменении, места пересоздаются с сохранением status/price/purpose/mortgageOverride по номеру.
- Отделки через `finishes.py`: finishes по умолчанию, finishPrices и mortgageByFinish при каждом чтении (список, объект, правка, экспорт).
- Валидация 422: w/d (только подземный паркинг, парой, 20…300), уровни 1…3, rampSide, finishes (известные, без повторов, у паркинга пусто), район (w, d > 0, floors 1…40), finish заявки. Сетка по-прежнему требует perFloor 1…60 (поле схемы расширено до 0…2000, проверка в normalize_building).
- GET /finishes, GET /env-catalog, note у ипотечных программ — из contract/*.json.
- geometryHash включает w, d, rampSide, rampAt (корпуса) и w, d, floors (район).
- Импорт/сид: паркинг с w/d генерируется сервером, статусы и цены мест берутся из файла.

**Время:** импорт демо 1.3 (1309 объектов) 0,15 с; `units?limit=500` 0,06 с. Сид при пустой БД — новое демо (проверено, 1309 объектов).

**Замечания к контракту:** ошибок не найдено. Геометрия паркинга не пересобирается при переносе жилых корпусов (по брифу — только при сохранении паркинга).
