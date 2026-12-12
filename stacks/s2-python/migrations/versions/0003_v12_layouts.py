"""v1.2: секционные шаблоны корпусов, геометрия квартир"""
revision = "0003"
down_revision = "0002"
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB


def upgrade():
    op.add_column("buildings", sa.Column("layout", sa.String(40)))
    op.add_column("buildings", sa.Column("sections", sa.Integer, nullable=False, server_default="1"))
    op.add_column("buildings", sa.Column("section_floors", JSONB))
    op.add_column("units", sa.Column("section", sa.Integer))
    op.add_column("units", sa.Column("side", sa.String(16)))
    op.add_column("units", sa.Column("corner", sa.Boolean, nullable=False, server_default="false"))
    op.add_column("units", sa.Column("facade", JSONB))
    op.add_column("units", sa.Column("plan", JSONB))
    op.add_column("units", sa.Column("depth", sa.Float))


def downgrade():
    for c in ("depth", "plan", "facade", "corner", "side", "section"):
        op.drop_column("units", c)
    for c in ("section_floors", "sections", "layout"):
        op.drop_column("buildings", c)
