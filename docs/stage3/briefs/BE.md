# Бриф BE2 и BE3 — бэкенды на контракт 1.2

BE2 — `stacks/s2-python` (порт 8402, база zhk3_be2), BE3 — `stacks/s3-typescript` (порт 8403, база zhk3_be3).
Цель: все 55 контрактных тестов (`contract/tests`, включая `test_layouts.py`) проходят, без правок тестов.

1. **Схема БД (новая миграция):** у корпусов `layout`, `sections`, `section_floors`; у квартир `section`, `side`,
   `corner`, `facade` (JSON), `plan` (JSON), `depth`.
2. **Генерация по шаблону** строго по `contract/tools/layouts.py` и `contract/layouts.json`:
   - BE2 может импортировать эталонный модуль напрямую (`contract/tools` в sys.path; в Docker-образ `contract/` уже копируется);
   - BE3 портирует генератор на TypeScript (`src/layouts.ts`), площади и размеры берёт из `layouts.json`, а не считает
     заново; координаты округляй до 0,01, как эталон.
3. **Валидация 422:** неизвестный layout; layout у паркинга; sections вне 1..12; длина sectionFloors ≠ sections;
   этажи секции вне 1..60; корпус без layout и без perFloor. С sectionFloors сервер ставит floors = максимум;
   perFloor для корпуса с layout вычисляет сам (секции × квартиры шаблона).
4. **Изменение корпуса** пересоздаёт квартиры. По номеру сохраняются status, price, purpose, mortgageOverride.
   rooms, area, view и геометрия для корпуса с шаблоном берутся из шаблона, для сетки — как раньше.
   В geometryHash входят layout, sections, sectionFloors.
5. **`GET /layouts`** (публично) отдаёт содержимое `contract/layouts.json`. Building отдаёт `geometry`
   (null у корпуса без шаблона), Unit — поля геометрии (null/false у сетки).
6. **Импорт и экспорт:** экспорт включает новые поля. Импорт для корпуса с шаблоном генерирует квартиры сам и
   применяет из файла по номеру status, price, purpose, mortgageOverride. Демо-ЖК 1.2 (805 объектов)
   импортируется быстро — до пары секунд (пакетная вставка).
7. Сид при пустой БД — новое демо. README стека: пара строк о шаблонах.

Прогон: `cd contract && ZHK_BASE_URL=http://127.0.0.1:<порт>/api/v1 python3 -m pytest -q`; с рендером —
заглушка `contract/tools/fake_renderer.py`. Как только всё проходит, создай `docs/stage3/reports/be2-step1.done`
(или `be3-step1.done`), затем отчёт `docs/stage3/reports/BE2-s2.md` / `BE3-s3.md` с цифрами тестов.
