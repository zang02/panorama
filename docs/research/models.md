# 3D-модели зданий для витрины ЖК (CC0, glTF/GLB)

## Кандидаты

| Источник | Лицензия | Как получить из среды | Размер |
|---|---|---|---|
| @anabis/kenney-space-kit-mirror (npm, неофициальное зеркало Kenney Space Kit) | CC0-1.0 | `npm pack` работает, 153 GLB внутри | ~19 МБ распаковано |
| 3dassets-mcp (npm, метаданные CC0-1.0) | CC0-1.0 | пакет содержит только MCP-код; модели тянутся с 3dassets.dev, вероятно закрыто | 7 КБ |
| Kenney City Kit, Quaternius (kenney.nl, quaternius.com) | CC0 | прямые сайты недоступны из среды | - |
| GitHub (KhronosGroup glTF-Sample-Assets, three.js) | - | gh возвращает 403: GitHub-аккаунт не подключен | - |

## Скачано
- /home/claude/scout/models/desk_chairArms.glb (10 КБ, 1 меш, ~128 треуг.)
- /home/claude/scout/models/rock.glb (13 КБ, 1 меш, ~172 треуг.)
Оба валидны: glTF, версия 2. Это не здания, а проверка пайплайна.

## Вывод
Жилых домов и городских блоков среди скачанного нет. Space Kit - sci-fi, в нём есть corridor_wall.glb и подобные, но не жилые здания.

## Пользователю вручную
Скачать Kenney City Kit (Commercial/Suburban) с kenney.nl или Quaternius City pack с quaternius.com (CC0), положить GLB в public/models/. Лицензия CC0, атрибуция не обязательна.
