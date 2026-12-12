# Бриф BE2 и BE3 — бэкенды на контракт 1.3

BE2 — `stacks/s2-python` (порт 8402, база zhk4_be2), BE3 — `stacks/s3-typescript` (порт 8403, база zhk4_be3).
Цель: все контрактные тесты (`contract/tests`, включая новый `test_v13.py`) проходят без правок тестов.
**BE2 — срочность №1:** фронтенды ждут S2 на 1.3. Сначала добейся зелёного `test_v13.py` + всех старых, создай
`docs/stage4/reports/be2-step1.done`, потом шлифуй.

1. **Миграция:** у корпусов `w`, `d`, `ramp_side`, `ramp_at`, `finishes` (JSON), `geometry` для паркинга (JSON,
   хранится — зависит от соседних корпусов); у объектов `spot_type`, `near_lift` (JSON); у объектов района `w`, `d`,
   `floors`; у заявок `finish`.
2. **Паркинг** строго по `contract/tools/parking.py`: BE2 импортирует эталон (как layouts.py); BE3 портирует в
   `src/parking.ts` один в один (порядок операций, `+1e-6` в делениях с округлением вниз, сортировки, округление
   «половина вверх» `floor(v*10+0.5)/10`, `_r` до 0,001). Лифты — из жилых корпусов того же ЖК на момент сохранения
   паркинга. Перегенерация при создании и любом изменении паркинга; по номеру сохраняются status, price, purpose,
   mortgageOverride. geometry, perFloor (мест на уровне −1) — вычисляет сервер.
3. **Отделки** по `contract/tools/finishes.py`: `finishes` по умолчанию — жилой [rough, whitebox, turnkey],
   паркинг []; цена новой квартиры — `first_price` (у S2 уже внутри layouts.py; BE3 — то же в порте layouts);
   у Unit read-only `finishPrices` и `mortgageByFinish` пересчитываются при любом чтении/правке (цена, площадь,
   отделки корпуса). `mortgage` — как раньше, по `price`.
4. **Валидация 422** (см. test_v13.py): w/d только у kind=parking, ptype=underground, оба вместе, 20…300;
   уровней 1…3 у генерируемого паркинга; rampSide только start|end; finishes — известные id без повторов, у паркинга
   и коммерции не бывает (у паркинга непустой → 422); у объекта района w, d > 0, floors 1…40; finish заявки — id из
   каталога или null. Старая сетка (без w/d, без layout) по-прежнему требует perFloor 1…60.
5. **Новые эндпоинты:** `GET /finishes` (finishes.json), `GET /env-catalog` (env-catalog.json); `/mortgage/programs`
   отдаёт `note`. Всё читается из `contract/*.json`, не дублируется в коде.
6. **geometryHash** включает w, d, rampSide, rampAt, floors паркинга и w, d, floors объектов района.
7. **Импорт/экспорт:** экспорт — новые поля; импорт паркинга с w/d генерирует места сам и берёт из файла по номеру
   status, price, purpose, mortgageOverride (как у корпусов с шаблоном). Демо 1.3 (1309 объектов) — до пары секунд,
   пакетная вставка. Сид при пустой БД — новое демо.
8. Фильтр `category=parking` и цены работают как раньше; `units` с лимитом 500 — без заметной задержки.

Прогон: `cd contract && ZHK_BASE_URL=http://127.0.0.1:<порт>/api/v1 python3 -m pytest -q`; с рендером — заглушка
`contract/tools/fake_renderer.py`. Как всё проходит — `docs/stage4/reports/be2-step1.done` (или `be3-step1.done`),
затем отчёт `docs/stage4/reports/BE2-s2.md` / `BE3-s3.md` с цифрами тестов и временем импорта демо.
