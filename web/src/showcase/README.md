# Витрина выбора квартиры (React + React Three Fiber)

Маршрут `/` (`web/src/showcase/ShowcasePage.tsx`). Данные — через TanStack Query по контракту v1.1, состояние — zustand
(`store.ts`: сцена R3F не видит React-контекст, поэтому всё общее лежит в сторе).

- `scene/` — 3D: `Scene3D` (небо, солнце, тени, туман), `Residential`/`Cells` (корпус и инстансированные окна-ячейки),
  `Parking`, `Env` (10 типов района, модели Kenney, «инсталляция» по CSS-переменным), `City` (кольцо контекста),
  `Ground`, `CameraRig` + `views` (точки обзора 360°, перелёты), `Markers` (подсветка), `labels` (подписи DOM-слоем).
- `ui/` — фильтры, список, карточка и заявка, вид этажа, фото-режим, нижняя шторка, оверлеи.
- `../lib/` — геометрия (`layout.ts`, 1-в-1 с прототипом), фильтры, планировки SVG, текстуры, раскладка контекста.

Режимы: 3D, Фото (кадры серверного облёта по `render-jobs`, `?photo=dev` — фикстура `web/public/dev`), Этаж.
Отладка в dev: `window.__showcase` — стор.

Тесты: `ZHK_SITE=http://127.0.0.1:8203 ZHK_WEB=http://127.0.0.1:5201/app python3 -m pytest -q e2e/web/test_showcase.py`.

## Контракт 1.2: секционные корпуса

- `scene/sectional.ts` строит корпус с `geometry` боксами (секции своей высоты, окна по `facade` квартир, лоджии, витрины, входы со двора,
  парапеты, машинные над ядрами); `SectionalBuilding.tsx` — материалы и интерактивные окна (`Cells` с `owners`: окон больше, чем квартир).
  Без `geometry` работает прежний `Residential` (сетка прототипа).
- `lib/sections.ts` — раскладка окон и комнат по `plan`; `lib/plan.tsx` — планировка в карточке по контуру; `ui/FloorView.tsx` — план секции.
- `scene/Courtyard.tsx` и `Ground.tsx` — двор, дорожки от входов, улицы кольцом; `lib/context.ts` — контекст Kenney за кварталом.
- Фильтр «Вид» (`lib/filters.ts`, поле `view`) — клиентский, по `side` и `corner`.
- Поворот `rot` — градусы, как в контракте.

## Контракт 1.7: район и очереди

- `ui/ComplexPicker.tsx` — окно выбора ЖК (список по районам + поле «Название ЖК»; на телефоне — лист на всю высоту).
- Очередь = квадрат корпусов с одной `Building.phase`: метки над квадратами (`scene/District.tsx`, клик — камера и фильтр, `actions.ts`),
  фильтр «Очередь» (`Filters.phases`, `lib/phases.ts`), карточка «Очередь A · корпус A1 · …».
- Паркинги по очередям: `parkingSite.ts` (выбранный паркинг в сторе `parkingBuildingId`), выбор PA… в `ui/ParkingOverlay.tsx`.
- Район: соседние ЖК (`useNeighbors`, GET /complexes/{id}) рисуются упрощённо (`ZHK3D.massingMany`), подробно — только `?q=high`;
  объекты без повторов (`lib/district.ts`), улицы и газон — по всему району (`siteStreets(…, extra)`), дворы — `scene/Courtyard.tsx`.
- Отладка: `window.__scene`, `__camera`, `__gl`.
