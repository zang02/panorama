# Сервис рендера ЖК (Blender)

Реалистичные кадры облёта и панорамы 360° из данных админки, с точными полигонами квартир. API — `contract/renderer-api.md`.

## Как устроено

1. `frontend-proto/render/export.html` строит сцену тем же движком, что и прототип (корпуса, паркинги, объекты района,
   модели Kenney, кольцо городского контекста), без интерфейса. Для каждой камеры считает полигоны квартир:
   проекция хитбокса окна, обрезка кадром, проверка перекрытия лучами. Экспортирует `scene.glb` (имена материалов —
   ключи замены в Blender), `cameras.json`, сырой манифест. Это делает `export_scene.py` (Playwright + Chrome).
2. `blender_render.py` (bpy) импортирует GLB, заменяет материалы по именам (`blender_materials.py`: клинкер, кирпич,
   камень, бетон, стекло, асфальт, плитка, газон; контекст — светлый матовый «макет»), ставит небо Nishita и камеры
   1-в-1 с three.js (Y вверх → Z вверх, вертикальный FOV 45°, тот же аспект), рендерит Cycles CPU + OIDN, AgX, JPEG 88.
3. `pipeline.py` связывает шаги и пишет `manifest.json`; Blender идёт подпроцессом (`nice -n 10`), прогресс — строки `PROGRESS`.
4. `service.py` — HTTP API: FIFO, один воркер, состояние в `RENDER_WORK_DIR/<id>/job.json`; после перезапуска прерванные
   задачи возвращаются в очередь.

Корпуса с шаблоном (`building.layout`, контракт 1.2) строит `frontend-proto/js/buildings/sectional.js`: секции своей высоты,
стены с настоящими проёмами, окна по фасадным участкам квартир, лоджии и балконы, витрины, входы со двора с козырьками,
парапеты и машинные помещения. Полигон квартиры считается по её фасадным участкам (хитбоксы по участкам): у угловой —
один общий контур видимых участков. Перекрытия проверяются лучами только по крупным объёмам (мелкая фасадная деталь
помечена `userData.detail`). Новые имена материалов для Blender: `shopglass`, `frame`, `roof`, `interior`.

Фото-текстуры CC0 (этап 6б): если есть `assets/textures/<id>/2k/{color,normal,rough}.jpg` (`RENDER_TEXTURES` — другая папка,
`RENDER_TEX_RES=1k` — брать 1k), `blender_materials.photo()` строит Image Texture (color × оттенок `lerp(белый, цвет, tint)`) + Roughness + Normal Map,
проекция BOX по координатам объекта, тайл `sizeM` из `catalog.json`. Фасады brick/clinker/stone/concrete, столбы ограждения (`wall-stone`),
КПП и тех. объёмы (`wall-cladding`), кровли малых объектов (`roof-tile`), створки ворот (`metal-sheet`), плитка, газон, резина. Нет набора — прежние процедурные материалы.

Контракт 1.6 (Arena City): высоты этажей и объекты двора (`ev_charger`, `amphitheater`, `bbq`, `lounge`) приходят из той же сцены прототипа (`sectional.js` по `floorY`, `env3d.js`),
поэтому в GLB попадают сами. Новые имена материалов для Blender: `wall_acp` (кассеты 1,2 × 3 м, швы 15 мм, Metallic 0,55), `wall_granite` (плиты 0,6 × 1,2 м, полировка),
`wall_plaster` («короед»: bump с вертикальными бороздами) — процедурные тайлы `textures.acp/granite/plaster` (непрямоугольные: масштаб по осям Blender x, y — горизонталь, z — вертикаль);
облицовка первого этажа (`groundMaterial`) — тот же ключ `wall_<материал>` (клинкер — фото `brick-dark`, камень — `stone-masonry`); `wall-ev` (стойка зарядки) и `wall-brick` (мангалы) — свои материалы.

Пресеты (`presets.py`): `preview` — 12 кадров 640×360, 16 сэмплов, панорамы 2048×1024 (до 5 точек);
`final` — 2 кольца (28° и 12°) × 36 кадров 1600×900, 24 сэмпла, панорамы 4096×2048 (до 9 точек).

## Запуск

```bash
pip install -r requirements-dev.txt          # bpy 5.3.1, Playwright, FastAPI …
playwright install chromium                  # либо системный /usr/bin/google-chrome (CHROME_BIN)
python service.py                            # $PORT (8490), $RENDER_WORK_DIR (./work)
```

Docker (контекст — корень репозитория, нужны `frontend-proto/` и `assets/models/`):

```bash
docker build -f services/renderer/Dockerfile -t zhk-renderer .
docker run -p 8490:8490 -v render:/data/render zhk-renderer     # GET /health
```

Переменные: `PORT`, `RENDER_WORK_DIR`, `REPO_ROOT` (корень с `frontend-proto/` и `assets/`), `CHROME_BIN`,
`RENDER_SAMPLES` (переопределить число сэмплов — отладка и CI), `RENDER_STATIC_PORT` (порт статики экспорта, по умолчанию свободный).

## Отладка

```bash
python cli.py ../../contract/seed/demo-project.json out/ --kind frames --quality preview [--samples 8]
python tools/overlay.py out/ --frames e0_az_000,e0_az_030 --sheet     # полигоны квартир поверх кадров
python tools/overlay.py out/                                          # для panos — маркеры квартир на панорамах
```

## Тесты

```bash
python -m pytest tests -q -s      # ~8 мин на 2 ядрах; RENDER_PREVIEW_LIMIT=180 — лимит времени preview (с)
```

## Модели Kenney и кольцо контекста в движке прототипа

- `js/scene/models.js` — `APP.Models` (загрузка GLB по ключу `набор/модель`, масштаб из `catalog.json`, кэш),
  `APP.MODELS_BASE` (по умолчанию `/static/models/` на странице `/proto/…`, иначе путь к `assets/models/` от скрипта;
  можно задать до подключения скриптов). Нужен `vendor/three/GLTFLoader.js`.
- Объект района с `model` загружается в `Scene._env`; пока GLB грузится или при ошибке виден процедурный объект.
- `Scene.opts.envDefaultModels` (по умолчанию `false`) — модели из `envDefaults` каталога для зданий без `model`.
- `Scene.opts.context` (по умолчанию `false`) — кольцо городского контекста (`js/scene/context.js`), детерминированно от id ЖК.
  Включать до `Scene.rebuild(active)`; `await Scene.ready()` — дождаться загрузки моделей.
- Имена материалов (`wall_<материал>`, `trim`, `window`, `glass`, `ground`, `lawn`, `path`, `road` …) — контракт между
  движком и `blender_materials.py`.

## Район (этап 8б)

`complex.neighbors` (необязательно) — список соседних ЖК района `{id, name, district, buildings, env}`; в Blender они уходят упрощёнными объёмами
(`wall-massing` / `roof-massing`), улицы `lane` и аллеи `promenade` строит общий модуль `js/shared/env3d.js`, рампы паркингов — в проёмах земли во дворах.
Бэкенд (`app/render.py`) соседей пока не передаёт — снимок без `neighbors` рендерит только свой ЖК. Полный набор Park (12 кадров) с соседями: ~6 мин при 8 сэмплах на 2 ядрах.
