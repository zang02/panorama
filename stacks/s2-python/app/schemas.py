from typing import Annotated, Literal
from pydantic import BaseModel, ConfigDict, Field

Status = Literal["free", "reserved", "sold"]
Category = Literal["apartment", "commercial", "parking", "storage"]
EnvType = Literal["hospital", "clinic", "school", "kindergarten", "shop", "house", "stop", "park", "lake_park", "alley", "sports", "courtyard", "guard", "gate", "fence", "driveway", "playground", "installation", "ev_charger", "amphitheater", "bbq", "lounge", "lane", "promenade", "guest_parking"]
AssetKind = Literal["render", "model", "pano", "css"]


class LoginIn(BaseModel):
    email: str
    password: str


District = Annotated[str, Field(max_length=40, pattern=r"^[a-z0-9][a-z0-9-]*$")] | None


class Geo(BaseModel):
    model_config = ConfigDict(extra="forbid")
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)
    northDeg: float = Field(ge=0, lt=360)
    mountainsDeg: float | None = Field(None, ge=0, lt=360)  # v1.13
    utcOffset: float = Field(ge=-12, le=14)


PayMethod = Literal["full", "installment", "tradein", "mortgage"]


class ComplexFinanceIn(BaseModel):
    model_config = ConfigDict(extra="ignore")
    programs: list[str] | None = None
    variants: dict[str, str] | None = None


class ComplexIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    district: District = None
    geo: Geo | None = None
    finance: ComplexFinanceIn | None = None


class TerraceIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    unit: str = Field(min_length=1, max_length=12)
    kind: Literal["garden", "setback", "roof", "cantilever"]


class ViewIn(BaseModel):
    """v1.13: что видно из окон стороны корпуса."""
    model_config = ConfigDict(extra="forbid")
    side: Literal["front", "back", "start", "end"]
    kind: Literal["mountains", "lake", "landmark", "city", "park"]
    floorMin: int = Field(ge=1)
    section: int | None = Field(None, ge=1)


class JointsIn(BaseModel):
    """v1.15: что стоит вплотную у концов корпуса."""
    model_config = ConfigDict(extra="forbid")
    start: Literal["wall", "yard"] | None = None
    end: Literal["wall", "yard"] | None = None


class BuildingIn(BaseModel):
    model_config = ConfigDict(extra="ignore")
    name: str = Field(min_length=1)
    code: str = Field(min_length=1, max_length=3)
    kind: Literal["residential", "parking"]
    frame: Literal["tower", "slab", "terraced", "lshape"] = "slab"
    material: Literal["glass", "clinker", "stone", "brick", "concrete", "acp", "granite", "plaster"] = "glass"
    groundMaterial: Literal["glass", "clinker", "stone", "brick", "concrete", "acp", "granite", "plaster"] | None = None
    finishMix: float | None = Field(None, ge=0, le=1)
    color: int | None = None
    floors: int | None = Field(None, ge=1, le=60)
    perFloor: int | None = Field(None, ge=0, le=2000)  # для сетки 1…60 проверяет normalize_building
    layout: str | None = Field(None, max_length=40, pattern=r"^[a-z0-9][a-z0-9-]*$")
    sections: int = Field(1, ge=1, le=12)
    sectionFloors: list[Annotated[int, Field(ge=1, le=60)]] | None = Field(None, max_length=12)
    x: float = 0
    z: float = 0
    rot: float = 0
    ptype: Literal["above", "underground", "guest"] | None = None
    model: str | None = None
    w: float | None = Field(None, ge=20, le=300)
    d: float | None = Field(None, ge=20, le=300)
    rampSide: Literal["start", "end"] | None = None
    rampAt: float | None = None
    finishes: list[str] | None = Field(None, max_length=3)
    storageBays: int | None = Field(None, ge=0, le=60)
    phase: str | None = Field(None, max_length=8, pattern=r"^[A-Z0-9]+$")
    views: list[ViewIn] | None = Field(None, max_length=100)  # v1.13
    joints: JointsIn | None = None  # v1.15
    line: Literal["first", "alley", "inner"] | None = None  # v1.12
    terraces: list[TerraceIn] | None = Field(None, max_length=500)  # v1.11
    salesStage: Literal["presale", "ddu", "ready"] = "ddu"
    handover: str | None = Field(None, pattern=r"^20[0-9]{2}-Q[1-4]$")



class UnitPatch(BaseModel):
    """Все поля необязательны; применяются только явно переданные (в т.ч. null)."""
    status: Status | None = None
    price: float | None = Field(None, ge=0)
    area: float | None = Field(None, gt=0)
    rooms: int | None = Field(None, ge=0, le=10)
    purpose: str | None = None
    view: str | None = None
    mortgageOverride: list[str] | None = None
    quotas: list[str] | None = None


class EnvIn(BaseModel):
    model_config = ConfigDict(extra="ignore")
    type: EnvType
    name: str = Field(min_length=1)
    x: float
    z: float
    rot: float = 0
    css: str | None = None
    customCss: str | None = Field(None, max_length=8000)
    # v1.1: ключ «набор/модель» из assets/models/<набор>/catalog.json; null — процедурная модель по типу
    model: str | None = Field(None, max_length=120, pattern=r"^[a-z0-9][a-z0-9-]*/[a-z0-9][a-z0-9-]*$")
    w: float | None = Field(None, gt=0, le=1000)  # контракт: 400, но showcase.json содержит 785 (см. отчёт)
    d: float | None = Field(None, gt=0, le=1000)
    floors: int | None = Field(None, ge=1, le=40)


class ImportUnit(BaseModel):
    model_config = ConfigDict(extra="ignore")
    buildingId: str
    category: Category
    number: str = Field(min_length=1)
    floor: int
    idx: int
    rooms: int = Field(0, ge=0, le=10)
    area: float = Field(gt=0)
    price: float = Field(ge=0)
    status: Status = "free"
    view: str | None = None
    purpose: str | None = None
    mortgageOverride: list[str] | None = None
    quotas: list[str] = []


class ImportComplex(BaseModel):
    model_config = ConfigDict(extra="ignore")
    name: str = Field(min_length=1, max_length=120)
    district: District = None
    geo: Geo | None = None
    finance: ComplexFinanceIn | None = None
    buildings: list[dict]
    units: list[dict]
    env: list[dict]


class ImportIn(BaseModel):
    model_config = ConfigDict(extra="ignore")
    v: Literal[3]
    complexes: list[ImportComplex] = Field(min_length=1)


class LeadFinanceIn(BaseModel):
    model_config = ConfigDict(extra="ignore")
    method: PayMethod
    programId: str | None = None
    dp: float | None = Field(None, ge=0, le=1)
    term: int | None = Field(None, ge=1, le=360)
    monthly: int | None = Field(None, ge=0)


class QuoteIn(BaseModel):
    model_config = ConfigDict(extra="ignore")
    programId: str
    unitId: str | None = None
    price: float | None = Field(None, gt=0)
    dp: float = Field(ge=0, le=1)
    term: int = Field(ge=1, le=360)
    income: Literal["confirmed", "unconfirmed"] = "confirmed"
    object: Literal["ddu", "ready"] | None = None
    variant: str = "standard"
    op: float = Field(5, ge=0, le=30)
    social: bool = False
    deposit: int | None = None
    finish: Literal["rough", "whitebox", "turnkey"] | None = None


class LeadIn(BaseModel):
    unitId: str
    name: str = Field(min_length=1, max_length=120)
    phone: str = Field(min_length=5, max_length=30)
    comment: str | None = Field(None, max_length=1000)
    finish: str | None = None
    finance: "LeadFinanceIn | None" = None


class RenderIn(BaseModel):
    kind: Literal["frames", "panos"]
    quality: Literal["preview", "final"] = "preview"


# v1.10: поля нумерации Unit (readOnly, вычисляются сервером по contract/tools/numbering.py при изменении состава помещений)
UNIT_NUMBERING_FIELDS = ("no", "npNo", "label")
