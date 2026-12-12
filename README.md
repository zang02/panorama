# ЖК-платформа: панорамный просмотр свободных квартир

Прототип, переходящий в проект. Контракт API общий, бэкенды взаимозаменяемы.

- `contract/` — OpenAPI 3.1, ипотечные правила, демо-данные, 34 контрактных теста
- `stacks/s2-python`, `stacks/s3-typescript` — реализации (ветки `stage1-s2-python`, `stage1-s3-typescript`)
- `frontend-proto/` — рабочий прототип фронта (Three.js, варианты B и D)
- `assets/models/kenney-city-commercial/` — модели Kenney City Kit Commercial, CC0
- `docs/` — разведка и брифы

Постгрес для проверки: Postgres 16. `docker-compose.yml` в стеках в песочнице не запускался.
