from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

Industry = Literal["textile", "tannery", "electroplating", "food", "pharma", "other"]
Method = Literal["wsm", "topsis"]
HaulType = Literal["common", "local"]
Direction = Literal["min", "max"]


class Metals(BaseModel):
    cr: float = Field(ge=0)
    ni: float = Field(ge=0)
    zn: float = Field(ge=0)
    cu: float = Field(ge=0)
    pb: float = Field(ge=0)
    cd: float = Field(ge=0)


class Profile(BaseModel):
    name: str
    industry: Industry
    quantity_tpa: float = Field(gt=0)
    moisture_pct: float = Field(ge=0, le=99)
    organic_pct: float = Field(ge=0, le=100)
    cv_dry_kcal_kg: float = Field(ge=0)
    metals_mg_kg: Metals
    hazardous: bool
    haul_distance_km: float = Field(default=100.0, ge=0)
    local_distance_km: float = Field(default=20.0, ge=0)


class HealthOut(BaseModel):
    status: Literal["ok"] = "ok"


class PresetOut(BaseModel):
    id: str
    label: str
    description: str
    profile: Profile


class PathwayInfo(BaseModel):
    id: str
    label: str
    description: str
    haul: HaulType


class CriterionInfo(BaseModel):
    id: str
    label: str
    direction: Direction
    unit: str


class PathwaysOut(BaseModel):
    pathways: list[PathwayInfo]
    criteria: list[CriterionInfo]
    default_weights: dict[str, float]


class EvaluateRequest(BaseModel):
    profile: Profile
    weights: dict[str, float] | None = None
    method: Method = "wsm"


class SummaryOut(BaseModel):
    wet_t: float
    dry_t: float
    inert_frac: float


class MassBalanceOut(BaseModel):
    wet_t: float
    dry_t: float
    final_moisture_pct: float
    received_t: float
    water_removed_t: float
    residue_t_yr: float
    energy_mwh_yr: float


class CostOut(BaseModel):
    pretreat: float
    processing: float
    haul: float
    revenue: float
    total: float
    per_wet_t: float


class RankingEntry(BaseModel):
    rank: int
    pathway: str
    label: str
    score: float
    score_wsm: float
    score_topsis: float
    criteria: dict[str, float]
    normalised: dict[str, float]
    mass_balance: MassBalanceOut
    cost: CostOut
    notes: list[str]


class RejectedEntry(BaseModel):
    pathway: str
    label: str
    gate: str
    reason: str


class EvaluateResponse(BaseModel):
    method: Method
    winner: str
    weights: dict[str, float]
    summary: SummaryOut
    ranking: list[RankingEntry]
    rejected: list[RejectedEntry]


class SweepPoint(BaseModel):
    t: float
    winner: str
    order: list[str]


class FlipEvent(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    criterion: str
    t: float
    from_: str = Field(alias="from")
    to: str


class RobustnessOut(BaseModel):
    n: int
    seed: int
    share_first: dict[str, float]
    mean_rank: dict[str, float]


class SensitivityResponse(BaseModel):
    sweeps: dict[str, list[SweepPoint]]
    flips: list[FlipEvent]
    robustness: RobustnessOut
