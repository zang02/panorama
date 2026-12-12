# Бриф A — прототип на API

Цель: прототип (vanilla JS) работает с настоящим API любого стека (S2 или S3) вместо localStorage, без CDN, и покрыт
браузерными тестами. Это «вариант 1» для клиента: знакомый интерфейс поверх настоящей базы.

## Зона

Меняешь: `frontend-proto/{index.html, admin.html, js/core/store.js, js/core/api.js (новый), js/ui/**, css/**,
vendor/** (кроме готового vendor/three), variants/**, tools/**, README.md}`, `e2e/proto/**`.

Не трогай: `js/scene/**`, `js/buildings/**`, `js/parking/**`, `js/env/**`, `js/core/{constants,units,mortgage,css}.js`,
`render/**` — зона агента рендера R. Он добавляет в движок модели Kenney и может вставлять в index.html/admin.html
строки `<script>` для новых модулей движка — не удаляй их и держи порядок подключения: vendor → core → движок → UI.

## Задачи по порядку

1. **Без CDN.** Все страницы (вкл. variants) берут three из `vendor/three/*`. Tailwind — статический
   `css/tailwind.css`, собранный tailwindcss@3 CLI из npm (конфиг с цветами ink и Manrope, как во встроенном
   `tailwind.config`); убрать cdn.tailwindcss.com. Manrope и Font Awesome — локально из npm
   (@fontsource/manrope, @fortawesome/fontawesome-free) в `vendor/`. Photo Sphere Viewer для tour.html — из npm в
   `vendor/`. Скрипт `tools/vendor.sh` пересобирает vendor и tailwind.css. Внешний вид — как раньше (сравни скриншоты).
2. **Режимы данных.** API-режим, если страница открыта с бэкенда (`GET /api/v1/health` = 200); иначе демо-режим
   (localStorage, как сейчас — для открытия файлом или артефактом). Бейдж режима в шапке.
   `js/core/api.js` — обёртка fetch: база `/api/v1`, Bearer-токен из sessionStorage, ошибки контракта `{code,message}`.
   `store.js` — асинхронная загрузка (`APP.loadAsync`): список ЖК, активный ЖК, все квартиры с пагинацией,
   программы ипотеки; приведение к структуре прототипа `{v:3, activeId, complexes:[{id,name,buildings,units,env}]}`.
3. **Витрина (index.html)** работает на данных API со всеми прежними функциями. Карточка квартиры получает форму
   заявки (имя, телефон, комментарий) → `POST /leads`; 422 — подсветка полей, 429 — «слишком много заявок,
   попробуйте позже». Обновление данных: при фокусе вкладки, раз в 30 с и сразу по `BroadcastChannel('zhk')` из админки.
4. **Админка (admin.html).** Вход (email и пароль → `POST /auth/login`, токен в sessionStorage, роль в шапке,
   выход). Все правки — вызовами API:
   - ЖК: создать, переименовать, удалить (удаление только admin);
   - корпуса: POST/PUT/DELETE; сервер сам пересоздаёт квартиры — перечитай их;
   - квартиры: `PUT /units/{id}` (статус, цена, площадь, комнаты, назначение, вид, mortgageOverride);
   - объекты района: POST/PUT/DELETE `/env`; для installation — CSS-пресет и свой CSS; для shop/house/school/hospital —
     выбор 3D-модели из `catalog.json` (поле `model` контракта 1.1) с превью из `previews/`;
   - импорт и экспорт JSON, файлы (assets), заявки (`GET /leads`), журнал (`GET /audit`, только admin).
   Ошибки 401/403/422 — понятными сообщениями. После каждого сохранения — `BroadcastChannel('zhk').postMessage`.
5. **Вариант B (variants/b-flyby)** в API-режиме берёт последний готовый рендер ЖК:
   `GET /complexes/{id}/render-jobs` → первая задача kind=frames, state=done → `manifestUrl` (формат как
   polygons/<id>.json, img — абсолютные URL). geometryHash задачи ≠ ЖК → плашка «рендер устарел». Нет рендера —
   понятное пустое состояние со ссылкой на админку. Демо-режим — как сейчас.
6. **Тесты `e2e/proto`** (pytest + `e2e/conftest.py`), проходят против S2 и S3 без изменений:
   - витрина грузится из API (число квартир = API), есть WebGL-canvas, нет ошибок консоли;
   - ручные фильтры цены и площади;
   - карточка квартиры с программами ипотеки;
   - заявка → видна в `GET /leads`;
   - вход в админку с неверным и верным паролем;
   - правка цены в админке → витрина показывает новую цену;
   - объект района с model → GLB загружен (если R уже добавил поддержку; иначе отметь в отчёте);
   - демо-режим без API (перехват `/api/v1/health` → 404);
   - вариант B с манифестом рендера через `page.route` и фикстуру.

## Бэкенды для разработки (из снимка)

```
cd /home/claude/snap/stacks/s2-python && DATABASE_URL=postgresql+psycopg://zhk@127.0.0.1:5432/zhk_a2 \
  PROTO_DIR=/home/claude/panorama/frontend-proto MODELS_DIR=/home/claude/panorama/assets/models \
  nohup uvicorn app.main:app --port 8102 > /tmp/a-s2.log 2>&1 &
cd /home/claude/snap/stacks/s3-typescript && PORT=8103 DATABASE_URL=postgres://zhk@127.0.0.1:5432/zhk_a3 \
  PROTO_DIR=/home/claude/panorama/frontend-proto MODELS_DIR=/home/claude/panorama/assets/models \
  nohup npx tsx src/index.ts > /tmp/a-s3.log 2>&1 &
```

Прототип: http://127.0.0.1:8102/proto/ и http://127.0.0.1:8103/proto/. Тесты: `ZHK_SITE=http://127.0.0.1:8102
python3 -m pytest -q e2e/proto`. Отчёт: `docs/stage2/reports/A-proto-api.md`.
