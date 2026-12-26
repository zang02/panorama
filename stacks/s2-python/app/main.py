import copy, hashlib, json, os, pathlib, re, shutil, sys, threading, time, uuid
import datetime as dt
from collections import defaultdict, deque

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from alembic import command
from alembic.config import Config
from fastapi import APIRouter, Depends, FastAPI, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from pydantic import ValidationError
from sqlalchemy import bindparam, create_engine, delete, insert, func, or_, select, and_, update
from sqlalchemy.orm import Session, sessionmaker
from starlette.exceptions import HTTPException as StarletteHTTPException

from .render import Orchestrator
from .urls import FORWARDED_ALLOW_IPS, TrustedProxyMiddleware, public_base
from .models import Asset, Audit, Building, Complex, EnvObject, FinanceCatalogRow, Lead, RenderJob, Unit, User, now
from .schemas import *

HERE = pathlib.Path(__file__).resolve().parent.parent
DATABASE_URL = os.environ.get("DATABASE_URL", "postgresql+psycopg://zhk@127.0.0.1:5432/zhk_s2")
JWT_SECRET = os.environ.get("JWT_SECRET", "dev-secret-change-me-dev-secret-change-me")
ASSETS_DIR = pathlib.Path(os.environ.get("ASSETS_DIR", HERE / "data" / "assets")).resolve()
CONTRACT = pathlib.Path(os.environ.get("CONTRACT_DIR", HERE.parent.parent / "contract"))
LEADS_LIMIT = int(os.environ.get("LEADS_RATE_LIMIT", "20"))
LEADS_WINDOW = int(os.environ.get("LEADS_RATE_WINDOW", "60"))
RENDERER_URL = os.environ.get("RENDERER_URL", "").rstrip("/")
VERSION = "1.15.0"

sys.path.insert(0, str(CONTRACT / "tools"))
import layouts as LAY  # эталонный генератор контракта 1.2
import finishes as FIN  # отделки 1.3
import parking as PK  # подземный паркинг 1.3
import finance as FX  # эталон способов покупки 1.9
import numbering as NUM  # эталон нумерации 1.10
import terraces as TER  # эталон террас 1.11
import market as MKT  # эталон 1.12: линия, кухня-студия, ликвидность
import sections as SEC  # эталон 1.15: примыкания корпусов и угловые секции
import yaml
from jsonschema import Draft202012Validator

LAYOUTS_RAW = json.loads((CONTRACT / "layouts.json").read_text(encoding="utf8"))
LAYS = LAY.load_layouts(CONTRACT / "layouts.json")

RULES = json.loads((CONTRACT / "mortgage-rules.json").read_text(encoding="utf8"))
PROGRAMS = RULES["programs"]
PROGRAM_IDS = {p["id"] for p in PROGRAMS}
FINISHES_RAW = json.loads((CONTRACT / "finishes.json").read_text(encoding="utf8"))
FINANCE_FILE = CONTRACT / "finance-programs.json"
_SPEC = yaml.safe_load((CONTRACT / "openapi.yaml").read_text(encoding="utf8"))
CATALOG_SCHEMA = Draft202012Validator({"$ref": "#/components/schemas/FinanceCatalog", "components": _SPEC["components"]})
ENV_CATALOG_RAW = json.loads((CONTRACT / "env-catalog.json").read_text(encoding="utf8"))

engine = create_engine(DATABASE_URL, pool_size=5, max_overflow=5, pool_pre_ping=True)
SessionLocal = sessionmaker(engine, expire_on_commit=False)
ph = PasswordHasher()


def uid(prefix):
    return f"{prefix}_{uuid.uuid4().hex[:12]}"


def get_db():
    with SessionLocal() as s:
        yield s


# ---------- ошибки ----------
class ApiError(Exception):
    def __init__(self, status, code, message, details=None, headers=None):
        self.status, self.code, self.message, self.details, self.headers = status, code, message, details, headers


def err_response(status, code, message, details=None, headers=None):
    body = {"error": {"code": code, "message": message}}
    if details is not None:
        body["error"]["details"] = details
    return JSONResponse(body, status_code=status, headers=headers)


CODES = {401: "unauthorized", 403: "forbidden", 404: "not_found", 405: "method_not_allowed", 413: "too_large", 415: "unsupported_media", 422: "validation", 429: "rate_limited", 501: "unsupported"}

app = FastAPI(title="ZHK S2 Python", version=VERSION, docs_url="/api/v1/docs", openapi_url="/api/v1/openapi.json")


@app.exception_handler(ApiError)
async def _api_err(request, e):
    return err_response(e.status, e.code, e.message, e.details, e.headers)


@app.exception_handler(StarletteHTTPException)
async def _http_err(request, e):
    return err_response(e.status_code, CODES.get(e.status_code, "error"), str(e.detail))


@app.exception_handler(RequestValidationError)
async def _val_err(request, e):
    return err_response(422, "validation", "Ошибка валидации", json.loads(json.dumps(e.errors(), default=str)))


def validation(msg, details=None):
    return ApiError(422, "validation", msg, details)


def not_found(what="Объект"):
    return ApiError(404, "not_found", f"{what} не найден")


# ---------- авторизация ----------
def make_token(user):
    exp = dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=12)
    return jwt.encode({"sub": user.id, "email": user.email, "role": user.role, "exp": exp}, JWT_SECRET, algorithm="HS256")


def current_user(request: Request):
    h = request.headers.get("authorization", "")
    if not h.lower().startswith("bearer "):
        raise ApiError(401, "unauthorized", "Требуется вход")
    try:
        c = jwt.decode(h[7:].strip(), JWT_SECRET, algorithms=["HS256"])
    except jwt.PyJWTError:
        raise ApiError(401, "unauthorized", "Недействительный токен")
    return {"id": c["sub"], "email": c["email"], "role": c["role"]}


def editor_user(u=Depends(current_user)):
    if u["role"] not in ("editor", "admin"):
        raise ApiError(403, "forbidden", "Недостаточно прав")
    return u


def admin_user(u=Depends(current_user)):
    if u["role"] != "admin":
        raise ApiError(403, "forbidden", "Только для администратора")
    return u


def audit(db, user, action, entity, entity_id=None, complex_id=None):
    db.add(Audit(id=uid("au"), user=user["email"] if isinstance(user, dict) else user, action=action, entity=entity,
                 entity_id=entity_id, complex_id=complex_id))


def touch(db, cid):
    db.execute(Complex.__table__.update().where(Complex.id == cid).values(updated_at=now()))


# ---------- ипотека ----------
def _cond(u, c):
    v = u[c["field"]]
    return v == c["value"] if c["op"] == "eq" else v <= c["value"] if c["op"] == "lte" else v >= c["value"]


def mortgage_of(u: Unit):
    if u.mortgage_override is not None:
        return list(u.mortgage_override)
    d = {"category": u.category, "rooms": u.rooms, "price": u.price, "area": u.area, "floor": u.floor}
    return [p["id"] for p in PROGRAMS if all(_cond(d, c) for c in p["all"])]


def mortgage_sql(pid):
    p = next((p for p in PROGRAMS if p["id"] == pid), None)
    if p is None:
        raise validation(f"Неизвестная программа ипотеки: {pid}")
    conds = []
    for c in p["all"]:
        col = getattr(Unit, c["field"])
        conds.append(col == c["value"] if c["op"] == "eq" else col <= c["value"] if c["op"] == "lte" else col >= c["value"])
    return or_(Unit.mortgage_override.contains([pid]),
               and_(Unit.mortgage_override.is_(None), *conds))


# ---------- финансы 1.9 ----------
def get_catalog(db):
    row = db.get(FinanceCatalogRow, 1)
    return row.data if row else json.loads(FINANCE_FILE.read_text(encoding="utf8"))


def catalog_ids(cat):
    return {p["id"] for p in cat["programs"]}, {q["id"] for q in cat["quotas"]}


def fin_ctx(db, cid, c: Complex | None = None):
    """Каталог, корпуса и финансы ЖК — один раз на запрос."""
    c = c or load_complex(db, cid)
    st = {b.id: {**fin_of(b), "salesStage": b.sales_stage} for b in buildings_of(db, cid)}
    return {"cat": get_catalog(db), "bs": st, "cx": {"finance": c.finance}}


def unit_financing(fc, u: Unit):
    return FX.financing(fc["cat"], {"price": u.price, "category": u.category, "quotas": u.quotas or [], "floor": u.floor, "idx": u.idx},
                        fc["bs"].get(u.building_id, {}), fc["cx"])


def check_quotas(cat, quotas):
    ids = catalog_ids(cat)[1]
    bad = [q for q in quotas if q not in ids]
    if bad:
        raise validation(f"Неизвестная квота: {', '.join(bad)}")


def clean_complex_finance(cat, fin):
    """ComplexFinanceIn -> dict для хранения; неизвестная программа — 422."""
    if fin is None:
        return None
    d = fin.model_dump(exclude_unset=True)
    pids = catalog_ids(cat)[0]
    bad = [x for x in (d.get("programs") or []) if x not in pids]
    if bad:
        raise validation(f"Неизвестная программа: {', '.join(bad)}")
    if d.get("programs") is not None:
        d["programs"] = list(dict.fromkeys(d["programs"]))
    return d


def validate_catalog_body(data):
    errs = sorted(CATALOG_SCHEMA.iter_errors(data), key=lambda e: list(map(str, e.path)))
    if errs:
        e = errs[0]
        raise validation(f"Каталог не соответствует схеме: {e.message}", [{"path": list(map(str, x.path)), "msg": x.message} for x in errs[:20]])
    try:
        FX.validate_catalog(data)
    except ValueError as e:
        raise validation(str(e))
    except (KeyError, TypeError, IndexError, StopIteration) as e:
        raise validation(f"Каталог не прошёл проверку: {e!r}")


# ---------- сериализация ----------
def ser_unit(u: Unit, b=None, fc=None):
    fp = mbf = None
    if b is not None and u.category == "apartment":
        fp = FIN.finish_prices({"category": u.category, "price": u.price, "area": u.area, "floor": u.floor, "idx": u.idx}, b)
        if fp:
            d = {"category": u.category, "rooms": u.rooms, "area": u.area, "floor": u.floor}
            mbf = {f: FIN.eligible({**d, "price": p}, RULES) for f, p in fp.items()}
    return {"spotType": u.spot_type, "nearLift": u.near_lift, "finishPrices": fp, "mortgageByFinish": mbf,
            "id": u.id, "complexId": u.complex_id, "buildingId": u.building_id, "category": u.category, "number": u.number,
            "floor": u.floor, "idx": u.idx, "rooms": u.rooms, "area": u.area, "price": u.price, "status": u.status,
            "view": u.view, "purpose": u.purpose, "mortgageOverride": u.mortgage_override, "mortgage": mortgage_of(u),
            "section": u.section, "side": u.side, "corner": bool(u.corner), "facade": u.facade, "plan": u.plan, "depth": u.depth,
            "ceiling": unit_ceiling(u, b) if b is not None else None,
            "terrace": unit_terrace(u, b) if b is not None else None, **unit_market(u, b),
            "no": u.no, "npNo": u.np_no, "label": u.label,
            "quotas": list(u.quotas or []), "financing": unit_financing(fc, u) if fc is not None else None}


def bdict(b: Building):
    return {"id": b.id, "code": b.code, "kind": b.kind, "floors": b.floors, "layout": b.layout, "sections": b.sections,
            "sectionFloors": b.section_floors, "x": b.x, "z": b.z, "rot": b.rot, "ptype": b.ptype, "perFloor": b.per_floor,
            "w": b.w, "d": b.d, "rampSide": b.ramp_side, "rampAt": b.ramp_at, "storageBays": b.storage_bays, "finishes": b.finishes,
            "finishMix": b.finish_mix, "material": b.material, "groundMaterial": b.ground_material, "terraces": b.terraces or [], "line": b.line, "joints": b.joints, "views": b.views or []}


def fin_of(b: Building):
    return {"kind": b.kind, "finishes": b.finishes, "finishMix": b.finish_mix, "layout": b.layout, "terraces": b.terraces or [],
            "floors": b.floors, "sections": b.sections, "sectionFloors": b.section_floors, "line": b.line, "joints": b.joints, "views": b.views or []}


def unit_market(u, bf: dict | None) -> dict:
    """Unit.kitchen, line, liquid (v1.12) — по шаблону и линии корпуса."""
    lay = LAYS.get((bf or {}).get("layout") or "")
    if not lay or not u.plan or u.category not in ("apartment", "commercial"):
        return {"kitchen": None, "line": None, "views": [], "liquid": False}
    sf = LAY.section_floors(bf)
    ln = lay["sectionLength"] * len(sf)
    geo = {"length": ln, "sections": [{"x0": round(-ln / 2 + i * lay["sectionLength"], 2)} for i in range(len(sf))]}
    return MKT.fields({"category": u.category, "plan": u.plan, "side": u.side, "section": u.section, "floor": u.floor, "rooms": u.rooms, "area": u.area, "facade": u.facade, "corner": bool(u.corner)}, bf, lay, geo, sf)


def unit_terrace(u: Unit, bf: dict):
    lay = LAYS.get(bf.get("layout") or "")
    if not lay or not bf.get("terraces"):
        return None
    return TER.of_unit(bf, {"category": u.category, "number": u.number, "plan": u.plan, "side": u.side}, lay["depth"])


def unit_ceiling(u: Unit, bf: dict):
    lay = LAYS.get(bf.get("layout") or "")
    if not lay or u.category not in ("apartment", "commercial"):
        return None
    sf = LAY.section_floors(bf)
    return LAY.unit_ceiling(lay, u.category, u.floor, sf[(u.section or 1) - 1], u.side or "front")


def ser_building(b: Building):
    return {"layout": b.layout, "line": b.line, "joints": b.joints, "views": b.views or [], "terraces": b.terraces or [], "sections": b.sections, "sectionFloors": b.section_floors,
            "geometry": b.geometry if b.kind == "parking" else LAY.building_geometry(bdict(b), LAYS),
            "finishes": FIN.offered(fin_of(b)), "w": b.w, "d": b.d, "rampSide": b.ramp_side, "rampAt": b.ramp_at, "storageBays": b.storage_bays, "phase": b.phase, "salesStage": b.sales_stage, "handover": b.handover,
            "id": b.id, "complexId": b.complex_id, "name": b.name, "code": b.code, "kind": b.kind, "frame": b.frame,
            "material": b.material, "groundMaterial": b.ground_material, "finishMix": b.finish_mix, "color": b.color,
            "floors": b.floors, "perFloor": b.per_floor, "x": b.x, "z": b.z,
            "rot": b.rot, "ptype": b.ptype, "model": b.model}


def ser_env(e: EnvObject):
    return {"id": e.id, "complexId": e.complex_id, "type": e.type, "name": e.name, "x": e.x, "z": e.z, "rot": e.rot,
            "css": e.css, "customCss": e.custom_css, "model": e.model, "w": e.w, "d": e.d, "floors": e.floors}


def ser_lead(l: Lead, label=None):
    return {"unitLabel": label, "id": l.id, "complexId": l.complex_id, "unitId": l.unit_id, "name": l.name, "phone": l.phone,
            "comment": l.comment, "finish": l.finish, "finance": l.finance, "createdAt": l.created_at.isoformat()}


def ser_asset(a: Asset):
    return {"id": a.id, "complexId": a.complex_id, "kind": a.kind, "filename": a.filename, "url": f"/assets/{a.id}/file", "size": a.size}


def ser_job(j: RenderJob):
    return {"id": j.id, "complexId": j.complex_id, "kind": j.kind, "quality": j.quality, "state": j.state,
            "progress": j.progress, "geometryHash": j.geometry_hash, "error": j.error,
            "createdAt": j.created_at.isoformat(), "finishedAt": j.finished_at.isoformat() if j.finished_at else None,
            "manifestUrl": j.manifest_url}


def geometry_hash(buildings, env):
    keys = ("name", "code", "kind", "frame", "material", "groundMaterial", "finishMix", "color", "floors", "perFloor", "x", "z", "rot", "ptype", "model", "layout", "sections", "sectionFloors", "w", "d", "rampSide", "rampAt", "storageBays", "phase", "terraces", "joints")
    ekeys = ("type", "name", "x", "z", "rot", "css", "customCss", "model", "w", "d", "floors")
    data = [[[b[k] for k in keys] for b in buildings], [[e[k] for k in ekeys] for e in env]]
    return hashlib.sha256(json.dumps(data, ensure_ascii=False, sort_keys=True).encode()).hexdigest()[:16]


def load_complex(db, cid):
    c = db.get(Complex, cid)
    if not c:
        raise not_found("ЖК")
    return c


def buildings_of(db, cid):
    return db.scalars(select(Building).where(Building.complex_id == cid).order_by(Building.seq)).all()


def env_of(db, cid):
    return db.scalars(select(EnvObject).where(EnvObject.complex_id == cid).order_by(EnvObject.seq)).all()


def ser_complex(db, c: Complex):
    bs = [ser_building(b) for b in buildings_of(db, c.id)]
    es = [ser_env(e) for e in env_of(db, c.id)]
    return {"id": c.id, "name": c.name, "district": c.district, "geo": c.geo, "finance": c.finance, "buildings": bs, "env": es, "geometryHash": geometry_hash(bs, es),
            "updatedAt": c.updated_at.isoformat()}


# ---------- генерация объектов корпуса (правило 1) ----------
ROOMS_AREA = {1: 36.0, 2: 54.0, 3: 78.0, 4: 102.0}


GEO_FIELDS = ("section", "side", "corner", "facade", "plan", "depth")


def normalize_building(d: dict) -> dict:
    """Проверки и вычисляемые поля корпуса (floors/perFloor/sectionFloors) по правилам контракта 1.2."""
    d = dict(d)
    gen = d.get("w") is not None or d.get("d") is not None
    if gen:
        if d["kind"] != "parking" or d.get("ptype") != "underground":
            raise validation("w и d допустимы только для подземного паркинга (kind=parking, ptype=underground)")
        if d.get("w") is None or d.get("d") is None:
            raise validation("w и d задаются вместе")
    fs = d.get("finishes")
    if fs is not None:
        if len(set(fs)) != len(fs) or not set(fs) <= set(FIN.IDS):
            raise validation("finishes: известные отделки без повторов")
        if fs and d["kind"] != "residential":
            raise validation("Отделки бывают только у жилого корпуса")
    else:
        d["finishes"] = FIN.default_finishes(d["kind"])
    if not gen:
        d["storageBays"] = None  # только подземный паркинг с генерацией
    if d.get("finishMix") is not None and d["kind"] != "residential":
        d["finishMix"] = None
    if d["kind"] != "parking" or not gen:
        d["rampSide"], d["rampAt"] = (d.get("rampSide"), d.get("rampAt")) if d["kind"] == "parking" else (None, None)
    lay = d.get("layout")
    if lay:
        if d["kind"] != "residential":
            raise validation("layout допустим только для жилого корпуса (kind=residential)")
        if lay not in LAYS:
            raise validation(f"Неизвестный layout: {lay}")
        sf = d.get("sectionFloors")
        if sf is not None:
            if len(sf) != d["sections"]:
                raise validation("Длина sectionFloors должна совпадать с sections")
            d["floors"] = max(sf)
        elif d.get("floors") is None:
            raise validation("Укажите floors или sectionFloors")
        d["perFloor"] = LAY.per_floor({**d, "sectionFloors": sf}, LAYS)
    elif gen:
        d["layout"], d["sectionFloors"], d["sections"] = None, None, 1
        if d.get("floors") is None or not 1 <= d["floors"] <= 3:
            raise validation("У подземного паркинга floors (уровней) — от 1 до 3")
        d["perFloor"] = 0  # вычисляет сервер по геометрии (finalize_parking)
        d["rampSide"] = d.get("rampSide") or "end"
        d["rampAt"] = d.get("rampAt") if d.get("rampAt") is not None else 0.0
    else:
        d["layout"], d["sectionFloors"], d["sections"] = None, None, 1
        d["views"] = []
        if d.get("line") is not None and d["kind"] != "residential":
            raise validation("line допустима только у жилого корпуса")
        if d.get("floors") is None or d.get("perFloor") is None:
            raise validation("Без layout обязательны floors и perFloor")
        if not 1 <= d["perFloor"] <= 60:
            raise validation("perFloor: от 1 до 60")
    try:  # v1.15: примыкания; пустые торцы — null
        SEC.check(d, LAYS.get(d.get("layout") or ""), d.get("sections") or 1)
    except ValueError as e:
        raise validation(str(e))
    j = d.get("joints") or {}
    d["joints"] = {"start": j.get("start"), "end": j.get("end")} if j.get("start") or j.get("end") else None
    try:  # v1.11
        d["terraces"] = LAY.normalize_terraces(d, LAYS, strict=d.pop("terracesStrict", True))
    except ValueError as e:
        raise validation(str(e))
    return d


def apply_building(b: Building, d: dict):
    for k, v in d.items():
        setattr(b, {"perFloor": "per_floor", "sectionFloors": "section_floors", "rampSide": "ramp_side", "rampAt": "ramp_at", "groundMaterial": "ground_material", "finishMix": "finish_mix", "storageBays": "storage_bays", "salesStage": "sales_stage"}.get(k, k), v)


def gen_numbers(b: Building):
    out = []
    for f in range(1, b.floors + 1):
        for i in range(b.per_floor):
            if b.kind == "parking":
                out.append((f"{b.code}-{f}{i + 1:02}", "parking", f, i))
            elif f == 1:
                out.append((f"{b.code}-К{i + 1}", "commercial", f, i))
            else:
                out.append((f"{b.code}-{f}{i + 1:02}", "apartment", f, i))
    return out


def grid_row(b, number, cat, floor, i):
    if cat == "apartment":
        rooms = i % 4 + 1
        area = ROOMS_AREA[rooms]
        price = round(area * 0.28 + floor * 0.05, 2)
    elif cat == "commercial":
        rooms, area, price = 0, 60.0, 8.5
    else:
        rooms, area, price = 0, 13.5, 2.1
    return dict(category=cat, number=number, floor=floor, idx=i, rooms=rooms, area=area, price=price, status="free",
                view=None, purpose=None, mortgage_override=None, section=None, side=None, corner=False, facade=None,
                plan=None, depth=None, spot_type=None, near_lift=None)


def layout_row(g):
    return dict(category=g["category"], number=g["number"], floor=g["floor"], idx=g["idx"], rooms=g["rooms"],
                area=g["area"], price=g["price"], status="free", view=g["view"], purpose=g["purpose"],
                mortgage_override=None, section=g["section"], side=g["side"], corner=bool(g["corner"]),
                facade=g["facade"], plan=g["plan"], depth=g["depth"], spot_type=None, near_lift=None)


def parking_row(g):
    r = layout_row(g)
    r.update(spot_type=g["spotType"], near_lift=g["nearLift"])
    return r


def residential_dicts(db, cid):
    return [bdict(x) for x in buildings_of(db, cid) if x.kind == "residential"]


def finalize_parking(db, b: Building, res=None):
    """Геометрия и perFloor подземного паркинга (по соседним жилым корпусам на момент сохранения)."""
    if not PK.is_generated(bdict(b)):
        b.geometry = None
        return
    res = res if res is not None else residential_dicts(db, b.complex_id)
    g = PK.parking_geometry(bdict(b), res, LAYS)
    b.geometry, b.per_floor = g, g["levels"][0]["spots"]


def wanted_rows(b: Building, res=None, db=None):
    if PK.is_generated(bdict(b)):
        res = res if res is not None else residential_dicts(db, b.complex_id)
        return [parking_row(g) for g in PK.generate_parking_units(bdict(b), res, LAYS)]
    if b.layout:
        return [layout_row(g) for g in LAY.generate_units(bdict(b), LAYS)]
    return [grid_row(b, *w) for w in gen_numbers(b)]


def regen_units(db, b: Building, overrides: dict | None = None, reset_price: bool = False,
                reset_numbers: set | None = None):
    """Пересоздаёт квартиры корпуса. По номеру сохраняются status, price, purpose, mortgageOverride (и для сетки —
    rooms/area/view); `overrides` — те же поля из файла импорта (number -> dict)."""
    existing = {u.number: u for u in db.scalars(select(Unit).where(Unit.building_id == b.id))}
    gen = PK.is_generated(bdict(b))
    rows = wanted_rows(b, db=db)
    keep = {r["number"] for r in rows}
    stale = [u.id for n, u in existing.items() if n not in keep]
    if stale:
        db.execute(delete(Unit).where(Unit.id.in_(stale)))
    fresh = []
    for r in rows:
        u = existing.get(r["number"])
        if u:
            skip = ({"status", "purpose", "mortgage_override", "id"} if reset_price or r["number"] in (reset_numbers or ()) else {"status", "price", "purpose", "mortgage_override", "id"}) | (set() if b.layout or gen else {"rooms", "area", "view"})
            for k, v in r.items():
                if k not in skip:
                    setattr(u, k, v)
        else:
            if overrides and r["number"] in overrides:
                r.update(overrides[r["number"]])
            fresh.append(dict(r, id=uid("u"), complex_id=b.complex_id, building_id=b.id))
    if fresh:
        db.execute(insert(Unit), fresh)


def renumber(db, cid):
    """Нумерация 1.10: пересчёт всего ЖК одной операцией по эталону contract/tools/numbering.py."""
    db.flush()
    bs = [{"id": b.id, "code": b.code, "phase": b.phase} for b in buildings_of(db, cid)]
    rows = db.execute(select(Unit.id, Unit.building_id, Unit.category, Unit.number, Unit.floor, Unit.idx, Unit.section,
                             Unit.no, Unit.np_no, Unit.label).where(Unit.complex_id == cid)).all()
    us = [{"id": r.id, "buildingId": r.building_id, "category": r.category, "number": r.number, "floor": r.floor,
           "idx": r.idx, "section": r.section} for r in rows]
    new = NUM.number_units(bs, us)
    ch = [{"k": r.id, "n": new[r.id]["no"], "p": new[r.id]["npNo"], "l": new[r.id]["label"]} for r in rows
          if (r.no, r.np_no, r.label) != (new[r.id]["no"], new[r.id]["npNo"], new[r.id]["label"])]
    if ch:
        db.connection().execute(update(Unit).where(Unit.id == bindparam("k")).values(no=bindparam("n"), np_no=bindparam("p"), label=bindparam("l")), ch)


# ---------- роутер ----------
api = APIRouter()
_hits = defaultdict(deque)
_hits_lock = threading.Lock()


@api.get("/health")
def health():
    return {"status": "ok", "version": VERSION}


@api.post("/auth/login")
def login(body: LoginIn, db: Session = Depends(get_db)):
    u = db.scalar(select(User).where(User.email == body.email))
    ok = False
    if u:
        try:
            ok = ph.verify(u.password_hash, body.password)
        except VerifyMismatchError:
            ok = False
    else:
        try:
            ph.verify(DUMMY_HASH, body.password)
        except VerifyMismatchError:
            pass
    if not ok:
        raise ApiError(401, "unauthorized", "Неверный email или пароль")
    audit(db, u.email, "login", "user", u.id)
    db.commit()
    return {"token": make_token(u), "user": {"id": u.id, "email": u.email, "role": u.role}}


@api.get("/auth/me")
def me(u=Depends(current_user)):
    return u


@api.get("/mortgage/programs")
def programs():
    return PROGRAMS


@api.get("/finance")
def get_finance(db: Session = Depends(get_db)):
    return get_catalog(db)


@api.put("/finance")
def put_finance(body: dict, u=Depends(admin_user), db: Session = Depends(get_db)):
    validate_catalog_body(body)
    row = db.get(FinanceCatalogRow, 1)
    if row:
        row.data = body
    else:
        db.add(FinanceCatalogRow(id=1, data=body))
    audit(db, u, "update", "finance", "catalog")
    db.commit()
    return body


@api.post("/finance/quote")
def finance_quote(body: QuoteIn, db: Session = Depends(get_db)):
    cat = get_catalog(db)
    price, stage = body.price, None
    prog = None
    if body.programId != "installment":
        prog = next((p for p in cat["programs"] if p["id"] == body.programId and p.get("enabled") is not False), None)
        if prog is None:
            raise not_found("Программа")
    if body.unitId:
        x = db.get(Unit, body.unitId)
        if not x:
            raise not_found("Объект")
        bq = db.get(Building, x.building_id)
        price, stage = x.price, bq.sales_stage
        if body.finish:
            fp = FIN.finish_prices({"category": x.category, "price": x.price, "area": x.area, "floor": x.floor, "idx": x.idx}, fin_of(bq)) if x.category == "apartment" else None
            if not fp or body.finish not in fp:
                raise validation(f"У объекта нет отделки {body.finish}")
            price = fp[body.finish]
    if price is None:
        raise validation("Нужен unitId или price")
    if prog is None:
        q = FX.installment(cat, price, body.dp, body.term)
        return {"program": "installment", **q}
    obj = body.object or ("ready" if stage == "ready" else "ddu")
    try:
        return FX.quote(prog, price * 1e6, body.dp, body.term, income=body.income, object=obj, variant=body.variant,
                        op=body.op, social=body.social, deposit=body.deposit, finish=body.finish)
    except (StopIteration, KeyError, ValueError, TypeError):
        raise validation("Программа не поддерживает такие параметры расчёта")


@api.get("/finishes")
def get_finishes():
    return FINISHES_RAW


@api.get("/env-catalog")
def get_env_catalog():
    return ENV_CATALOG_RAW


@api.get("/layouts")
def get_layouts():
    return LAYOUTS_RAW


@api.get("/complexes")
def list_complexes(db: Session = Depends(get_db)):
    bc = dict(db.execute(select(Building.complex_id, func.count()).group_by(Building.complex_id)).all())
    uc = {r[0]: (r[1], r[2]) for r in db.execute(
        select(Unit.complex_id, func.count(), func.count().filter(Unit.status == "free")).group_by(Unit.complex_id))}
    return [{"id": c.id, "name": c.name, "district": c.district, "geo": c.geo, "buildingCount": bc.get(c.id, 0), "unitCount": uc.get(c.id, (0, 0))[0],
             "freeCount": uc.get(c.id, (0, 0))[1]} for c in db.scalars(select(Complex).order_by(Complex.name, Complex.id))]  # контракт 1.1: устойчивый порядок


@api.post("/complexes", status_code=201)
def create_complex(body: ComplexIn, u=Depends(editor_user), db: Session = Depends(get_db)):
    c = Complex(id=uid("c"), name=body.name, district=body.district, geo=body.geo.model_dump(exclude_none=True) if body.geo else None,
                finance=clean_complex_finance(get_catalog(db), body.finance), updated_at=now())
    db.add(c)
    audit(db, u, "create", "complex", c.id, c.id)
    db.commit()
    return ser_complex(db, c)


def do_import(db, user, data: ImportIn):
    result = []
    cat = get_catalog(db)
    for ic in data.complexes:
        c = Complex(id=uid("c"), name=ic.name, district=ic.district, geo=ic.geo.model_dump(exclude_none=True) if ic.geo else None,
                    finance=clean_complex_finance(cat, ic.finance), updated_at=now())
        db.add(c)
        db.flush()
        bmap, raw_b = {}, []
        for raw in ic.buildings:
            try:
                bi = BuildingIn.model_validate(raw)
            except ValidationError as e:
                raise validation("Некорректный корпус в импорте", json.loads(e.json()))
            b = Building(id=uid("b"), complex_id=c.id)
            apply_building(b, normalize_building(bi.model_dump()))
            db.add(b)
            bmap[raw.get("id")] = b
        for raw in ic.env:
            try:
                ei = EnvIn.model_validate(raw)
            except ValidationError as e:
                raise validation("Некорректный объект района в импорте", json.loads(e.json()))
            db.add(EnvObject(id=uid("e"), complex_id=c.id, type=ei.type, name=ei.name, x=ei.x, z=ei.z, rot=ei.rot,
                             css=ei.css, custom_css=ei.customCss, model=ei.model, w=ei.w, d=ei.d, floors=ei.floors))
        rows, file_units = [], {}
        for raw in ic.units:
            try:
                iu = ImportUnit.model_validate(raw)
            except ValidationError as e:
                raise validation("Некорректный объект в импорте", json.loads(e.json()))
            b = bmap.get(iu.buildingId)
            if b is None:
                raise validation(f"Объект {iu.number}: неизвестный корпус {iu.buildingId}")
            if iu.mortgageOverride is not None and not set(iu.mortgageOverride) <= PROGRAM_IDS:
                raise validation(f"Объект {iu.number}: неизвестная программа ипотеки")
            check_quotas(cat, iu.quotas)
            qs = list(dict.fromkeys(iu.quotas))
            if b.layout or PK.is_generated(bdict(b)):  # места и квартиры генерирует сервер; из файла берутся только правки
                file_units.setdefault(b.id, {})[iu.number] = dict(
                    status=iu.status, price=iu.price, purpose=iu.purpose, mortgage_override=iu.mortgageOverride, quotas=qs)
                continue
            rows.append(dict(id=uid("u"), complex_id=c.id, building_id=b.id, category=iu.category, number=iu.number,
                             floor=iu.floor, idx=iu.idx, rooms=iu.rooms, area=iu.area, price=iu.price, status=iu.status,
                             view=iu.view, purpose=iu.purpose, mortgage_override=iu.mortgageOverride, quotas=qs, section=None, side=None, corner=False,
                             facade=None, plan=None, depth=None, spot_type=None, near_lift=None))
        db.flush()
        res = [bdict(b) for b in bmap.values() if b.kind == "residential"]
        for b in bmap.values():
            finalize_parking(db, b, res)
        for b in bmap.values():
            if b.layout or PK.is_generated(bdict(b)):
                for r in wanted_rows(b, res):
                    r.update(file_units.get(b.id, {}).get(r["number"], {}))
                    rows.append(dict(r, id=uid("u"), complex_id=c.id, building_id=b.id))
        if rows:
            db.execute(insert(Unit), rows)
        renumber(db, c.id)
        audit(db, user, "import", "complex", c.id, c.id)
        result.append(c)
    db.commit()
    return result


@api.post("/complexes/import", status_code=201)
def import_complex(body: ImportIn, u=Depends(editor_user), db: Session = Depends(get_db)):
    cs = do_import(db, u, body)
    return ser_complex(db, cs[0])


@api.get("/complexes/{cid}")
def get_complex(cid: str, db: Session = Depends(get_db)):
    return ser_complex(db, load_complex(db, cid))


@api.put("/complexes/{cid}")
def put_complex(cid: str, body: ComplexIn, u=Depends(editor_user), db: Session = Depends(get_db)):
    c = load_complex(db, cid)
    c.name, c.updated_at = body.name, now()
    if "district" in body.model_fields_set:  # не передан — не меняется; null — снимает район
        c.district = body.district
    if "geo" in body.model_fields_set:
        c.geo = body.geo.model_dump(exclude_none=True) if body.geo else None
    if "finance" in body.model_fields_set:
        c.finance = clean_complex_finance(get_catalog(db), body.finance)
    audit(db, u, "update", "complex", cid, cid)
    db.commit()
    return ser_complex(db, c)


@api.delete("/complexes/{cid}", status_code=204)
def delete_complex(cid: str, u=Depends(admin_user), db: Session = Depends(get_db)):
    c = load_complex(db, cid)
    db.delete(c)  # каскад на уровне БД
    audit(db, u, "delete", "complex", cid, cid)
    db.commit()
    shutil.rmtree(ASSETS_DIR / cid, ignore_errors=True)


def export_of(db, c: Complex):
    bs = buildings_of(db, c.id)
    us = db.execute(select(Unit).join(Building, Building.id == Unit.building_id).where(Unit.complex_id == c.id)
                    .order_by(Building.seq, Unit.floor, Unit.idx, Unit.id)).scalars().all()
    bm = {b.id: fin_of(b) for b in bs}
    fc = fin_ctx(db, c.id, c)
    return {"id": c.id, "name": c.name, "district": c.district, "geo": c.geo, "finance": c.finance, "buildings": [ser_building(b) for b in bs],
            "units": [ser_unit(x, bm[x.building_id], fc) for x in us],
            "env": [ser_env(e) for e in env_of(db, c.id)]}


@api.get("/complexes/{cid}/export")
def export_complex(cid: str, u=Depends(editor_user), db: Session = Depends(get_db)):
    return {"v": 3, "activeId": cid, "complexes": [export_of(db, load_complex(db, cid))]}


# ----- корпуса -----
@api.post("/complexes/{cid}/buildings", status_code=201)
def create_building(cid: str, body: BuildingIn, u=Depends(editor_user), db: Session = Depends(get_db)):
    load_complex(db, cid)
    b = Building(id=uid("b"), complex_id=cid)
    apply_building(b, normalize_building(body.model_dump()))
    db.add(b)
    db.flush()
    finalize_parking(db, b)
    regen_units(db, b)
    renumber(db, cid)
    touch(db, cid)
    audit(db, u, "create", "building", b.id, cid)
    db.commit()
    return ser_building(b)


@api.put("/buildings/{bid}")
def update_building(bid: str, body: BuildingIn, u=Depends(editor_user), db: Session = Depends(get_db)):
    b = db.get(Building, bid)
    if not b:
        raise not_found("Корпус")
    cur = {"name": b.name, "code": b.code, "kind": b.kind, "frame": b.frame, "material": b.material, "color": b.color,
           "floors": b.floors, "perFloor": b.per_floor, "layout": b.layout, "sections": b.sections,
           "sectionFloors": b.section_floors, "x": b.x, "z": b.z, "rot": b.rot, "ptype": b.ptype, "model": b.model, "w": b.w, "d": b.d, "rampSide": b.ramp_side,
           "rampAt": b.ramp_at, "finishes": b.finishes, "groundMaterial": b.ground_material, "finishMix": b.finish_mix,
           "storageBays": b.storage_bays, "phase": b.phase, "line": b.line, "joints": b.joints, "views": b.views or [], "terraces": b.terraces or []}
    before = (b.finishes, b.finish_mix)
    merged = {**cur, **{k: v for k, v in body.model_dump().items() if k in body.model_fields_set}}
    if "layout" in body.model_fields_set and "sectionFloors" not in body.model_fields_set and body.sectionFloors is None:
        merged["sectionFloors"] = None
    if merged["views"] is None:
        merged["views"] = []
    if merged["terraces"] is None:
        merged["terraces"] = []
    merged["terracesStrict"] = merged["terraces"] != cur["terraces"]  # прежний список при новой этажности — лишнее снимаем
    if "finishes" not in body.model_fields_set and merged["kind"] != "residential":
        merged["finishes"] = None
    apply_building(b, normalize_building(merged))
    db.flush()
    finalize_parking(db, b)
    was, now_ = TER.kinds_of(cur), TER.kinds_of({"terraces": b.terraces})
    changed = {f"{b.code}-{k}" for k in was.keys() | now_.keys() if was.get(k) != now_.get(k)}
    if cur["joints"] != b.joints:  # v1.15: другой состав крайних секций — цены корпуса заново
        changed |= {x.number for x in db.scalars(select(Unit).where(Unit.building_id == b.id))}
    if cur["line"] != b.line:  # v1.12: другая линия — цены коммерции заново
        changed |= {x.number for x in db.scalars(select(Unit).where(Unit.building_id == b.id, Unit.category == "commercial"))}
    regen_units(db, b, reset_price=before != (b.finishes, b.finish_mix), reset_numbers=changed)
    renumber(db, b.complex_id)
    touch(db, b.complex_id)
    audit(db, u, "update", "building", bid, b.complex_id)
    db.commit()
    return ser_building(b)


@api.delete("/buildings/{bid}", status_code=204)
def delete_building(bid: str, u=Depends(editor_user), db: Session = Depends(get_db)):
    b = db.get(Building, bid)
    if not b:
        raise not_found("Корпус")
    db.delete(b)
    db.flush()
    renumber(db, b.complex_id)
    touch(db, b.complex_id)
    audit(db, u, "delete", "building", bid, b.complex_id)
    db.commit()


# ----- объекты -----
def parse_rooms(s):
    try:
        return [int(x) for x in s.split(",") if x.strip() != ""]
    except ValueError:
        raise validation("rooms: ожидается список целых через запятую")


@api.get("/complexes/{cid}/units")
def list_units(cid: str, category: Category | None = None, status: Status | None = None, buildingId: str | None = None,
               rooms: str | None = None, floorMin: int | None = None, floorMax: int | None = None,
               priceMin: float | None = None, priceMax: float | None = None, areaMin: float | None = None,
               areaMax: float | None = None, mortgage: str | None = None, no: int | None = Query(None, ge=1),
               terrace: str | None = Query(None, pattern=r"^(any|garden|setback|roof|cantilever)(,(any|garden|setback|roof|cantilever))*$"),
               finish: str | None = None, kitchen: Literal["studio", "separate"] | None = None, liquid: bool | None = None,
               line: str | None = Query(None, pattern=r"^(first|alley|inner|yard)(,(first|alley|inner|yard))*$"),
               views: str | None = Query(None, pattern=r"^(mountains|lake|landmark|city|park)(,(mountains|lake|landmark|city|park))*$"),
               plan: str | None = Query(None, pattern=r"^(through|corner|single)(,(through|corner|single))*$"), program: str | None = None,
               method: PayMethod | None = None, limit: int = Query(100, ge=1, le=500),
               offset: int = Query(0, ge=0), db: Session = Depends(get_db)):
    load_complex(db, cid)
    w = [Unit.complex_id == cid]
    for col, v in ((Unit.category, category), (Unit.status, status), (Unit.building_id, buildingId)):
        if v is not None:
            w.append(col == v)
    if rooms is not None:  # v1.4: фильтр по комнатам — только квартиры
        w.append(Unit.rooms.in_(parse_rooms(rooms)))
        w.append(Unit.category == 'apartment')
    for col, lo, hi in ((Unit.floor, floorMin, floorMax), (Unit.price, priceMin, priceMax), (Unit.area, areaMin, areaMax)):
        if lo is not None:
            w.append(col >= lo)
        if hi is not None:
            w.append(col <= hi)
    if mortgage is not None:
        w.append(mortgage_sql(mortgage))
    if no is not None:
        w.append(Unit.no == no)
    if terrace is not None:  # v1.11: номера квартир с террасами — из Building.terraces
        keys = [f"{b.code}-{t['unit']}" for b in buildings_of(db, cid) for t in (b.terraces or []) if {"any", t["kind"]} & set(terrace.split(","))]
        w += [Unit.category == "apartment", Unit.number.in_(keys)]
    if plan is not None:
        by = {"through": Unit.side == "through", "corner": Unit.corner.is_(True),
              "single": and_(Unit.side.in_(("front", "back", "start", "end")), Unit.corner.is_(False))}
        w += [Unit.category == "apartment", or_(*[by[p] for p in set(plan.split(","))])]
    fset = set(finish.split(",")) if finish is not None else None
    if fset is not None and not fset <= set(FIN.IDS):
        raise validation(f"Неизвестная отделка: {finish}")
    fc = fin_ctx(db, cid)
    if program is not None and program not in catalog_ids(fc["cat"])[0]:
        raise validation(f"Неизвестная программа: {program}")
    q = select(Unit).join(Building, Building.id == Unit.building_id).where(*w).order_by(Building.seq, Unit.floor, Unit.idx, Unit.id)
    bm = {b.id: fin_of(b) for b in buildings_of(db, cid)}
    market = kitchen is not None or line is not None or liquid is not None or views is not None  # v1.12: вычисляемые поля
    if program is not None or method is not None or fset is not None or market:  # financing вычисляемое — фильтруем в Python
        rows = []
        for x in db.scalars(q):
            if fset is not None and not fset & set(FIN.finish_prices({"category": x.category, "price": x.price, "area": x.area, "floor": x.floor, "idx": x.idx}, bm[x.building_id]) or ()):
                continue
            if market:
                m = unit_market(x, bm[x.building_id])
                if (kitchen is not None and m["kitchen"] != kitchen) or (line is not None and m["line"] not in line.split(",")) or (liquid is not None and m["liquid"] != liquid) or (views is not None and not set(m["views"]) & set(views.split(","))):
                    continue
            f = unit_financing(fc, x)
            if (program is None or program in f["programs"]) and (method is None or method in f["methods"]):
                rows.append(x)
        total, page = len(rows), rows[offset:offset + limit]
    else:
        total = db.scalar(select(func.count()).select_from(Unit).where(*w))
        page = db.scalars(q.limit(limit).offset(offset)).all()
    return {"items": [ser_unit(x, bm[x.building_id], fc) for x in page], "total": total, "limit": limit, "offset": offset}


@api.get("/units/{unit_id}")
def get_unit(unit_id: str, db: Session = Depends(get_db)):
    x = db.get(Unit, unit_id)
    if not x:
        raise not_found("Объект")
    return ser_unit(x, fin_of(db.get(Building, x.building_id)), fin_ctx(db, x.complex_id))


@api.put("/units/{unit_id}")
def put_unit(unit_id: str, body: UnitPatch, u=Depends(editor_user), db: Session = Depends(get_db)):
    x = db.get(Unit, unit_id)
    if not x:
        raise not_found("Объект")
    for k in body.model_fields_set:
        v = getattr(body, k)
        if k in ("status", "price", "area", "rooms") and v is None:
            raise validation(f"{k} не может быть null")
        if k == "mortgageOverride":
            if v is not None and not set(v) <= PROGRAM_IDS:
                raise validation("Неизвестная программа ипотеки")
            x.mortgage_override = v
        elif k == "quotas":
            if v is None:
                raise validation("quotas не может быть null")
            check_quotas(get_catalog(db), v)
            x.quotas = list(dict.fromkeys(v))
        else:
            setattr(x, k, v)
    touch(db, x.complex_id)
    audit(db, u, "update", "unit", unit_id, x.complex_id)
    db.commit()
    return ser_unit(x, fin_of(db.get(Building, x.building_id)), fin_ctx(db, x.complex_id))


# ----- район -----
@api.post("/complexes/{cid}/env", status_code=201)
def create_env(cid: str, body: EnvIn, u=Depends(editor_user), db: Session = Depends(get_db)):
    load_complex(db, cid)
    e = EnvObject(id=uid("e"), complex_id=cid, type=body.type, name=body.name, x=body.x, z=body.z, rot=body.rot,
                  css=body.css, custom_css=body.customCss, model=body.model, w=body.w, d=body.d, floors=body.floors)
    db.add(e)
    touch(db, cid)
    audit(db, u, "create", "env", e.id, cid)
    db.commit()
    return ser_env(e)


@api.put("/env/{eid}")
def update_env(eid: str, body: EnvIn, u=Depends(editor_user), db: Session = Depends(get_db)):
    e = db.get(EnvObject, eid)
    if not e:
        raise not_found("Объект района")
    e.type, e.name, e.x, e.z, e.rot = body.type, body.name, body.x, body.z, body.rot
    e.css, e.custom_css, e.model = body.css, body.customCss, body.model
    e.w, e.d, e.floors = body.w, body.d, body.floors
    touch(db, e.complex_id)
    audit(db, u, "update", "env", eid, e.complex_id)
    db.commit()
    return ser_env(e)


@api.delete("/env/{eid}", status_code=204)
def delete_env(eid: str, u=Depends(editor_user), db: Session = Depends(get_db)):
    e = db.get(EnvObject, eid)
    if not e:
        raise not_found("Объект района")
    db.delete(e)
    touch(db, e.complex_id)
    audit(db, u, "delete", "env", eid, e.complex_id)
    db.commit()


# ----- заявки -----
@api.post("/leads", status_code=201)
def create_lead(body: LeadIn, request: Request, db: Session = Depends(get_db)):
    ip = request.client.host if request.client else "?"
    t = time.monotonic()
    with _hits_lock:
        q = _hits[ip]
        while q and q[0] < t - LEADS_WINDOW:
            q.popleft()
        if len(q) >= LEADS_LIMIT:
            raise ApiError(429, "rate_limited", "Слишком много заявок, попробуйте позже",
                           headers={"Retry-After": str(LEADS_WINDOW)})
        q.append(t)
    if body.finish is not None and body.finish not in FIN.IDS:
        raise validation(f"Неизвестная отделка: {body.finish}")
    x = db.get(Unit, body.unitId)
    if not x:
        raise not_found("Объект")
    l = Lead(id=uid("l"), complex_id=x.complex_id, unit_id=x.id, name=body.name, phone=body.phone, comment=body.comment, finish=body.finish,
             finance=body.finance.model_dump() if body.finance else None)
    db.add(l)
    db.flush()
    audit(db, "anonymous", "create", "lead", l.id, x.complex_id)
    db.commit()
    db.refresh(l)
    return ser_lead(l, x.label)


@api.get("/leads")
def list_leads(complexId: str | None = None, u=Depends(editor_user), db: Session = Depends(get_db)):
    q = select(Lead).order_by(Lead.created_at.desc())
    if complexId:
        q = q.where(Lead.complex_id == complexId)
    ls = db.scalars(q).all()
    lb = dict(db.execute(select(Unit.id, Unit.label).where(Unit.id.in_([l.unit_id for l in ls]))).all()) if ls else {}
    return [ser_lead(l, lb.get(l.unit_id)) for l in ls]


# ----- файлы -----
ASSET_RULES = {"render": ({".png", ".jpg", ".jpeg", ".webp"}, 50), "pano": ({".png", ".jpg", ".jpeg", ".webp"}, 50),
               "model": ({".glb"}, 100), "css": ({".css"}, 1)}
MIME = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".glb": "model/gltf-binary", ".css": "text/css", ".json": "application/json"}


@api.get("/complexes/{cid}/assets")
def list_assets(cid: str, kind: AssetKind | None = None, db: Session = Depends(get_db)):
    load_complex(db, cid)
    q = select(Asset).where(Asset.complex_id == cid).order_by(Asset.filename)
    if kind:
        q = q.where(Asset.kind == kind)
    return [ser_asset(a) for a in db.scalars(q)]


@api.post("/complexes/{cid}/assets", status_code=201)
def upload_asset(cid: str, kind: AssetKind = Form(), file: UploadFile = File(), u=Depends(editor_user), db: Session = Depends(get_db)):
    load_complex(db, cid)
    name = os.path.basename((file.filename or "").replace("\\", "/"))
    ext = pathlib.Path(name).suffix.lower()
    exts, mb = ASSET_RULES[kind]
    if ext not in exts:
        raise ApiError(415, "unsupported_media", f"Для kind={kind} допустимы: {', '.join(sorted(exts))}")
    data = file.file.read(mb * 1024 * 1024 + 1)
    if len(data) > mb * 1024 * 1024:
        raise ApiError(413, "too_large", f"Файл больше {mb} МБ")
    if ext == ".glb" and data[:4] != b"glTF":
        raise ApiError(415, "unsupported_media", "Файл не является GLB")
    aid = uid("a")
    rel = f"{cid}/{aid}{ext}"
    p = ASSETS_DIR / rel
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_bytes(data)
    a = Asset(id=aid, complex_id=cid, kind=kind, filename=re.sub(r"[^\w.\- ]", "_", name)[:255], path=rel, size=len(data))
    db.add(a)
    audit(db, u, "create", "asset", aid, cid)
    db.commit()
    return ser_asset(a)


def asset_file(asset_id: str, db: Session = Depends(get_db)):
    a = db.get(Asset, asset_id)
    p = ASSETS_DIR / a.path if a else None
    if not a or not p.is_file():
        raise not_found("Файл")
    return FileResponse(p, media_type=MIME.get(p.suffix, "application/octet-stream"), headers={"X-Content-Type-Options": "nosniff"})


api.add_api_route("/assets/{asset_id}/file", asset_file, methods=["GET"])
app.add_api_route("/assets/{asset_id}/file", asset_file, methods=["GET"], include_in_schema=False)


@api.delete("/assets/{asset_id}", status_code=204)
def delete_asset(asset_id: str, u=Depends(editor_user), db: Session = Depends(get_db)):
    a = db.get(Asset, asset_id)
    if not a:
        raise not_found("Файл")
    (ASSETS_DIR / a.path).unlink(missing_ok=True)
    db.delete(a)
    audit(db, u, "delete", "asset", asset_id, a.complex_id)
    db.commit()


# ----- рендер -----
@api.post("/complexes/{cid}/render-jobs", status_code=202)
def create_render_job(cid: str, body: RenderIn, request: Request, u=Depends(editor_user), db: Session = Depends(get_db)):
    c = load_complex(db, cid)
    if not RENDERER_URL:
        raise ApiError(501, "unsupported", "Серверный рендер не настроен: не задана переменная RENDERER_URL")
    ser = ser_complex(db, c)
    job = RenderJob(id=uid("rj"), complex_id=cid, kind=body.kind, quality=body.quality, state="queued", progress=0.0,
                    geometry_hash=ser["geometryHash"], base_url=public_base(request), snapshot=export_of(db, c))
    db.add(job)
    audit(db, u, "create", "render-job", job.id, cid)
    db.commit()
    renderer.wake.set()
    return ser_job(job)


@api.get("/complexes/{cid}/render-jobs")
def list_render_jobs(cid: str, db: Session = Depends(get_db)):
    load_complex(db, cid)
    q = select(RenderJob).where(RenderJob.complex_id == cid).order_by(RenderJob.created_at.desc(), RenderJob.id.desc())
    return [ser_job(j) for j in db.scalars(q)]


@api.get("/render-jobs/{job_id}")
def get_render_job(job_id: str, u=Depends(editor_user), db: Session = Depends(get_db)):
    j = db.get(RenderJob, job_id)
    if not j:
        raise not_found("Задача")
    return ser_job(j)


# ----- аудит -----
@api.get("/audit")
def get_audit(complexId: str | None = None, limit: int = Query(100, ge=1, le=500), u=Depends(admin_user), db: Session = Depends(get_db)):
    q = select(Audit).order_by(Audit.seq.desc()).limit(limit)
    if complexId:
        q = q.where(Audit.complex_id == complexId)
    return [{"id": a.id, "at": a.at.isoformat(), "user": a.user, "action": a.action, "entity": a.entity,
             "entityId": a.entity_id, "complexId": a.complex_id} for a in db.scalars(q)]


app.include_router(api, prefix="/api/v1")
app.add_middleware(TrustedProxyMiddleware, trusted=FORWARDED_ALLOW_IPS)
renderer = Orchestrator(SessionLocal, ASSETS_DIR, RENDERER_URL)
DUMMY_HASH = ph.hash("dummy")


# ---------- старт: миграции, пользователи, демо ----------
@app.on_event("startup")
def startup():
    cfg = Config(str(HERE / "alembic.ini"))
    cfg.set_main_option("script_location", str(HERE / "migrations"))
    command.upgrade(cfg, "head")
    ASSETS_DIR.mkdir(parents=True, exist_ok=True)
    with SessionLocal() as db:
        for env, em, pw, role in (("ADMIN", "admin@example.com", "admin12345", "admin"), ("EDITOR", "editor@example.com", "editor12345", "editor")):
            email = os.environ.get(f"ZHK_{env}_EMAIL", em)
            if not db.scalar(select(User).where(User.email == email)):
                db.add(User(id=uid("usr"), email=email, role=role, password_hash=ph.hash(os.environ.get(f"ZHK_{env}_PASSWORD", pw))))
        if not db.get(FinanceCatalogRow, 1):
            db.add(FinanceCatalogRow(id=1, data=json.loads(FINANCE_FILE.read_text(encoding="utf8"))))
        db.commit()
        for cid in db.scalars(select(Unit.complex_id).where(Unit.label.is_(None)).distinct()).all():  # v1.10: заполнить старые ЖК
            renumber(db, cid)
        db.commit()
        seed = pathlib.Path(os.environ.get("SEED_PATH") or CONTRACT / "seed" / "showcase.json")
        empty = not db.scalar(select(func.count()).select_from(Complex))
        if seed.is_file() and (empty or os.environ.get("SEED_SYNC", "1") != "0"):
            # пустая база — весь сид; иначе (SEED_SYNC, по умолчанию включено) — только ЖК сида, которых нет в базе по названию:
            # так новые ЖК витрины появляются в списке после обновления, а существующие данные не трогаются
            data = json.loads(seed.read_text(encoding="utf8"))
            have = set(db.scalars(select(Complex.name)))
            missing = [c for c in data.get("complexes", []) if c.get("name") not in have]
            if missing:
                do_import(db, "system", ImportIn.model_validate({**data, "complexes": missing}))
    renderer.start()


@app.on_event("shutdown")
def shutdown():
    renderer.shutdown()


# ---------- статика: прототип (/proto), новый фронт (/app), 3D-модели (/static/models) ----------
from fastapi.staticfiles import StaticFiles
from fastapi.responses import RedirectResponse

REPO = pathlib.Path(os.environ.get("ZHK_REPO_ROOT", HERE.parent.parent)).resolve()
PROTO_DIR = pathlib.Path(os.environ.get("PROTO_DIR", os.environ.get("FRONTEND_DIR", REPO / "frontend-proto"))).resolve()
WEB_DIST = pathlib.Path(os.environ.get("WEB_DIST_DIR", REPO / "web" / "dist")).resolve()
MODELS_DIR = pathlib.Path(os.environ.get("MODELS_DIR", REPO / "assets" / "models")).resolve()

TEXTURES_DIR = pathlib.Path(os.environ.get("TEXTURES_DIR", REPO / "assets" / "textures")).resolve()
if TEXTURES_DIR.is_dir():
    app.mount("/static/textures", StaticFiles(directory=TEXTURES_DIR), name="textures")
if MODELS_DIR.is_dir():
    app.mount("/static/models", StaticFiles(directory=MODELS_DIR), name="models")
if PROTO_DIR.is_dir():
    app.mount("/proto", StaticFiles(directory=PROTO_DIR, html=True), name="proto")


@app.get("/app", include_in_schema=False)
def web_app_root():
    return RedirectResponse("/app/")


@app.get("/app/{path:path}", include_in_schema=False)
def web_app(path: str = ""):
    index = WEB_DIST / "index.html"
    if not index.is_file():
        raise HTTPException(404, "Фронтенд не собран (web/dist)")
    f = (WEB_DIST / path).resolve()
    if path and f.is_file() and WEB_DIST in f.parents:
        headers = {"Cache-Control": "public, max-age=31536000, immutable"} if "/assets/" in f"/{path}" else None
        return FileResponse(f, headers=headers)
    return FileResponse(index, headers={"Cache-Control": "no-cache"})  # SPA: маршруты клиента


@app.get("/", include_in_schema=False)
def site_root():
    return RedirectResponse("/app/" if (WEB_DIST / "index.html").is_file() else "/proto/")
