# Бриф BE2 (S2 Python) и BE3 (S3 TypeScript) — контракт 1.6

Каждый агент — только свой стек. Реализуй контракт 1.6 как в эталоне `contract/tools/*.py` (Python-реализация — основа; для S3 — порт):
1. **Модель корпуса**: `material` (+acp, granite, plaster), `groundMaterial`, `finishMix` — вход (POST/PATCH корпуса, импорт, экспорт), хранение (S2: миграция alembic, S3: схема БД/DDL, как принято в стеке), ответ. Валидация: enum, finishMix 0..1.
2. **Шаблоны**: `GET /layouts` отдаёт новые шаблоны и поля (`edgeFloorHeight`, `edgeCeiling`, `groundCeilings`, слоты ground с `side: back`); читать `contract/layouts.json`.
3. **Геометрия корпуса**: `sections[].floorY` (`floor_heights`, `floor_y`), `edgeFloorHeight/edgeCeiling` в geometry, `height = floorY[-1]`. Для старых шаблонов результат прежний + `floorY`.
4. **Генерация квартир/коммерции**: нумерация коммерции по секциям — front-слоты, затем back; `side: back`, `view: 'во двор'`, цена ×0,75; `Unit.ceiling` (`unit_ceiling`: учитывает последний этаж СЕКЦИИ). `ceiling` — вычисляемое поле (по шаблону и этажности секции), отдельной колонкой хранить не нужно; в импорте игнорируй.
5. **Отделки**: `unit_finish` и `first_price(b, rough, area, floor, idx)` в генерации; `finish_prices`/`mortgageByFinish` — один ключ при `finishMix`; пересчёт при PATCH цены и корпуса.
6. **EnvType**: + `ev_charger`, `amphitheater`, `bbq`, `lounge` (валидация, `GET /env-catalog`).
7. **Сид**: `SEED_PATH` (переменная окружения; по умолчанию `contract/seed/demo-project.json`), многопроектный сид (`complexes` из нескольких ЖК) должен загружаться. Проверь `SEED_PATH=…/showcase.json` на пустой базе: 5 ЖК, Arena Park — 274 квартиры; время старта приемлемое (импорт ~ 7000 объектов) — при необходимости массовая вставка.
8. Тесты: старые 83 + `test_v16.py` (на ПУСТОЙ базе, оба режима сида) зелёные; добавь собственные тесты стека. Для S2 после завершения: `/home/claude/sandbox/update-snap.sh 1.6` (обновить снимок для фронтов) — только BE2.
Отчёт: что сделано, время старта с showcase.json, расхождения с эталоном.
