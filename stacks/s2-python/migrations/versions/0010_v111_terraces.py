"""v1.11: террасы квартир (Building.terraces); Unit.terrace вычисляется"""
revision = "0010"
down_revision = "0009"
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB


def upgrade():
    op.add_column("buildings", sa.Column("terraces", JSONB, nullable=False, server_default="[]"))


def downgrade():
    op.drop_column("buildings", "terraces")
