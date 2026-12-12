# S3: TypeScript (Fastify 5 + Drizzle + postgres.js)

Бэкенд ЖК-платформы по `contract/openapi.yaml`. Порт 8003, база `zhk_s3`.

## Запуск (3 команды)
```
npm install
export DATABASE_URL=postgres://zhk@127.0.0.1:5432/zhk_s3   # база должна существовать
npm start      # применяет миграции drizzle, сидит пользователей и демо-ЖК, слушает :8003
```
Тесты: `cd ../../contract && ZHK_BASE_URL=http://127.0.0.1:8003/api/v1 python3 -m pytest -q`

## Заметки
- Миграции: `npm run db:generate` (drizzle-kit) -> `drizzle/`, применяются при старте.
- Типы из openapi: `npm run types` -> `src/types/api.d.ts`.
- Правила ипотеки читаются из `contract/mortgage-rules.json` (`MORTGAGE_RULES_PATH`).
- Файлы: `./data/assets`, отдаются на `/api/v1/files/...`; `url` ассета абсолютный.
- Серверный рендер не реализован (501). Docker: `docker compose up --build` (не запускался в песочнице).
