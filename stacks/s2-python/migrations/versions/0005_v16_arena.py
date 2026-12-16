"""v1.6: Arena City — материал первого этажа и доля чистовых квартир"""
revision = "0005"
down_revision = "0004"
from alembic import op
import sqlalchemy as sa


def upgrade():
    op.add_column("buildings", sa.Column("ground_material", sa.String(16), nullable=True))
    op.add_column("buildings", sa.Column("finish_mix", sa.Float, nullable=True))


def downgrade():
    op.drop_column("buildings", "finish_mix")
    op.drop_column("buildings", "ground_material")
