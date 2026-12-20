from fastapi import FastAPI, Response
from fastapi.middleware.cors import CORSMiddleware

from app.data_loader import CRITERIA_META, load_pathways_data, load_presets_data
from app.engine import evaluate
from app.engine.sensitivity import sensitivity
from app.export_xlsx import export_xlsx_bytes
from app.models import (
    EvaluateRequest,
    EvaluateResponse,
    HealthOut,
    PathwayInfo,
    PathwaysOut,
    PresetOut,
    SensitivityResponse,
)

app = FastAPI(title="EVS Industrial Sludge Decision-Support API")

_XLSX_MEDIA_TYPE = (
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health", response_model=HealthOut)
def health() -> HealthOut:
    return HealthOut(status="ok")


@app.get("/api/presets", response_model=list[PresetOut])
def presets() -> list[PresetOut]:
    return [PresetOut.model_validate(item) for item in load_presets_data()]


@app.get("/api/pathways", response_model=PathwaysOut)
def pathways() -> PathwaysOut:
    data = load_pathways_data()
    return PathwaysOut(
        pathways=[
            PathwayInfo(
                id=p["id"],
                label=p["label"],
                description=p["description"],
                haul=p["haul"],
            )
            for p in data["pathways"]
        ],
        criteria=CRITERIA_META,
        default_weights=data["default_weights"],
    )


@app.post("/api/evaluate", response_model=EvaluateResponse)
def evaluate_route(req: EvaluateRequest) -> EvaluateResponse:
    result = evaluate(req.profile, req.weights, req.method, load_pathways_data())
    return EvaluateResponse.model_validate(result)


@app.post("/api/sensitivity", response_model=SensitivityResponse)
def sensitivity_route(req: EvaluateRequest) -> SensitivityResponse:
    result = sensitivity(req.profile, req.weights, req.method, load_pathways_data())
    return SensitivityResponse.model_validate(result)


@app.post("/api/export/xlsx")
def export_xlsx_route(req: EvaluateRequest) -> Response:
    content = export_xlsx_bytes(
        req.profile, req.weights, req.method, load_pathways_data()
    )
    return Response(
        content=content,
        media_type=_XLSX_MEDIA_TYPE,
        headers={"Content-Disposition": "attachment; filename=sludge-model.xlsx"},
    )
