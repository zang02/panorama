# Бриф BE2 (S2) и BE3 (S3) — контракт 1.9

Только свой стек, по `contract/openapi.yaml` v1.9 и эталону `contract/tools/finance.py` (общий бриф — `docs/stage10/briefs/00-common.md`):
1. **Каталог**: таблица (одна запись JSON) — на пустой базе заполняется из `contract/finance-programs.json` (путь — относительно корня контракта, как `mortgage-rules.json`); `GET /finance` — как есть; `PUT /finance` — только admin (editor 403, без токена 401): JSON-схема `FinanceCatalog` + `validate_catalog` (422 с причиной), аудит.
2. **Расчёт** `POST /finance/quote` — порт `quote()` и `installment()` один к одному (виды grid, cascade, deposit, savings, otbasy, nauryz; округление денег — половина вверх, `rnd`). Цена — из объекта (млн ₸ × 10⁶) или `price`; `object` по умолчанию — `ready`, если корпус объекта сдан, иначе `ddu`. Нет программы (или выключена) / объекта — 404, неверное тело — 422.
3. **Данные**:
   - `Building.salesStage` (нет — ddu) и `handover` (шаблон `20YY-Qn`), `Complex.finance` (неизвестный id программы — 422), `Unit.quotas` (неизвестная квота — 422; сохраняются при перегенерации по номеру, как status и price);
   - миграции (S2 — alembic, S3 — как принято);
   - всё это проходит через экспорт, импорт и сид; при импорте без `salesStage`, `quotas` — значения по умолчанию.
4. **`Unit.financing`** — вычисляется при каждом чтении (список, один объект, после PUT) по `financing()`/`eligible()` из текущего каталога, стадии корпуса, `Complex.finance` и квот; фильтры `program` и `method` в `GET /complexes/{id}/units` (по вычисленному полю, `total` честный). Следи за скоростью: список 2 500 объектов не медленнее, чем до этапа (каталог и корпуса — один раз на запрос).
5. `LeadInput.finance` — хранить и отдавать (`method` из перечня, иначе 422).
6. **Тесты**: всё в `contract/tests` (включая `test_v19.py`) зелёное на пустой базе с обоими сидами; свой тест стека на расчёт (все фикстуры) и на 422 каталога.
7. Только BE2, после зелёных тестов — `/home/claude/sandbox/update-snap.sh 1.9`.

Отчёт `docs/stage10/reports/BE2.md` / `BE3.md`: что сделано, время списка объектов Arena Park до и после, найденные расхождения с эталоном.
