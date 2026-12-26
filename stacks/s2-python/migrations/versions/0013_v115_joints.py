"""v1.15: примыкания корпусов (Building.joints)"""
revision = "0013"
down_revision = "0012"
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB


def upgrade():
    op.add_column("buildings", sa.Column("joints", JSONB(), nullable=True))


def downgrade():
    op.drop_column("buildings", "joints")
