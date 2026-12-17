# BE2 (S2 Python) — контракт 1.8

**Сделано**
- Миграция `0007_v18_geo`: `complexes.geo` (JSONB, nullable).
- `Geo` (pydantic): lat −90..90, lon −180..180, northDeg 0 ≤ x < 360, utcOffset −12..14, все поля обязательны, лишние запрещены → 422.
- `geo` в `ComplexIn`/`ImportComplex`; POST/PUT `/complexes` (PUT: не передан — не меняется, null — сбрасывает), `GET /complexes/{id}`, экспорт, импорт/сид.
- `EnvType` + `guest_parking`; `/env-catalog` отдаёт `contract/env-catalog.json`.
- Тест стека `stacks/s2-python/tests/test_s2_v18.py` (CRUD/валидация/экспорт geo, guest_parking).

**Проверка** (пустая база zhk10_s2, порт 8302, оба сида)
- showcase.json: contract/tests 103 passed, 1 skipped; тесты стека 8 passed.
- demo-project.json: contract/tests 103 passed, 1 skipped; тесты стека 8 passed.

`update-snap.sh 1.8` выполнен («snap -> 1.8»), в снапшоте есть `utcOffset`. Сервер BE2 на 8302 остановлен; база zhk10_s2 сейчас с сидом demo-project.
