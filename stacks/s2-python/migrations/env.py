import os
from alembic import context
from sqlalchemy import create_engine
from app.models import Base

url = os.environ.get("DATABASE_URL", "postgresql+psycopg://zhk@127.0.0.1:5432/zhk_s2")


def run():
    eng = create_engine(url)
    with eng.connect() as conn:
        context.configure(connection=conn, target_metadata=Base.metadata)
        with context.begin_transaction():
            context.run_migrations()


run()
