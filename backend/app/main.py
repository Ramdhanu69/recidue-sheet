from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.data_loader import CRITERIA_META, load_pathways_data, load_presets_data
from app.models import HealthOut, PathwayInfo, PathwaysOut, PresetOut

app = FastAPI(title="EVS Industrial Sludge Decision-Support API")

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
