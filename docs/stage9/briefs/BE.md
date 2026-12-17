# Бриф BE2 (S2) и BE3 (S3) — контракт 1.8

Только свой стек, по `contract/openapi.yaml` v1.8:
1. `Complex.geo` (`lat`, `lon`, `northDeg`, `utcOffset` — все обязательны внутри объекта; объект или null): хранение (S2 — миграция alembic, S3 — миграция как принято; JSON-колонка или четыре колонки), валидация диапазонов по схеме `Geo` (422), POST/PUT `/complexes`, `GET /complexes/{id}`, экспорт/импорт, сид.
2. `EnvType` + `guest_parking` (валидация, `GET /env-catalog` из `contract/env-catalog.json`).
3. Тесты: всё в `contract/tests` (включая `test_v18.py`) зелёное на пустой базе с обоими сидами (`showcase.json` и `demo-project.json`); свой тест стека на geo.
4. Только BE2, после зелёных тестов: `/home/claude/sandbox/update-snap.sh 1.8`.
Отчёт `docs/stage9/reports/BE2.md` / `BE3.md`.
