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
