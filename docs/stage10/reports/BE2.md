# Отчёт BE2 (S2, FastAPI) — контракт 1.9

**Сделано**
- Миграция `0008_v19_finance`: таблица `finance_catalog` (одна запись JSONB; на пустой базе заполняется из `contract/finance-programs.json`), `buildings.sales_stage/handover`, `complexes.finance`, `units.quotas`, `leads.finance`.
- `GET/PUT /finance`: PUT только admin (401/403), проверка схемы `FinanceCatalog` из openapi + `validate_catalog` эталона → 422 с причиной, аудит.
- `POST /finance/quote`: `quote()`/`installment()` эталона напрямую (деньги — `rnd`), цена из объекта или `price`, `object` по умолчанию по стадии корпуса; 404 — нет программы/объекта, 422 — неверное тело.
- `Building.salesStage/handover`, `Complex.finance` (неизвестная программа — 422), `Unit.quotas` (неизвестная квота — 422; сохраняются при перегенерации по номеру), всё идёт через импорт, экспорт и сид.
- `Unit.financing` считается при каждом чтении (список, объект, PUT, экспорт): каталог и корпуса — один раз на запрос. Фильтры `program` и `method` — по вычисленному полю, `total` честный.
- `LeadInput.finance` хранится и отдаётся (`method` из перечня, иначе 422).
- Свой тест `stacks/s2-python/tests/test_s2_v19.py`: все 18 фикстур + 8 случаев 422 каталога.

**Проверки**: `contract/tests` — 129 passed, 1 skipped (рендер) на пустой базе с `showcase.json` и с `demo-project.json`; тесты стека 36 passed; `validate_contract.py` OK. Снимок обновлён (`update-snap.sh 1.9`).

**Скорость** (список Arena City Park, 2 565 объектов, 5 страниц по 500, лучшее из 5): до — 0,30 с, после — 0,38 с.

**Расхождения с эталоном**: не найдено. Добавлены зависимости `pyyaml`, `jsonschema` (схема каталога берётся из `contract/openapi.yaml`).
