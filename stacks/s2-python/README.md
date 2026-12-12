# S2: FastAPI + SQLAlchemy 2 + Alembic

Запуск (Postgres 16 на 127.0.0.1:5432, пользователь zhk, база zhk_s2):

    pip install -r requirements.txt
    uvicorn app.main:app --port 8002        # миграции Alembic и сид демо-данных выполняются при старте
    cd ../../contract && ZHK_BASE_URL=http://127.0.0.1:8002/api/v1 python3 -m pytest -q

Конфигурация — переменные окружения, см. .env.example. Документация API: /api/v1/docs.
Серверный рендер (render-jobs) не реализован: 501.
Docker: `docker compose up --build` (не запускался в песочнице).
