# Бриф B2 — админка на React

Цель: админка «варианта 2» с полным CRUD по контракту, удобная менеджеру отдела продаж.

## Зона

Меняешь: `web/src/admin/**`, `web/src/ui/**` (общий UI-кит: витрина B1 тоже может его импортировать — держи API
компонентов стабильным), `e2e/web/test_admin*.py`.
Импортируешь без правок: `web/src/api/**`, `web/src/auth/**` (вход уже есть: `useAuth.login/logout`),
`web/src/lib/**` (зона B1).
Не трогаешь: `main.tsx`, `styles.css`, `vite.config.ts`, `src/showcase/**`. Зависимости ставь только так:
`cd web && flock /tmp/web-npm.lock npm install <пакет>`. `npm run build` не запускай. Проверка типов:
`npx tsc --noEmit 2>&1 | grep -E 'src/(admin|ui)/'`.

## Маршруты

Под `/app/admin/*`: вход, затем раскладка с боковым меню — ЖК, Корпуса, Квартиры, Район, Файлы, Рендер, Заявки,
Журнал (только admin).

## Задачи

1. **Вход:** форма, ошибки, роль в шапке, выход; ответ 401 → снова вход.
2. **ЖК:** список (ComplexSummary); создать, переименовать; удалить — только admin (у editor кнопка неактивна с
   подсказкой); импорт JSON (файл → `POST /complexes/import`); экспорт (`GET /complexes/{id}/export` → скачивание).
3. **Корпуса:** таблица и форма — name, code, kind, frame, material, color (палитра или null = «цвет материала»),
   floors, perFloor, x, z, rot, ptype для паркинга. Валидация как в контракте; при сохранении предупреди, что
   квартиры пересчитаются, а правки сохранятся по номерам. Карта участка — SVG сверху, как locatorSVG прототипа:
   корпуса и объекты района, перетаскивание меняет x/z, ручка поворота — rot, сетка и масштаб в метрах.
4. **Квартиры:**
   - таблица с фильтрами контракта: корпус, категория, статус, комнаты, этаж, цена и площадь от–до, ипотека;
   - пагинация limit/offset;
   - правка в строке: статус, цена, площадь, комнаты, назначение, вид, mortgageOverride (мультивыбор программ или
     «авто»);
   - массовые действия по выделенным: статус, цена ±%;
   - показ вычисленных программ ипотеки.
5. **Район:** список и форма объекта — type, name, x, z, rot.
   - shop/house/school/hospital: выбор 3D-модели из
     `/static/models/kenney-city-commercial/catalog.json` с превью `previews/<model>.png` (поле `model` контракта 1.1);
   - installation: CSS-пресет из `/proto/css/objects/manifest.json` и свой CSS до 8000 символов.
6. **Файлы:** загрузка (kind render/model/pano/css + файл; 413 и 415 — понятные ошибки), список с превью картинок,
   удаление.
7. **Рендер** (контракт 1.1):
   - запуск: frames или panos × preview или final;
   - список задач ЖК (`GET /complexes/{id}/render-jobs`) с прогрессом: опрос раз в 2 с, пока есть queued/running;
   - плашка «устарел», если geometryHash задачи ≠ ЖК;
   - просмотр результата: лента кадров из `manifestUrl`;
   - ответ 501 → «сервер рендера не подключён» (сейчас так).
8. **Заявки:** таблица (`GET /leads`), выгрузка CSV на клиенте. **Журнал:** таблица (`GET /audit`), только admin.
9. **UI-кит `web/src/ui`:** Button, Input, NumberInput, Select, Field (подпись и ошибка), Modal/Drawer, Table,
   Toast, ConfirmDialog, Badge (статусы квартир), EmptyState, Spinner. Тёмная тема как у прототипа (ink, indigo,
   Manrope); доступность: подписи полей, видимый фокус, Esc закрывает окна.
10. **Тесты `e2e/web/test_admin.py`:**
    - вход с неверным и верным паролем;
    - создать ЖК → добавить корпус → квартиры созданы (число = floors × perFloor);
    - правка цены квартиры → видна в `GET /units/{id}`;
    - объект района с model;
    - загрузка CSS-файла;
    - editor не видит журнал;
    - выход.
    Скриншоты ключевых экранов смотри сам.

## Запуск для разработки

```
cd /home/claude/snap/stacks/s2-python && DATABASE_URL=postgresql+psycopg://zhk@127.0.0.1:5432/zhk_b2 \
  MODELS_DIR=/home/claude/panorama/assets/models PROTO_DIR=/home/claude/panorama/frontend-proto \
  nohup uvicorn app.main:app --port 8302 > /tmp/b2-s2.log 2>&1 &
cd /home/claude/panorama/web && ZHK_API=http://127.0.0.1:8302 PORT=5302 VITE_CACHE_DIR=node_modules/.vite-b2 \
  nohup npx vite > /tmp/b2-vite.log 2>&1 &
```

Админка: http://127.0.0.1:5302/app/admin. Тесты: `ZHK_SITE=http://127.0.0.1:8302 ZHK_WEB=http://127.0.0.1:5302/app
python3 -m pytest -q e2e/web/test_admin.py`. Отчёт: `docs/stage2/reports/B2-web-admin.md`.
