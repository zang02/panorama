import datetime as dt
from sqlalchemy import (BigInteger, Boolean, DateTime, Float, ForeignKey, Identity, Index, Integer, String, Text)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


def now():
    return dt.datetime.now(dt.timezone.utc)


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"
    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    email: Mapped[str] = mapped_column(String(200), unique=True)
    password_hash: Mapped[str] = mapped_column(String(300))
    role: Mapped[str] = mapped_column(String(16))


class Complex(Base):
    __tablename__ = "complexes"
    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    district: Mapped[str | None] = mapped_column(String(40), nullable=True)
    geo: Mapped[dict | None] = mapped_column(JSONB(none_as_null=True), nullable=True)
    finance: Mapped[dict | None] = mapped_column(JSONB(none_as_null=True), nullable=True)
    updated_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), default=now)


class Building(Base):
    __tablename__ = "buildings"
    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    seq: Mapped[int] = mapped_column(BigInteger, Identity(), unique=True)
    complex_id: Mapped[str] = mapped_column(ForeignKey("complexes.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(200))
    code: Mapped[str] = mapped_column(String(3))
    kind: Mapped[str] = mapped_column(String(16))
    frame: Mapped[str] = mapped_column(String(16), default="slab")
    material: Mapped[str] = mapped_column(String(16), default="glass")
    ground_material: Mapped[str | None] = mapped_column(String(16), nullable=True)
    finish_mix: Mapped[float | None] = mapped_column(Float, nullable=True)
    color: Mapped[int | None] = mapped_column(Integer, nullable=True)
    floors: Mapped[int] = mapped_column(Integer)
    per_floor: Mapped[int] = mapped_column(Integer)
    x: Mapped[float] = mapped_column(Float, default=0)
    z: Mapped[float] = mapped_column(Float, default=0)
    rot: Mapped[float] = mapped_column(Float, default=0)
    ptype: Mapped[str | None] = mapped_column(String(16), nullable=True)
    model: Mapped[str | None] = mapped_column(String(64), nullable=True)
    layout: Mapped[str | None] = mapped_column(String(40), nullable=True)
    sections: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
    section_floors: Mapped[list | None] = mapped_column(JSONB(none_as_null=True), nullable=True)
    w: Mapped[float | None] = mapped_column(Float, nullable=True)
    d: Mapped[float | None] = mapped_column(Float, nullable=True)
    ramp_side: Mapped[str | None] = mapped_column(String(8), nullable=True)
    ramp_at: Mapped[float | None] = mapped_column(Float, nullable=True)
    storage_bays: Mapped[int | None] = mapped_column(Integer, nullable=True)
    phase: Mapped[str | None] = mapped_column(String(8), nullable=True)
    sales_stage: Mapped[str] = mapped_column(String(8), default="ddu", server_default="ddu")
    handover: Mapped[str | None] = mapped_column(String(8), nullable=True)
    views: Mapped[list] = mapped_column(JSONB, default=list, server_default="[]")  # v1.13: виды из окон
    joints: Mapped[dict | None] = mapped_column(JSONB, nullable=True)  # v1.15: что стоит у торцов
    line: Mapped[str | None] = mapped_column(String(8), nullable=True)  # v1.12: линия уличного фасада
    terraces: Mapped[list] = mapped_column(JSONB, default=list, server_default="[]")  # v1.11: [{unit, kind}]
    finishes: Mapped[list | None] = mapped_column(JSONB(none_as_null=True), nullable=True)
    geometry: Mapped[dict | None] = mapped_column(JSONB(none_as_null=True), nullable=True)  # только паркинг (зависит от соседей)


class Unit(Base):
    __tablename__ = "units"
    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    complex_id: Mapped[str] = mapped_column(ForeignKey("complexes.id", ondelete="CASCADE"), index=True)
    building_id: Mapped[str] = mapped_column(ForeignKey("buildings.id", ondelete="CASCADE"), index=True)
    category: Mapped[str] = mapped_column(String(16))
    number: Mapped[str] = mapped_column(String(40))
    floor: Mapped[int] = mapped_column(Integer)
    idx: Mapped[int] = mapped_column(Integer)
    rooms: Mapped[int] = mapped_column(Integer, default=0)
    area: Mapped[float] = mapped_column(Float)
    price: Mapped[float] = mapped_column(Float)
    status: Mapped[str] = mapped_column(String(16), default="free")
    view: Mapped[str | None] = mapped_column(Text, nullable=True)
    purpose: Mapped[str | None] = mapped_column(Text, nullable=True)
    mortgage_override: Mapped[list | None] = mapped_column(JSONB(none_as_null=True), nullable=True)
    section: Mapped[int | None] = mapped_column(Integer, nullable=True)
    side: Mapped[str | None] = mapped_column(String(16), nullable=True)
    corner: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    facade: Mapped[list | None] = mapped_column(JSONB(none_as_null=True), nullable=True)
    plan: Mapped[list | None] = mapped_column(JSONB(none_as_null=True), nullable=True)
    depth: Mapped[float | None] = mapped_column(Float, nullable=True)
    spot_type: Mapped[str | None] = mapped_column(String(16), nullable=True)
    near_lift: Mapped[dict | None] = mapped_column(JSONB(none_as_null=True), nullable=True)
    quotas: Mapped[list] = mapped_column(JSONB, default=list, server_default="[]")
    no: Mapped[int | None] = mapped_column(Integer, nullable=True)  # v1.10: реальная нумерация (contract/tools/numbering.py)
    np_no: Mapped[int | None] = mapped_column(Integer, nullable=True)
    label: Mapped[str | None] = mapped_column(String(80), nullable=True)
    __table_args__ = (Index("ix_units_filter", "complex_id", "category", "status"),)


class EnvObject(Base):
    __tablename__ = "env_objects"
    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    seq: Mapped[int] = mapped_column(BigInteger, Identity(), unique=True)
    complex_id: Mapped[str] = mapped_column(ForeignKey("complexes.id", ondelete="CASCADE"), index=True)
    type: Mapped[str] = mapped_column(String(16))
    name: Mapped[str] = mapped_column(String(200))
    x: Mapped[float] = mapped_column(Float)
    z: Mapped[float] = mapped_column(Float)
    rot: Mapped[float] = mapped_column(Float, default=0)
    css: Mapped[str | None] = mapped_column(Text, nullable=True)
    custom_css: Mapped[str | None] = mapped_column(Text, nullable=True)
    model: Mapped[str | None] = mapped_column(String(120), nullable=True)
    w: Mapped[float | None] = mapped_column(Float, nullable=True)
    d: Mapped[float | None] = mapped_column(Float, nullable=True)
    floors: Mapped[int | None] = mapped_column(Integer, nullable=True)


class Lead(Base):
    __tablename__ = "leads"
    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    complex_id: Mapped[str] = mapped_column(ForeignKey("complexes.id", ondelete="CASCADE"), index=True)
    unit_id: Mapped[str] = mapped_column(String(32))
    name: Mapped[str] = mapped_column(String(120))
    phone: Mapped[str] = mapped_column(String(30))
    comment: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    finish: Mapped[str | None] = mapped_column(String(16), nullable=True)
    finance: Mapped[dict | None] = mapped_column(JSONB(none_as_null=True), nullable=True)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), default=now)


class Asset(Base):
    __tablename__ = "assets"
    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    complex_id: Mapped[str] = mapped_column(ForeignKey("complexes.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(16))
    filename: Mapped[str] = mapped_column(String(255))
    path: Mapped[str] = mapped_column(String(500))
    size: Mapped[int] = mapped_column(Integer)
    job_id: Mapped[str | None] = mapped_column(String(32), nullable=True, index=True)  # создан задачей рендера


class RenderJob(Base):
    __tablename__ = "render_jobs"
    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    # Без внешнего ключа: задача переживает удаление ЖК и остаётся failed с понятной ошибкой.
    complex_id: Mapped[str] = mapped_column(String(32), index=True)
    kind: Mapped[str] = mapped_column(String(16))
    quality: Mapped[str] = mapped_column(String(16), default="preview")
    state: Mapped[str] = mapped_column(String(16), default="queued", index=True)
    progress: Mapped[float] = mapped_column(Float, default=0.0)
    geometry_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), default=now)
    finished_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    manifest_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    remote_id: Mapped[str | None] = mapped_column(String(64), nullable=True)  # id задачи в сервисе рендера
    base_url: Mapped[str | None] = mapped_column(Text, nullable=True)  # публичный адрес сайта для абсолютных URL
    snapshot: Mapped[dict | None] = mapped_column(JSONB(none_as_null=True), nullable=True)  # экспорт ЖК при запуске


class Audit(Base):
    __tablename__ = "audit_log"
    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    seq: Mapped[int] = mapped_column(BigInteger, Identity(), unique=True)
    at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), default=now)
    user: Mapped[str] = mapped_column(String(200))
    action: Mapped[str] = mapped_column(String(16))
    entity: Mapped[str] = mapped_column(String(32))
    entity_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    complex_id: Mapped[str | None] = mapped_column(String(32), nullable=True, index=True)


class FinanceCatalogRow(Base):
    __tablename__ = "finance_catalog"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    data: Mapped[dict] = mapped_column(JSONB)
