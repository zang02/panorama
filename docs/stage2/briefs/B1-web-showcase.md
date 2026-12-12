# Бриф B1 — витрина на React и React Three Fiber

Цель: «вариант 2» — новая витрина выбора квартиры на современном стеке. По функциям не хуже прототипа, по виду
ближе к реальности. Ориентир — BI Group: панорама ЖК, подсветка квартир, планировка при наведении, этажи, список с
фильтрами.

## Зона

Меняешь: `web/src/showcase/**`, `web/src/lib/**`, `web/public/**`, `e2e/web/test_showcase*.py`.
Импортируешь без правок: `web/src/api/**` (клиент и типы контракта), `web/src/auth/**`, `web/src/ui/**` (UI-кит
агента админки B2).
Не трогаешь: `main.tsx`, `styles.css`, `vite.config.ts`, `src/admin/**`. Зависимости ставь только так:
`cd web && flock /tmp/web-npm.lock npm install <пакет>`. `npm run build` не запускай (dist общий). Проверка типов:
`cd web && npx tsc --noEmit 2>&1 | grep -E 'src/(showcase|lib)/'` — ошибки чужих зон игнорируй.

## Эталон

Прототип `frontend-proto`: `js/scene/engine.js`, `js/buildings/residential.js`, `js/parking/*.js`, `js/env/*.js`,
`js/core/constants.js`, `js/ui/plans.js`, `index.html`. Перенеси сцену на TS и R3F с той же геометрией (метры,
Y вверх, та же раскладка квартир по фасаду по floor/idx), чтобы полигоны серверного рендера совпадали с 3D.

## Задачи

1. **Сцена (R3F + drei):**
   - земля и благоустройство;
   - корпуса: каркас tower/slab/terraced/lshape, материалы glass/clinker/stone/brick/concrete (PBR), цвет;
   - фасадные ячейки квартир: инстансинг, режимы «как есть» и «по статусу», подсветка при наведении, клик;
   - первый этаж коммерции, паркинг (above/underground/guest);
   - объекты района всех 10 типов; installation — по CSS-переменным, как в прототипе;
   - модели Kenney по `catalog.json`: поле `model` объекта; envDefaults для shop/house/school/hospital;
     детерминированное кольцо городского контекста в стиле «макет» (светлый матовый материал по умолчанию,
     текстура Kenney — переключателем);
   - небо, солнце, мягкие тени, лёгкий туман;
   - камера: OrbitControls с ограничениями плюс несколько точек обзора 360° со стрелками перехода, как в
     прототипе, с плавными переходами.
2. **Интерфейс:**
   - выбор ЖК;
   - фильтры: категория, комнаты, статус, цена от–до и площадь от–до ручным вводом, ипотечная программа;
   - список результатов, синхронный с подсветкой в 3D;
   - карточка квартиры: планировка SVG (как planSVG прототипа), площадь, цена, этаж, программы ипотеки по названиям
     из `/mortgage/programs`, форма заявки → `POST /leads` с обработкой 422 и 429;
   - вид этажа: корпус → этаж → 2D-план с квартирами по статусу, клик → карточка;
   - адаптив: на мобильном нижняя шторка.
3. **Фото-режим.** Если у ЖК есть готовый серверный рендер (`GET /complexes/{id}/render-jobs` → kind=frames,
   state=done → `manifestUrl`, формат — `contract/renderer-api.md`), кнопка «Фото» показывает кадры облёта с
   перетаскиванием и SVG-полигонами квартир (наведение и клик — как в 3D). hash манифеста ≠ geometryHash ЖК →
   плашка «рендер устарел». Пока бэкенд без рендера — фикстура для разработки в `web/public/dev/` (собери из
   `frontend-proto/variants/b-flyby`: манифест и кадры, id квартир сопоставь по номеру) и режим `?photo=dev`.
4. **Данные:** TanStack Query, типы из `src/api/schema.d.ts`. Цены в контракте — млн ₽, как в прототипе.
5. **Производительность:** корпус до 60 этажей × 60 квартир без провала FPS (инстансинг, общий материал на
   группу), ленивые GLB (`useGLTF.preload`), Suspense-заглушки.
6. **Тесты `e2e/web/test_showcase.py`** (pytest + `e2e/conftest.py`, база через `ZHK_WEB`):
   - загрузка, canvas, нет ошибок консоли;
   - фильтры: число результатов = API с теми же фильтрами;
   - карточка, заявка (201 и видна в `GET /leads`);
   - вид этажа, фото-режим на фикстуре.
7. **Визуал** проверяй скриншотами 1440×900 и 390×844 и смотри их сам. Цель — аккуратно, «дорого», без мусора.

## Запуск для разработки

```
cd /home/claude/snap/stacks/s3-typescript && PORT=8203 DATABASE_URL=postgres://zhk@127.0.0.1:5432/zhk_b1 \
  MODELS_DIR=/home/claude/panorama/assets/models nohup npx tsx src/index.ts > /tmp/b1-s3.log 2>&1 &
cd /home/claude/panorama/web && ZHK_API=http://127.0.0.1:8203 PORT=5201 VITE_CACHE_DIR=node_modules/.vite-b1 \
  nohup npx vite > /tmp/b1-vite.log 2>&1 &
```

Витрина: http://127.0.0.1:5201/app/. Тесты: `ZHK_SITE=http://127.0.0.1:8203 ZHK_WEB=http://127.0.0.1:5201/app
python3 -m pytest -q e2e/web/test_showcase.py`. Отчёт: `docs/stage2/reports/B1-web-showcase.md`.
