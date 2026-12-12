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
