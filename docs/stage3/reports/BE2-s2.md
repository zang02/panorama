# BE2 (s2-python), контракт 1.2

Результат: `55 passed` (с `fake_renderer`, порт 8492; без рендера 54 passed, 1 skipped). Тесты не менялись.

## Сделано
- Миграция `0003_v12_layouts`: buildings.layout/sections/section_floors; units.section/side/corner/facade/plan/depth.
- Генерация: импорт эталона `contract/tools/layouts.py` (`generate_units`, `building_geometry`, `per_floor`), каталог из `contract/layouts.json`. Dockerfile уже копирует `contract/`.
- Валидация 422 (`normalize_building`): неизвестный layout, layout у паркинга, sections 1..12, len(sectionFloors) ≠ sections, этажи 1..60, нет layout и perFloor/floors. floors = max(sectionFloors), perFloor считает сервер.
- PUT корпуса: слияние с текущим состоянием, повторная валидация, пересоздание квартир; по номеру сохраняются status, price, purpose, mortgageOverride (для сетки, как раньше, и rooms/area/view). Лишние удаляются, новые вставляются пакетно.
- geometryHash включает layout, sections, sectionFloors.
- `GET /layouts` публичный; Building.geometry (null у сетки), Unit-поля геометрии (null, corner=false у сетки).
- Импорт: корпусам с шаблоном квартиры генерируются, из файла применяются status/price/purpose/mortgageOverride по номеру; остальные квартиры вставляются пакетно (`insert` списком). Импорт экспорта демо (805 объектов) — 0,08 с. Сид — новое демо.
- Версия 1.2.0, README дополнен.

## Решения
- При смене layout на null sectionFloors/sections сбрасываются (1, null).
- Цена сохранённой квартиры не пересчитывается по шаблону (по брифу сохраняется).
- Импортируемые из файла геометрические поля игнорируются у корпусов с шаблоном; у сетки их нет.
- Ошибок контракта не найдено.

## Состояние
Сервер запущен на 8402 (база zhk3_be2), fake_renderer на 8492 — оставлены работать. Маркер: `docs/stage3/reports/be2-step1.done`.
