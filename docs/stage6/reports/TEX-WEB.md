# Отчёт TEX-WEB (фото-текстуры CC0, React-витрина)

**Сделано.** `web/src/lib/textures.ts`: ленивый загрузчик набора color+normal+rough по id (кэш, `RepeatWrapping`, анизотропия 8, sRGB только у color), `applyPhoto(материал, id, опции)` подменяет процедурные карты после загрузки. `sizeM` взят из каталога. Фолбэк: при сбое загрузки или `?tex=0` остаются прежние процедурные материалы. Оттенок `lerp(белый, цвет, 0.4)`.
- Фасады (`materials.ts`): brick→brick-red, clinker→brick-dark, stone→stone-masonry, concrete→concrete-smooth (стекло/навесной без фото). Цоколь секционных корпусов — stone-masonry, карнизы — concrete-smooth.
- Двор (`Courtyard.tsx`): дорожки — paving-grey, тротуары — concrete-rough, площадка в центре — tiles-sand.
- Земля (`Ground.tsx`): газон — grass, улицы — asphalt-road с разметкой (процедурный пунктир скрыт, когда фото загружено), тротуары — concrete-rough.
- Паркинг (`ParkingXray.tsx`): плита и проезды — concrete-rough, колонны, стены, стенки кладовых — concrete-smooth, техзоны — cladding-grey, стенки рампы и наружной рампы — stone-blocks, полотно рампы — concrete-rough. Нормали в паркинге выключены, кроме stone-blocks.

**Тесты.** `e2e/web` против S2 :8203 (прод-сборка, база zhk6_web пересоздана): 50 из 50 зелёных, включая 2 новых: `test_photo_textures_on_by_default` и `test_light_graphics_tex0_skips_photos`.

**Не сделано.** Ворота, КПП, ограждение, площадки (rubber-play), кровли малых объектов, steel-corrugated рисует общий `@shared/env3d` (зона ENG): отчёта TEX-ENG.md на момент работы не было, в `env3d.js` текстур нет. Когда ENG закончит, перепроверить: ворота и КПП на скриншоте `tex-web-gate.png` пока процедурные. Старый `Building`/`Courtyard` в `Env.tsx` (кровли) не трогал.

**Скриншоты** `/home/claude/shots/s6/`: `tex-web-{top,facade,court,gate,street,lowcourt,park1,park2}.png`, для `?tex=0` — `tex0-web-*.png`.

Заметка: бэкенд S2 запущен с `ZHK_REPO_ROOT=/home/claude/panorama`, иначе он отдаёт `web/dist` и текстуры из /home/claude/snap.
