# ENG: этап 8 (Arena City)

**Сделано**
- `shared/env3d.js`: `ev_charger`, `amphitheater`, `bbq`, `lounge` по габаритам каталога. Все укладываются в свой w×d (проверяет тест). Типы добавлены в `constants.js`, в админку и в `data/env-catalog.json`.
- `sectional.js`: высоты этажей только по `floorY` (без поля работает старая формула); `site.js` считает `floorY` для корпусов без geometry. Витражи коммерции на высоту `Unit.ceiling` (4,2 / 3,9 м), импосты ~1,5 м, витрины и вход со стороны двора.
- Материалы `acp`, `granite`, `plaster` и `groundMaterial`. Процедурные текстуры (`proc-acp/granite/plaster/clinker`) работают и при `?tex=0`; `stone` на первом этаже — фото `stone-masonry`.
- Карточка: «Потолок 3,3 м» и строка «Отделка: чистовая/предчистовая» (при одном ключе в `finishPrices`) вместо выбора. Админка: материал, `groundMaterial`, `finishMix` в %, шаблоны по классам; `bldBody` передаёт новые поля.
- Blender: `wall_acp/granite/plaster` (непрямоугольные тайлы), `wall-ev`, `wall-brick`. Объекты двора и высоты идут через общую сцену. Превью Arena Park (12 кадров, 640×360, 16 сэмплов, текстуры 2k): **207 с** при загрузке CPU другими агентами; кадры в `/home/claude/shots/s8/eng-blender-park-*.jpg`.
- Демо-режим остаётся на Авроре: `demo-project.json` и `data/*` обновлены, `gen_demo_js.py` перезапущен.

**Тесты**
- `e2e/proto/test_stage8.py`: 16 новых, зелёные на showcase (S2, 8102).
- Старые 44 (1 skip) зелёные на сиде `demo-project.json` (8112).
- Renderer: 18 зелёных, из них 4 новых (`test_arena.py`).
- Старые тесты на showcase не запускать: первым в списке API идёт Balance (по алфавиту), а они ждут Аврору (двухуровневый паркинг, кирпич, камень).

**Скриншоты:** `/home/claude/shots/s8/eng-*.png` (общий вид, двор сверху, фасад, объекты двора).

**Замечание к эталону:** ошибок в `contract/**` не нашёл.
