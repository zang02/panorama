"""v1.3: подземный паркинг, отделки, габариты объектов района, отделка заявки"""
revision = "0004"
down_revision = "0003"
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

COLS = {
    "buildings": [("w", sa.Float), ("d", sa.Float), ("ramp_side", sa.String(8)), ("ramp_at", sa.Float),
                  ("finishes", JSONB), ("geometry", JSONB)],
    "units": [("spot_type", sa.String(16)), ("near_lift", JSONB)],
    "env_objects": [("w", sa.Float), ("d", sa.Float), ("floors", sa.Integer)],
    "leads": [("finish", sa.String(16))],
}


def upgrade():
    for t, cols in COLS.items():
        for n, ty in cols:
            op.add_column(t, sa.Column(n, ty))


def downgrade():
    for t, cols in COLS.items():
        for n, _ in reversed(cols):
            op.drop_column(t, n)
