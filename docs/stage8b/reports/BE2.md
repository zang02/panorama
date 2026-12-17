# BE2 (S2 Python) — контракт 1.7

**Сделано** (`stacks/s2-python`):
- Миграция alembic `0006_v17_district`: `complexes.district`, `buildings.storage_bays`, `buildings.phase`.
- `Complex.district` (валидация `District`): POST/PUT (не передан — не меняется, null — снимает), summary, `GET /complexes/{id}`, экспорт/импорт, сид.
- `Building.phase` (`^[A-Z0-9]+$`, ≤8, null): вход/выход, экспорт/импорт, geometryHash. (Предыдущий агент его не сделал — добавлено.)
- `Building.storageBays` 0..60/null (только underground), генерация через эталон `parking.py`, пересборка при PUT.
- `EnvType` + `lane`, `promenade`; `/env-catalog` из `contract/env-catalog.json`.
- Свои тесты: `tests/test_s2_v17.py` (district, storageBays, phase) — 6 passed.

**Тесты контракта** (пустая база, showcase + Аврора): 96 passed, 1 skipped, **1 failed**: `test_v17.py::test_api_district_phase_storage_bays` — схема-валидатор падает на `env[].w` 477.4 / 785.0 (Улица/Бульвар Arena City): `openapi.yaml` EnvInput/EnvObject `w`,`d` имеют `maximum: 400`, а эталонный `showcase.json` содержит больше. **Ошибка эталона** (поднять максимум в openapi либо уменьшить размеры в сиде). В S2 лимит `w`/`d` объекта района временно поднят до 1000, иначе сид не импортируется.

**Старт на пустой базе** с showcase.json (~8 900 помещений): ~4 с — массовая вставка не нужна.

`update-snap.sh 1.7` выполнен (снимок = 1.7).
