"""initial schema"""
revision = "0001"
down_revision = None
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

S = sa.String
TS = sa.DateTime(timezone=True)


def cx_fk():
    return sa.ForeignKey("complexes.id", ondelete="CASCADE")


def upgrade():
    op.create_table("users", sa.Column("id", S(32), primary_key=True), sa.Column("email", S(200), nullable=False, unique=True),
                    sa.Column("password_hash", S(300), nullable=False), sa.Column("role", S(16), nullable=False))
    op.create_table("complexes", sa.Column("id", S(32), primary_key=True), sa.Column("name", S(120), nullable=False),
                    sa.Column("updated_at", TS, nullable=False))
    op.create_table("buildings", sa.Column("id", S(32), primary_key=True),
                    sa.Column("seq", sa.BigInteger, sa.Identity(), nullable=False, unique=True),
                    sa.Column("complex_id", S(32), cx_fk(), nullable=False), sa.Column("name", S(200), nullable=False),
                    sa.Column("code", S(3), nullable=False), sa.Column("kind", S(16), nullable=False),
                    sa.Column("frame", S(16), nullable=False), sa.Column("material", S(16), nullable=False),
                    sa.Column("color", sa.Integer), sa.Column("floors", sa.Integer, nullable=False),
                    sa.Column("per_floor", sa.Integer, nullable=False), sa.Column("x", sa.Float, nullable=False),
                    sa.Column("z", sa.Float, nullable=False), sa.Column("rot", sa.Float, nullable=False),
                    sa.Column("ptype", S(16)), sa.Column("model", S(64)))
    op.create_index("ix_buildings_complex_id", "buildings", ["complex_id"])
    op.create_table("units", sa.Column("id", S(32), primary_key=True), sa.Column("complex_id", S(32), cx_fk(), nullable=False),
                    sa.Column("building_id", S(32), sa.ForeignKey("buildings.id", ondelete="CASCADE"), nullable=False),
                    sa.Column("category", S(16), nullable=False), sa.Column("number", S(40), nullable=False),
                    sa.Column("floor", sa.Integer, nullable=False), sa.Column("idx", sa.Integer, nullable=False),
                    sa.Column("rooms", sa.Integer, nullable=False), sa.Column("area", sa.Float, nullable=False),
                    sa.Column("price", sa.Float, nullable=False), sa.Column("status", S(16), nullable=False),
                    sa.Column("view", sa.Text), sa.Column("purpose", sa.Text), sa.Column("mortgage_override", JSONB))
    op.create_index("ix_units_complex_id", "units", ["complex_id"])
    op.create_index("ix_units_building_id", "units", ["building_id"])
    op.create_index("ix_units_filter", "units", ["complex_id", "category", "status"])
    op.create_table("env_objects", sa.Column("id", S(32), primary_key=True),
                    sa.Column("seq", sa.BigInteger, sa.Identity(), nullable=False, unique=True),
                    sa.Column("complex_id", S(32), cx_fk(), nullable=False), sa.Column("type", S(16), nullable=False),
                    sa.Column("name", S(200), nullable=False), sa.Column("x", sa.Float, nullable=False),
                    sa.Column("z", sa.Float, nullable=False), sa.Column("rot", sa.Float, nullable=False),
                    sa.Column("css", sa.Text), sa.Column("custom_css", sa.Text))
    op.create_index("ix_env_objects_complex_id", "env_objects", ["complex_id"])
    op.create_table("leads", sa.Column("id", S(32), primary_key=True), sa.Column("complex_id", S(32), cx_fk(), nullable=False),
                    sa.Column("unit_id", S(32), nullable=False), sa.Column("name", S(120), nullable=False),
                    sa.Column("phone", S(30), nullable=False), sa.Column("comment", S(1000)),
                    sa.Column("created_at", TS, nullable=False))
    op.create_index("ix_leads_complex_id", "leads", ["complex_id"])
    op.create_table("assets", sa.Column("id", S(32), primary_key=True), sa.Column("complex_id", S(32), cx_fk(), nullable=False),
                    sa.Column("kind", S(16), nullable=False), sa.Column("filename", S(255), nullable=False),
                    sa.Column("path", S(500), nullable=False), sa.Column("size", sa.Integer, nullable=False))
    op.create_index("ix_assets_complex_id", "assets", ["complex_id"])
    op.create_table("render_jobs", sa.Column("id", S(32), primary_key=True), sa.Column("complex_id", S(32), cx_fk(), nullable=False),
                    sa.Column("kind", S(16), nullable=False), sa.Column("state", S(16), nullable=False),
                    sa.Column("geometry_hash", S(64)), sa.Column("error", sa.Text))
    op.create_index("ix_render_jobs_complex_id", "render_jobs", ["complex_id"])
    op.create_table("audit_log", sa.Column("id", S(32), primary_key=True),
                    sa.Column("seq", sa.BigInteger, sa.Identity(), nullable=False, unique=True),
                    sa.Column("at", TS, nullable=False), sa.Column("user", S(200), nullable=False),
                    sa.Column("action", S(16), nullable=False), sa.Column("entity", S(32), nullable=False),
                    sa.Column("entity_id", S(32)), sa.Column("complex_id", S(32)))
    op.create_index("ix_audit_log_complex_id", "audit_log", ["complex_id"])


def downgrade():
    for t in ["audit_log", "render_jobs", "assets", "leads", "env_objects", "units", "buildings", "complexes", "users"]:
        op.drop_table(t)
