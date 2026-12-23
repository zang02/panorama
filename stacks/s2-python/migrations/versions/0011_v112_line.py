"""v1.12: линия уличного фасада корпуса (Building.line); Unit.line, kitchen, liquid вычисляются"""
revision = "0011"
down_revision = "0010"
from alembic import op
import sqlalchemy as sa


def upgrade():
    op.add_column("buildings", sa.Column("line", sa.String(8), nullable=True))


def downgrade():
    op.drop_column("buildings", "line")
