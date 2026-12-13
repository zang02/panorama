# Бриф TEX-ENG — прототип + рендер Blender

Зона: `frontend-proto/**` (в т.ч. `js/shared/env3d.js`, `js/scene/engine.js`, `js/buildings/*`, `js/parking/*`, admin.html), `services/renderer/**`, `e2e/proto`.
1. Модуль загрузки `frontend-proto/js/shared/textures.js` (`ZHK3D.photoTex(id, {sizeM, srgb})`, каталог из `/static/textures/catalog.json` с относительным путём-запасным, фолбэк процедурный) и подключение по таблице из TEX-common.md ко всем поверхностям: фасады (brick/clinker/stone/concrete), цоколь и карнизы, стенки и пол паркинга, проезды, площадки, газоны, ворота и КПП, улицы, кровли малых объектов.
2. Админка (admin.html): выбор материала фасада остаётся; в превью цвета видно фото.
3. Blender (`services/renderer/textures.py`, `blender_materials.py`): если есть `assets/textures/<id>/2k`, использовать их вместо процедурных (Image Texture color + Normal Map + Roughness; TILE по `sizeM`), иначе процедурные. Тест `services/renderer/tests` остаётся зелёным; превью-рендер демо — замер времени (лимит теста 240 с, при превышении снизь размер текстур в рендере до 1k и сообщи).
4. `e2e/proto` зелёные против S2 из `/home/claude/snap` (порт 8102, база zhk6_eng), плюс 2–3 теста на фото-режим: текстуры подгружены (`window.__zhk` или DOM-счётчик загруженных id) и `?tex=0` работает.
Отчёт `docs/stage6/reports/TEX-ENG.md` (до 200 слов).
