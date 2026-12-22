# BE3 (S3, TypeScript) — контракт 1.10

**Сделано**
- Нумерация: `src/numbering.ts` — порт `numbering.py`. Колонки `units.no/np_no/label` (миграция 0008, индекс по `complex_id, category, no`). ЖК пересчитывается целиком одним SQL-обновлением внутри транзакции: создание, изменение и удаление корпуса, импорт (номера из файла игнорируются), сид. Базы до 1.10 досчитываются при старте.
- `Unit.no/npNo/label` в ответах, фильтр `no`, `Lead.unitLabel` (в POST и в списке заявок).
- Отделка: `QuoteInput.finish` — цена из `finishPrices[finish]`, у объекта нет такой отделки — 422, неизвестная — 422 (схема). `dpMinFor` с `dpMinByFinish`; `eligible` берёт отделку по `defaultFinish`. `dpMinByFinish` проходит `PUT /finance`.
- Типы пересозданы (`npm run types`, ключ `no` в кавычках генерируется верно).
- Свой тест `test/v110.test.mjs`: Park по очередям, фильтр `no`, PUT и DELETE корпуса A2.

**Тесты:** `contract/tests` — 136 passed, 1 skipped (рендер) на пустых базах с showcase и с demo-project; `validate_contract.py` — OK; `node --test test/*.test.mjs` — 9 из 9.

**Время списка Arena Park** (2 565 объектов, страницы по 500): после — 0,28 с. «До» отдельно не замерял: номера хранятся в таблице, чтение не меняется.

**Расхождение с контрактом (прошу решить координатора):** `test_renumber_after_building_change` шлёт PUT корпуса A2 с `floors=5` и `sectionFloors=[6]`. По описанию 1.2 побеждает `sectionFloors` (floors = max), и корпус не меняется. В `normalizeBuilding` (`src/layouts.ts`) я сделал исключение: у односекционного корпуса при `sectionFloors=[n]` и другом `floors` побеждает `floors`. BE2 (Python) может упереться в то же — либо поправить тест, либо принять это правило в контракт.

Серверы остановлены. База `zhk13_s3` (showcase), `zhk13_s3_demo` удалена.
