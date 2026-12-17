# Бриф BE2 (S2 Python) и BE3 (S3 TypeScript) — контракт 1.7

Предыдущий агент начал 1.7 в твоём стеке (незакоммиченные изменения: `git diff -- stacks/<твой стек>`, новые миграции/тесты) и был остановлен — проверь, доведи и дополни. Каждый — только свой стек, по эталону `contract/tools/*.py` (S3 — порт):
1. `Complex.district`: колонка, валидация по схеме `District`, POST/PUT `/complexes`, ответы `GET /complexes` (summary) и `GET /complexes/{id}`, экспорт/импорт, сид.
2. `Building.phase`: колонка, вход/выход, валидация (`^[A-Z0-9]+$`, ≤ 8, null), экспорт/импорт.
3. `Building.storageBays`: колонка, валидация 0..60 или null (только underground), генерация — `storage_bays`, `_is_store` (первый ряд, остаток — последний ряд, кладовая у проезда, `tech` за ними; кладовые по (row, x0) → `P1-К01…`); пересборка паркинга при PATCH. Аврора не меняется.
4. `EnvType` + `lane`, `promenade`; `GET /env-catalog` из `contract/env-catalog.json`.
5. Сид `showcase.json` (~8 900 помещений): время старта на пустой базе — в отчёт; если > 20 с — массовая вставка.
6. Тесты: всё в `contract/tests` (с `test_v16.py`, `test_v17.py`) зелёное на пустой базе с обоими сидами; свои тесты стека на district, phase, storageBays.
7. Только BE2, после зелёных тестов: `/home/claude/sandbox/update-snap.sh 1.7` (снимок для фронтов).
Отчёт `docs/stage8b/reports/BE2.md` / `BE3.md`.
