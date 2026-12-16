# Этап 8 — линейка Arena City: четыре новых ЖК (общий бриф)

Репозиторий `/home/claude/panorama`, ветка `stage2`. Заказчик дал описание четырёх ЖК (ниже). Координатор уже сделал
**контракт 1.6** и эталонные данные — читай первым: `contract/openapi.yaml` (v1.6), `contract/tools/layouts.py`
(`floor_heights`, `floor_y`, `unit_ceiling`, шаблоны `arena-{biz,plus,lite}-{4,5,6}`), `contract/tools/finishes.py` (`unit_finish`, `first_price`),
`contract/tools/make_arena.py`, `contract/env-catalog.json` (4 новых типа), `contract/seed/showcase.json` (Аврора + четыре Arena),
`contract/tests/test_v16.py`. План участков: `/home/claude/shots/s6/arena-plan.png`.

## Заказ (как сформулировал заказчик)
Во всех ЖК: на первом этаже коммерция (витражные окна; потолок 4,2 м на первой линии и 3,9 м на второй), на этаже 4–6 квартир, одна треть
квартир — чистовые, остальные предчистовые; монолитный железобетон; очереди = корпуса.
1. **Arena City Park** — бизнес, 6 этажей, АКП на типовых, клинкер на первом; потолки 3 м (3,3 м на первом жилом и последнем); закрытый двор,
   электрозарядные станции, амфитеатр, прогулочная аллея; 274 квартиры, 5 очередей.
2. **Arena City Balance** — комфорт+, 6 этажей, АКП и гранит на первом; детские площадки и инсталляции; 274 квартиры, 5 очередей.
3. **Arena City Sport** — комфорт lite, 6 этажей, декоративная штукатурка и клинкер на первом; потолки 2,7 м (3,0 м на крайних); 274 квартиры, 7 очередей.
4. **Arena City Life** — бизнес, 7–12 этажей, АКП, первый этаж камень или клинкер; прогулочная аллея с барбекю и зоной отдыха; 339 квартир, 5 очередей.

## Что нового в контракте 1.6 (то, что нужно реализовать)
- `Building.material` ∈ + `acp` (АКП), `granite`, `plaster`; `Building.groundMaterial` (материал первого этажа, null = как `material`);
  `Building.finishMix` (доля чистовых; квартира продаётся в ОДНОЙ отделке: `unit_finish`, `finishPrices` из одного ключа, `Unit.price` — цена в ней).
- Шаблоны: `Layout.edgeFloorHeight/edgeCeiling/groundCeilings`, класс `business|comfort-plus|comfort-lite`; в `ground` слоты `side: back` (вторая линия на стороне двора).
- Геометрия: `sections[].floorY` — отметки низа этажей (этаж 1 = 4,5 м; этаж 2 и последний — `edgeFloorHeight`; остальные `floorHeight`);
  старые шаблоны дают прежние значения. `Unit.ceiling` (readOnly): квартира — потолок типового/крайнего этажа, коммерция — 4,2 front / 3,9 back.
- `EnvType` ∈ + `ev_charger`, `amphitheater`, `bbq`, `lounge` (размеры — `env-catalog.json`).
- Витрина `contract/seed/showcase.json` (5 ЖК) — для показа; `demo-project.json` (одна Аврора) остаётся сидом для тестов.

## Правила (как на этапах 4–7)
Только своя зона; `contract/**` не правь (нашёл ошибку в эталоне — напиши в отчёте, не правь); git не трогай; чужие процессы не останавливай; Postgres
127.0.0.1:5432 (`zhk`), если лежит — `su postgres -c "/usr/lib/postgresql/16/bin/pg_ctl -D /home/claude/pgdata -o '-p 5432 -k /tmp' -l /tmp/pg.log start"`;
браузер — `/usr/bin/google-chrome` через Playwright; CPU 2 ядра — один браузер и один сборщик за раз; большие JSON не печатать (`showcase.json` ~ 8 МБ, `demo-data.js` — только grep/head -c);
визуал — скриншотами, смотри сам; деньги «млн ₸»; бесплатные ресурсы; отчёт `docs/stage8/reports/<зона>.md` до 250 слов последним шагом.

| Агент | Зона | Порты | База |
| --- | --- | --- | --- |
| BE2 | `stacks/s2-python/**` (миграция alembic для новых колонок) | 8302 | zhk8_s2 |
| BE3 | `stacks/s3-typescript/**` | 8303 | zhk8_s3 |
| ENG | `frontend-proto/**`, `services/renderer/**`, `e2e/proto` | 8102, 8490 | zhk8_eng |
| WEB | `web/**`, `e2e/web`, `deploy/**`, `docker-compose.yml` | 8203, vite 5201 | zhk8_web |

Тесты контракта: `ZHK_BASE_URL=http://127.0.0.1:<порт>/api/v1 ZHK_SKIP_RENDER=1 python3 -m pytest contract/tests -q` — все старые (83) плюс новые `test_v16.py` зелёные на обоих бэкендах.
