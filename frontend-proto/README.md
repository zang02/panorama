# ЖК-витрина (прототип): структура проекта

Без сборки приложения: статический сайт на vanilla JS. Работает в двух режимах, выбор — при старте страницы:

| Режим | Когда | Данные |
| --- | --- | --- |
| **API** | страница открыта с бэкенда (`/proto/`) и `GET /api/v1/health` отвечает 200 | настоящий API контракта v1.1 (S2 или S3), правки в админке — вызовами API |
| **Демо** | открытие файлом, артефактом, `/health` недоступен | localStorage, как в первой версии прототипа |

Режим показывает бейдж в шапке («Данные: API» / «Демо-режим»), его же отдаёт `APP.mode`.

```
index.html            витрина: фильтры, карточка, заявка (POST /leads); обновление данных при фокусе, раз в 30 с и по BroadcastChannel('zhk')
admin.html            админка: вход, ЖК, корпуса, дизайн, район (модели Kenney), квартиры, импорт/экспорт, файлы, заявки, журнал
js/core/api.js        клиент API: fetch, Bearer из sessionStorage, ошибки {error:{code,message,details}} → ApiError
js/core/store.js      APP.detectMode / loadAsync / activate / reloadActive; демо-хранилище load/save; BroadcastChannel (notify/onChange)
js/core/              constants, css, mortgage, units (справочники и генерация демо-данных)
js/scene/, buildings/, parking/, env/   3D-движок (зона рендера)
js/shared/sun.js      общий модуль солнца ZHK3D.sun (порт contract/tools/sun.py): position, times, sceneDir, boxes, insolation, klass, windowSides; работает и в Web Worker; сверка — data/sun-fixtures.json
js/scene/sun-mode.js  режим «Солнце» (дата, время, ▶, свет, тени, небо), инсоляция квартир в Web Worker (js/scene/insol-worker.js), компас
js/ui/plans.js        SVG-планировка, локатор квартиры в корпусе
css/tailwind.css      статический Tailwind (собирается tools/vendor.sh), css/objects/ — CSS-пресеты инсталляций
vendor/               three r128 (готовый), Manrope, Font Awesome, Photo Sphere Viewer — всё локально, без CDN
variants/b-flyby/     вариант B: облёт из кадров + SVG-полигоны (в API-режиме кадры берутся из последнего рендера ЖК)
variants/d-hybrid/    вариант D: 3D + GLB-корпуса + 360°-точки
tools/                vendor.sh, конфиг Tailwind, test_core.js
```

## Запуск
Прототип раздают оба бэкенда: `http://<хост>/proto/` (`/proto/admin.html`, `/proto/variants/b-flyby/flyby.html`).
Логины: `admin@example.com` / `admin12345` (все права), `editor@example.com` / `editor12345` (без удаления ЖК и журнала).
Без бэкенда: любой статический сервер (`python3 -m http.server`) — откроется демо-режим.

## Vendor и Tailwind без CDN
`tools/vendor.sh` (Node 18+, npm) ставит версии из `tools/package-lock.json` и пересобирает `vendor/fonts`, `vendor/fontawesome`,
`vendor/photo-sphere-viewer`, `vendor/three-module` и `css/tailwind.css` (tailwindcss@3, тема: Manrope и цвета ink). `vendor/three` скрипт не трогает.
После добавления новых Tailwind-классов в HTML или `js/**` пересоберите стили:
`cd tools && npx tailwindcss -c tailwind.config.js -i tailwind.input.css -o ../css/tailwind.css --minify`.

## Вариант B в API-режиме
`GET /complexes/{id}/render-jobs` → первая задача `kind=frames`, `state=done` → `manifestUrl` (формат кадров из `contract/renderer-api.md`).
Если `geometryHash` задачи ≠ `geometryHash` ЖК — плашка «Рендер устарел». Нет готового рендера — пустое состояние со ссылкой на админку.

## Как добавить свой тип объекта района
Создайте `js/env/<имя>.js`, зарегистрируйте `APP.envBuilders.<тип>=function(e,cfg,grp){...}` (внутри `this` — сцена),
добавьте тип в `ENV_TYPES` (`js/core/constants.js`) и подключите скрипт в `index.html` и `admin.html`.
Порядок подключения: vendor → core → движок → UI.

## Инсталляции и свой CSS
Тип «Инсталляция»: форма, цвет, размер и подпись задаются CSS-переменными
(`--obj-color`, `--obj-shape: box|cylinder|sphere|cone|torus`, `--obj-w/h/d`, `--obj-glow`, `--obj-label`).
Три уровня: пресет-файл `css/objects/*.css` (список в `manifest.json`) → поле CSS в админке, действующее
только на этот объект → значения по умолчанию.

## Тесты
Браузерные: `ZHK_SITE=http://127.0.0.1:8102 python3 -m pytest -q e2e/proto` (против S2; для S3 — порт 8103). Подробности — `e2e/README.md`.
Прежние проверки движка без браузера — `tools/test_core.js` (нужен three@0.128 в `THREE_PATH`) и `RESULTS.md`.

## Линейка Arena City (контракт 1.6)
- Витрина `contract/seed/showcase.json` (Аврора + Arena City Park / Balance / Sport / Life) подаётся бэкендом через `SEED_PATH`; переключатель ЖК в шапке, камеры «Обзор» и «Сверху» считаются по габаритам квартала (`Scene._view`).
  Демо-режим без сервера остаётся на «Авроре» (`data/demo-project.json` → `js/core/demo-data.js`, `tools/gen_demo_js.py`).
- Высоты этажей — только по `geometry.sections[i].floorY` (`buildings/sectional.js`: `fyOf/fhOf`); без поля — прежняя формула. Для корпусов без `geometry` `site.js` считает `floorY` по шаблону (`edgeFloorHeight`).
- Материалы фасада `acp`, `granite`, `plaster` и облицовка первого этажа `groundMaterial` (`clinker` — процедурный `proc-clinker`, `stone` — фото `stone-masonry`, `granite`). Процедурные наборы
  (`shared/textures.js`: `proc-acp`, `proc-granite`, `proc-plaster`, `proc-clinker`) рисуются на canvas и работают и при `?tex=0`.
- Объекты двора `ev_charger`, `amphitheater`, `bbq`, `lounge` — в `shared/env3d.js` по габаритам `data/env-catalog.json`.
- Карточка квартиры: «Потолок 3,0 м» (`Unit.ceiling`); при одной отделке в `finishPrices` выбор отделки заменён строкой «Отделка: чистовая / предчистовая».
- Админка: материал, облицовка первого этажа, доля чистовых (`finishMix`, %), шаблоны сгруппированы по классам (`business`, `comfort-plus`, `comfort-lite`).
- Отладка и тесты: `window.__zhk.scene` ({complex, buildings: {id → материалы, текстуры, floorY}, env}) и `body[data-scene-complex]` обновляются при каждой перестройке сцены.
- Копии контракта в `data/` (`env-catalog.json`, `layouts.json`, `demo-project.json`) обновляются копированием из `contract/`; после — `tools/gen_layouts_js.py` и `tools/gen_demo_js.py`.

## Способы покупки и ипотека (контракт 1.9, этап 10)
- `js/shared/finance.js` (`ZHK3D.finance`) — порт `contract/tools/finance.py` один к одному: `quote`, `installment`, `eligible`, `financing`, `validateCatalog`, `handoverMonths`, `rnd` (+ `quoteById`, `catalogError`). Работает в окне и в Node (`require`); сверка — `data/finance-fixtures.json`.
- `js/core/finance-store.js` (`APP.Fin`) — каталог (`APP.finCatalog`), `Unit.financing` (API — поле сервера, демо и файл — считается в браузере и не пишется в localStorage), подписи стадий («ДДУ · сдача IV кв. 2027»), заявки демо-режима.
- `js/ui/buy.js` — блок «Способы покупки» карточки (вкладки; ≤ 639 px — аккордеон), `css/buy.css`; `js/ui/fin-admin.js` — админка «Ипотека» и «Программы ЖК».
- Режим файла: каталог встроен в `js/core/demo-data.js` (`APP.DEMO_FINANCE`, `tools/gen_demo_js.py`); правки админки лежат в сохранении проекта (`finance`); старое сохранение без `salesStage`/`handover`/`quotas` дополняется из витрины по названию ЖК.
- С сервером: `GET/PUT /finance`, `financing` из API; расчёт всегда локальный.
- Тесты: `e2e/proto/test_stage10.py` (большая часть — `file://`, сервер не нужен).
