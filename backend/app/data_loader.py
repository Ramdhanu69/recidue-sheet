import json
from functools import lru_cache
from pathlib import Path
from typing import Any

DATA_DIR = Path(__file__).resolve().parent / "data"

CRITERIA_META: list[dict[str, str]] = [
    {
        "id": "cost_total_inr_yr",
        "label": "Total annual cost",
        "direction": "min",
        "unit": "INR/yr",
    },
    {
        "id": "net_ghg_tco2e_yr",
        "label": "Net GHG emissions",
        "direction": "min",
        "unit": "tCO2e/yr (negative = net saving)",
    },
    {
        "id": "residue_t_yr",
        "label": "Residue to landfill",
        "direction": "min",
        "unit": "t/yr to landfill",
    },
    {
        "id": "env_risk",
        "label": "Environmental risk",
        "direction": "min",
        "unit": "score 1-5",
    },
    {
        "id": "recovery",
        "label": "Resource recovery",
        "direction": "max",
        "unit": "score 1-5",
    },
    {
        "id": "compliance",
        "label": "Regulatory compliance",
        "direction": "max",
        "unit": "score 1-5",
    },
    {
        "id": "maturity",
        "label": "Technology maturity",
        "direction": "max",
        "unit": "score 1-5",
    },
    {
        "id": "risk",
        "label": "Operational risk",
        "direction": "min",
        "unit": "score 1-5",
    },
]


@lru_cache(maxsize=1)
def load_pathways_data() -> dict[str, Any]:
    with (DATA_DIR / "pathways.json").open(encoding="utf-8") as f:
        return json.load(f)


@lru_cache(maxsize=1)
def load_presets_data() -> list[dict[str, Any]]:
    with (DATA_DIR / "presets.json").open(encoding="utf-8") as f:
        return json.load(f)
