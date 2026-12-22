"""v1.10: реальная нумерация помещений (Unit.no, np_no, label); заполняется при старте для существующих ЖК"""
revision = "0009"
down_revision = "0008"
from alembic import op
import sqlalchemy as sa


def upgrade():
    op.add_column("units", sa.Column("no", sa.Integer, nullable=True))
    op.add_column("units", sa.Column("np_no", sa.Integer, nullable=True))
    op.add_column("units", sa.Column("label", sa.String(80), nullable=True))
    op.create_index("ix_units_complex_no", "units", ["complex_id", "category", "no"])


def downgrade():
    op.drop_index("ix_units_complex_no", "units")
    op.drop_column("units", "label")
    op.drop_column("units", "np_no")
    op.drop_column("units", "no")
