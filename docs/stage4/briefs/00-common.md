# Этап 4 — подземный паркинг, инфраструктура, отделки, тенге (общий бриф)

Репозиторий `/home/claude/panorama`, ветка `stage2`. Заказчик (Казахстан) просит:
1. **Паркинг** почти всегда подземный, под самим ЖК. Его надо смотреть «без помех»: прозрачный режим 3D
   и отдельное окно с планом уровня (паркинговый лист).
2. **Объекты рядом** (аллея, поликлиника, больница, остановка, школа, детсад, магазин) — в реальных габаритах
   и реалистичного вида. Плюс машины (набор Kenney Car Kit, CC0) на местах паркинга и улицах.
3. **Цены в тенге** по открытым данным (BI Group, krisha.kz) и **ипотека Казахстана**.
4. **Отделки:** черновая, предчистовая (White Box), чистовая — с ценами.

## Сделано координатором (контракт 1.3 — читать первым, это спецификация)

- `contract/openapi.yaml` 1.3.0: у корпуса `w`, `d`, `rampSide`, `rampAt`, `finishes`; `Building.geometry` —
  `BuildingGeometry` или `ParkingGeometry`; у Unit read-only `spotType`, `nearLift`, `finishPrices`,
  `mortgageByFinish`; у объекта района `w`, `d`, `floors`, новые типы `clinic`, `kindergarten`, `alley`, `sports`;
  `LeadInput.finish`; `GET /finishes`, `GET /env-catalog`; `MortgageProgram.note`. price — млн ₸.
- `contract/tools/parking.py` — **эталон** подземного паркинга: `parking_geometry`, `generate_parking_units`,
  `per_floor`. В docstring — нормы, система координат, правила раскладки и нумерации (P1-001).
- `contract/tools/finishes.py` + `contract/finishes.json` — отделки, `first_price`, `finish_prices`, `annotate`.
- `contract/env-catalog.json` — габариты объектов района по умолчанию (с источниками), скорость пешехода.
- `contract/mortgage-rules.json` v2 — «Ипотека банков», «Рассрочка от застройщика», «Наурыз» (≤ 36 млн ₸),
  «7-20-25» (≤ 37,5 млн ₸), у каждой `note`.
- `contract/layouts.json` — цены м² в млн ₸; цена квартиры — в первой отделке корпуса.
- `contract/seed/demo-project.json` — «Аврора» 1.3: 4 корпуса (D — только чистовая, B — White Box и чистовая),
  **2-уровневый паркинг под двором и корпусами A и C** (552 места, лифты A·1…C·3, рампа наружу к восточной
  улице), 12 объектов района. В файле у корпусов есть `geometry` (у паркинга — полная), у объектов —
  `spotType`, `nearLift`, `finishPrices`, `mortgageByFinish`. Копии: `frontend-proto/data/demo-project.json`,
  `frontend-proto/js/core/demo-data.js`.
- `contract/tests/test_v13.py` — новые тесты (плюс правки `test_contract.py` под ипотеку Казахстана).
- `assets/models/kenney-car-kit/` — 13 моделей машин и `catalog.json`: у каждой `scale` [x, y, z] —
  неравномерный масштаб до реальных габаритов `real` (модели Kenney шире реальных пропорций), `use` — какие
  модели где ставить. Ориентацию «передом в +Z» проверь глазами.
- План уровня −1 демо для понимания: `/home/claude/shots/s4/parking-l1.png`.

## Правила

1. Меняй только свою зону. `contract/**` не правь — ошибку опиши в отчёте и напиши координатору.
2. Git не трогай (коммитит координатор). Чужие процессы не останавливай.
3. Postgres: `127.0.0.1:5432`, пользователь `zhk`. Если не отвечает: `su postgres -c "/usr/lib/postgresql/16/bin/pg_ctl
   -D /home/claude/pgdata -o '-p 5432 -k /tmp' -l /tmp/pg.log start"`. Базы — свои (`createdb -h 127.0.0.1 -U zhk <имя>`).
4. Браузер: `/usr/bin/google-chrome` через Playwright (Python), SwiftShader; фикстуры `e2e/conftest.py`. CPU 2 ядра —
   не держи больше одного браузера и одного сборщика одновременно.
5. Сеть: npm и pip работают, CDN и прочие сайты закрыты.
6. Лимит использования общий и жёсткий: читай фрагменты, а не файлы целиком; скриншоты — по делу; полный прогон
   тестов — в конце.
7. Визуал проверяй скриншотами и смотри сам. Цель — то, что не стыдно показать застройщику: реальные пропорции,
   читаемые подписи, ничего не висит в воздухе и не проваливается в землю.
8. Деньги — «млн ₸» (например «18,4 млн ₸»), цена м² — «520 тыс. ₸/м²». Тексты интерфейса — по-русски.
9. Финал — отчёт `docs/stage4/reports/<зона>.md` (до 300 слов), последним шагом.

## Агенты и порты

| Агент | Зона | Порты | База |
| --- | --- | --- | --- |
| BE2 | stacks/s2-python | 8402 | zhk4_be2 |
| BE3 | stacks/s3-typescript | 8403 | zhk4_be3 |
| ENG | прототип: frontend-proto/js (кроме admin), index.html, render, services/renderer, общий модуль `frontend-proto/js/shared/` | 8102, 8490, 8495 | zhk4_eng |
| B1 | web/src/showcase, web/src/lib, web/src/api, web/public, web/vite.config.ts, deploy/web.Dockerfile, e2e/web/test_web_showcase.py | 8203, vite 5201 | zhk4_b1 |
| ADMIN | web/src/admin, frontend-proto/admin.html (+ его js в frontend-proto/js/admin*, если нужно), e2e/web/test_web_admin.py, e2e/proto/test_admin*.py | 8204, vite 5202 | zhk4_adm |

**Бэкенд для фронтенд-агентов.** Снимок `/home/claude/snap` (стеки + контракт). Сейчас там 1.2 — новое демо
он не примет. Координатор обновит снимок, как только S2 пройдёт контракт 1.3: в `/home/claude/snap/VERSION`
появится `1.3`, и придёт сообщение. До этого пиши код по контракту и данным `contract/seed/demo-project.json`
(в нём уже всё есть), проверяй чистую логику без сервера.
