# Общий бриф (читать целиком, затем свой стек)
Репо: /home/claude/panorama. Контракт: contract/openapi.yaml, contract/mortgage-rules.json,
contract/seed/demo-project.json (3 корпуса, 91 объект, 8 env). Тесты: contract/tests/test_contract.py (34 шт).
ТЕСТЫ И КОНТРАКТ НЕ ПРАВИТЬ. Если тест явно ошибочен/противоречит openapi — не менять, записать в
stacks/<стек>/TEST_ISSUES.md (тест, почему, что ожидалось) и пройти дальше.
БД: Postgres 16 уже запущен: 127.0.0.1:5432, пользователь zhk, без пароля. База вашего стека указана в брифе.
Запускать свой сервер на порту из брифа. Тесты: cd contract && ZHK_BASE_URL=http://127.0.0.1:<порт>/api/v1 python3 -m pytest -q
(pip install --break-system-packages -r requirements.txt при необходимости). Админ/редактор: admin@example.com/admin12345, editor@example.com/editor12345 — сидятся при старте.
Что обязательно: JWT + роли admin/editor, пароли argon2/bcrypt, rate-limit /leads, audit log, geometryHash,
ипотека вычисляется из mortgage-rules.json (+mortgageOverride), фильтры units, import/export v=3, assets (загрузка в ./data/assets),
render-jobs: допустим 501 если не реализовано (тест позволяет, ZHK_SKIP_RENDER=1 пропускает). Сид демо-данных при пустой БД.
Миграции — настоящие (Alembic / Drizzle), не create_all.
Добавить: Dockerfile стека, docker-compose.yml в корне стека (postgres:16 + app; помечено «не запускался в песочнице»), README.md стека (запуск за 3 команды), .env.example.
Правила экономии: не читать лишнее (frontend-proto и assets не нужны для бэкенда), не гонять скриншоты, максимум ~60 вызовов инструментов,
не делать git commit/push — этим занимаюсь я. Финальный отчёт ≤200 слов: сколько тестов passed/failed/skipped, строк кода (cloc-подобно),
время ответа GET /complexes/{id}/units (медиана из 50 запросов), RSS памяти процесса, TEST_ISSUES, что не сделано.
