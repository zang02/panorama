# ЖК-витрина: структура проекта

Без сборки: открывается как статический сайт (любой http-сервер или публикация артефактом).

```
index.html            витрина продаж (читает данные из localStorage)
admin.html            админка (пишет в тот же localStorage → витрина обновляется по событию storage)
js/core/              constants, css, mortgage, units, store
js/scene/engine.js    ядро 3D: камера, свет, hover/click, перелёты, реестры
js/buildings/         residential.js (tower/slab/terraced/lshape)
js/parking/           core.js + above / underground / guest
js/env/               stop, park, courtyard, playground, guard, building, installation
js/ui/plans.js        SVG-планировка, локатор квартиры в корпусе
css/objects/          загружаемый CSS для доп. объектов (+ manifest.json с пресетами)
variants/b-flyby/     вариант B: облёт из кадров + SVG-полигоны
variants/d-hybrid/    вариант D: 3D + GLB-корпуса + 360°-точки
```

## Как добавить свой тип объекта района
Создайте `js/env/<имя>.js`, зарегистрируйте `APP.envBuilders.<тип>=function(e,cfg,grp){...}` (внутри `this` — сцена),
добавьте тип в `ENV_TYPES` (`js/core/constants.js`) и подключите скрипт в `index.html` и `admin.html`.

## Инсталляции и свой CSS
Тип «Инсталляция»: форма, цвет, размер и подпись задаются CSS-переменными
(`--obj-color`, `--obj-shape: box|cylinder|sphere|cone|torus`, `--obj-w/h/d`, `--obj-glow`, `--obj-label`).
Три уровня: пресет-файл `css/objects/*.css` (список в `manifest.json`) → поле CSS в админке, действующее
только на этот объект (хранится в данных ЖК) → значения по умолчанию.

## Тесты
`node run2.js index.html` (Node + настоящий Three.js) и проверка в браузере со swiftshader — см. RESULTS.md.
