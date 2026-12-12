# BE3 (S3, TypeScript) — отчёт этапа 3

Результат: контрактные тесты 55 из 55 проходят (`ZHK_BASE_URL=http://127.0.0.1:8403/api/v1`, база zhk3_be3, с `fake_renderer`; без рендера — 54 passed, 1 skipped). `tsc --noEmit` и `npm run build` чистые.

## Сделано
- Миграция `drizzle/0002_v12_layouts.sql`: buildings — layout, sections, section_floors; units — section, side, corner, facade, plan, depth.
- `src/layouts.ts`: порт `generate_units` и `building_geometry`; каталог читается из `contract/layouts.json` (`LAYOUTS_PATH`), площади не пересчитываются; координаты округляются до 0,01. Там же `normalizeBuilding` (валидация 422, floors = max(sectionFloors), perFloor = секции × слоты) и `layoutUnitRows`.
- `GET /layouts` (публично); Building отдаёт layout, sections, sectionFloors, geometry (null у сетки); Unit — поля геометрии (null/false у сетки). Типы пересозданы `npm run types`.
- Изменение корпуса: для шаблона квартиры пересоздаются по шаблону, по номеру сохраняются id, status, price, purpose, mortgageOverride; ипотека пересчитывается. Переход с шаблона на сетку обнуляет геометрию квартир. geometryHash включает layout, sections, sectionFloors.
- Импорт/экспорт: экспорт содержит новые поля; для корпуса с шаблоном квартиры генерируются, из файла применяются поля по номеру. Вставка пакетами по 500: импорт демо (805 объектов) около 0,14 с. Сид — новое демо.
- README стека обновлён; `docs/stage3/reports/be3-step1.done` создан.

## Решения
- perFloor в схеме запроса больше не обязателен; без layout его отсутствие даёт 422 в коде.
- Для корпусов с шаблоном квартиры удаляются и вставляются заново с прежними id (простая и быстрая пакетная вставка); изменится порядок по seq в экспорте.
- Старые БД: существующие корпуса остаются сеткой (layout = null).
- Версия в /health — 1.2.0.

Ошибок в контракте не найдено.
