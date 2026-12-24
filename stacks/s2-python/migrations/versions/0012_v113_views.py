"""v1.13: виды из окон корпуса (Building.views); Unit.views и liquid вычисляются"""
revision = "0012"
down_revision = "0011"
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB


def upgrade():
    op.add_column("buildings", sa.Column("views", JSONB(), nullable=False, server_default="[]"))


def downgrade():
    op.drop_column("buildings", "views")
