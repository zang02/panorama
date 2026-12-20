# BE3 (S3, TypeScript) — контракт 1.9

**Сделано** (`stacks/s3-typescript`):
- Миграция `0007_v19_finance`: таблица `finance_catalog` (одна запись jsonb; на пустой базе заполняется из `contract/finance-programs.json`, путь — `FINANCE_PATH`), `buildings.sales_stage/handover`, `units.quotas`, `complexes.finance`, `leads.finance`.
- `src/finance.ts` — порт `finance.py` один к одному (quote: grid, cascade, deposit, savings, otbasy, nauryz; installment; eligible/financing; validateCatalog; округление `rnd`), JSON-схемы каталога и расчёта.
- Маршруты: `GET/PUT /finance` (PUT — admin, схема + validateCatalog → 422, аудит), `POST /finance/quote` (цена из объекта или `price`, `object` по стадии корпуса, 404/422).
- `Building.salesStage/handover`, `Complex.finance`, `Unit.quotas` (неизвестная квота — 422; сохраняются при перегенерации по номеру), `LeadInput.finance`; экспорт/импорт и сид; `api.d.ts` пересобран.
- `Unit.financing` считается при каждом чтении (каталог и корпуса — один раз на запрос); фильтры `program`, `method` — по вычисленному полю, `total` честный.
- Свой тест `test/v19.test.mjs`: все фикстуры + 422 каталога.

**Результат:** `contract/tests` — 129 passed, 1 skipped (рендер) на пустой базе с `showcase.json` и с `demo-project.json`; `validate_contract` не запускал. Сервер на :8303 (zhk11_s3, showcase).

**Список Arena Park (2 565 объектов, 6 страниц по 500):** до — 0,11–0,15 с, после — 0,14–0,18 с.

**Расхождения с эталоном:** в Python `quote()` при cascade без ступеней нужной стадии и при периодах короче срока падает `StopIteration`; в TS — ошибка в `errors` / последняя ставка. `HOUSING_PCT` без нужного срока — KeyError, в TS — сообщение в `errors`. Остальное совпадает.
