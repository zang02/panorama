"""v1.8: Complex.geo (JSONB: lat, lon, northDeg, utcOffset) для солнца"""
revision = "0007"
down_revision = "0006"
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB


def upgrade():
    op.add_column("complexes", sa.Column("geo", JSONB(none_as_null=True), nullable=True))


def downgrade():
    op.drop_column("complexes", "geo")
