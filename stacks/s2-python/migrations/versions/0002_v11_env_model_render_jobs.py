"""v1.1: модель объекта района, поля задачи рендера, привязка ассетов к задаче"""
revision = "0002"
down_revision = "0001"
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

TS = sa.DateTime(timezone=True)


def upgrade():
    op.add_column("env_objects", sa.Column("model", sa.String(120)))
    # Задача рендера переживает удаление ЖК (становится failed с понятной ошибкой), поэтому без внешнего ключа.
    op.drop_constraint("render_jobs_complex_id_fkey", "render_jobs", type_="foreignkey")
    op.add_column("render_jobs", sa.Column("quality", sa.String(16), nullable=False, server_default="preview"))
    op.add_column("render_jobs", sa.Column("progress", sa.Float, nullable=False, server_default="0"))
    op.add_column("render_jobs", sa.Column("created_at", TS, nullable=False, server_default=sa.func.now()))
    op.add_column("render_jobs", sa.Column("finished_at", TS))
    op.add_column("render_jobs", sa.Column("manifest_url", sa.Text))
    op.add_column("render_jobs", sa.Column("remote_id", sa.String(64)))  # id задачи в сервисе рендера
    op.add_column("render_jobs", sa.Column("base_url", sa.Text))  # публичный адрес сайта для абсолютных URL
    op.add_column("render_jobs", sa.Column("snapshot", JSONB))  # снимок экспорта ЖК на момент запуска
    op.create_index("ix_render_jobs_state", "render_jobs", ["state"])
    op.add_column("assets", sa.Column("job_id", sa.String(32)))  # ассет создан задачей рендера
    op.create_index("ix_assets_job_id", "assets", ["job_id"])


def downgrade():
    op.drop_index("ix_assets_job_id", "assets")
    op.drop_column("assets", "job_id")
    op.drop_index("ix_render_jobs_state", "render_jobs")
    for col in ("snapshot", "base_url", "remote_id", "manifest_url", "finished_at", "created_at", "progress", "quality"):
        op.drop_column("render_jobs", col)
    op.execute("DELETE FROM render_jobs WHERE complex_id NOT IN (SELECT id FROM complexes)")
    op.create_foreign_key("render_jobs_complex_id_fkey", "render_jobs", "complexes", ["complex_id"], ["id"], ondelete="CASCADE")
    op.drop_column("env_objects", "model")
