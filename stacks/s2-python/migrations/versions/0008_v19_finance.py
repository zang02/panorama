"""v1.9: каталог финансов, стадия продаж и срок сдачи корпуса, Complex.finance, Unit.quotas, Lead.finance"""
revision = "0008"
down_revision = "0007"
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB


def upgrade():
    op.create_table("finance_catalog", sa.Column("id", sa.Integer, primary_key=True), sa.Column("data", JSONB, nullable=False))
    op.add_column("complexes", sa.Column("finance", JSONB(none_as_null=True), nullable=True))
    op.add_column("buildings", sa.Column("sales_stage", sa.String(8), nullable=False, server_default="ddu"))
    op.add_column("buildings", sa.Column("handover", sa.String(8), nullable=True))
    op.add_column("units", sa.Column("quotas", JSONB, nullable=False, server_default="[]"))
    op.add_column("leads", sa.Column("finance", JSONB(none_as_null=True), nullable=True))


def downgrade():
    op.drop_column("leads", "finance")
    op.drop_column("units", "quotas")
    op.drop_column("buildings", "handover")
    op.drop_column("buildings", "sales_stage")
    op.drop_column("complexes", "finance")
    op.drop_table("finance_catalog")
