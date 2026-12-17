# Бриф BE2 (S2 Python) и BE3 (S3 TypeScript) — контракт 1.7

Каждый — только свой стек, по эталону `contract/tools/*.py` (S3 — порт):
1. `Complex.district`: колонка (S2 — миграция alembic, S3 — миграция/DDL как принято), валидация по схеме `District` (pattern, 40 символов, null), POST/PUT `/complexes` (ComplexInput), ответы `GET /complexes` (summary), `GET /complexes/{id}`, экспорт и импорт (`complexes[].district`), сид (многопроектный `showcase.json`).
2. `Building.storageBays`: колонка, вход/выход, валидация 0..60 или null, только для underground (для остальных — null); генерация мест и кладовых — `storage_bays`, `_is_store` (первый ряд, остаток — последний ряд, кладовая у проезда, `tech` за ними; сортировка кладовых по (row, x0) — нумерация `P1-К01…`). Пересборка паркинга при PATCH, как для других полей паркинга. Для Авроры результат не меняется (`storageBays = null`).
3. `EnvType` + `lane`, `promenade` (валидация, `GET /env-catalog` из `contract/env-catalog.json`).
4. Тесты: старые + `test_v16.py` + `test_v17.py` зелёные на пустой базе с обоими сидами; свои тесты стека на district и storageBays. Время старта с showcase.json — в отчёт.
5. Только BE2, после зелёных тестов: `/home/claude/sandbox/update-snap.sh 1.7` (снимок для фронтов).
Отчёт `docs/stage8b/reports/BE2.md` / `BE3.md`.
