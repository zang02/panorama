"""v1.7: район ЖК (complexes.district) и число кладовых паркинга (buildings.storage_bays)"""
revision = "0006"
down_revision = "0005"
from alembic import op
import sqlalchemy as sa


def upgrade():
    op.add_column("complexes", sa.Column("district", sa.String(40), nullable=True))
    op.add_column("buildings", sa.Column("storage_bays", sa.Integer, nullable=True))
    op.add_column("buildings", sa.Column("phase", sa.String(8), nullable=True))


def downgrade():
    op.drop_column("buildings", "phase")
    op.drop_column("buildings", "storage_bays")
    op.drop_column("complexes", "district")
