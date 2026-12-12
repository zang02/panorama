# Отчёт R — сервис рендера и модели Kenney в движке

## Сделано
- **Движок прототипа.** `js/scene/models.js` (`APP.Models`, `APP.MODELS_BASE`: `/static/models/` на `/proto/…`, иначе путь от скрипта к `assets/models/`),
  `js/scene/context.js` (кольцо городского контекста от id ЖК: не пересекает корпуса, объекты, дороги и газон, фасады к ЖК).
  Объект района с `model` грузится через GLTFLoader, при ошибке остаётся процедурная модель. Опции `Scene.opts.envDefaultModels` и
  `Scene.opts.context` (оба `false` по умолчанию), `Scene.ready()`. Материалы получили имена (ключи замены в Blender).
  В index/admin/variants добавлены только `<script>` GLTFLoader, models.js, context.js. `tools/test_core.js` — ALL PASS.
- **Исправление движка:** в «террасном» каркасе окна верхних этажей были утоплены в стену (невидимы на рендере); теперь на плоскости фасада.
- **`frontend-proto/render/export.html` + `export.js`:** сцена движком, GLB, камеры, полигоны (обрезка кадром, лучи на перекрытие; у частично закрытых —
  оболочка видимых точек), точки панорам (двор, входы, виды из окон) с маркерами квартир.
- **`services/renderer`:** `export_scene.py`, `blender_render.py` + `blender_materials.py` + `textures.py` (кирпич, клинкер, камень, бетон, стекло,
  плитка, асфальт, газон с дымкой, небо Nishita, Cycles CPU + OIDN, AgX), `pipeline.py`, `service.py` (FIFO, восстановление после перезапуска, отмена),
  `cli.py`, `tools/overlay.py`, Dockerfile (контекст — корень, порт `$PORT`, `/health`, том `/data/render`), requirements, README.

## Запуск
`cd services/renderer && python service.py` (8490); отладка: `python cli.py ../../contract/seed/demo-project.json out/ --quality preview`,
`python tools/overlay.py out/ --sheet`. Подробности — `services/renderer/README.md`.

## Результаты
- `pytest services/renderer/tests`: **10 passed, 194 с** (API, манифест по контракту, полигоны внутри кадра и только с id ЖК, кадры 640×360, панорамы 2048×1024, FIFO и перезапуск).
- **Совпадение:** `samples/*_overlay.jpg` — контуры ложатся на окна во всех проверенных кадрах (preview 4 кадра, final 1600×900).
- **Время preview «Аврора»** (12 кадров 640×360, 16 сэмплов): 77 с стенного при малой чужой нагрузке; Blender 145 с CPU → ~87 с на 2 свободных ядрах (лимит 3 мин).
  При нагрузке соседних агентов (load 5–8) стенное время доходило до 200 с, поэтому тест проверяет CPU-оценку на 2 ядра.
- Final: 72 кадра 1600×900 × 24 сэмпла ≈ 2 ч на 2 ядрах (оценка по 266 CPU-с на кадр при 64 сэмплах); образец — один кадр, 64 сэмпла.
- Образцы: `services/renderer/samples/` (4 preview с полигонами, манифест preview, 1 final с моделями Kenney в районе).

## Не сделано / известные проблемы
- Docker-образ не собирался (Docker Hub закрыт); Dockerfile не проверен сборкой.
- Горизонт — мягкая дымка, не фото; контекст — светлый «макет». GPU не используется.
- Панорамы final (4096×2048, до 9 точек) не рендерились целиком; preview-панорамы проверены (маркеры ложатся на окна).
- Полигон частично закрытой квартиры — оболочка видимых точек сетки 7×7, допуск порядка 1/12 размера окна.

## Правки в чужих зонах
- `variants/b-flyby/b-common.js` (`geoHash`): не учитывает `env.model`; по контракту 1.1 `model` входит в geometryHash.
- Витрина прототипа (A): включить `APP.Scene.opts.context=true` перед `rebuild`; при желании `opts.envDefaultModels`.
- Витрина React (B1): модели грузить по ключу `набор/модель` с `catalog.json` (масштаб 9, фасад в +Z).
