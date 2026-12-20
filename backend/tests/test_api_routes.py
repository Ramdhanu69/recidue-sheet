import math
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.data_loader import CRITERIA_META, load_pathways_data, load_presets_data
from app.engine import evaluate
from app.main import app
from app.models import EvaluateResponse, Profile, SensitivityResponse

client = TestClient(app)


def _preset_profile(preset_id: str) -> dict[str, Any]:
    for item in load_presets_data():
        if item["id"] == preset_id:
            return dict(item["profile"])
    raise KeyError(preset_id)


def test_h5_golden_presets_via_evaluate() -> None:
    food = client.post("/api/evaluate", json={"profile": _preset_profile("food_processing")})
    assert food.status_code == 200
    food_body = EvaluateResponse.model_validate(food.json())
    assert food_body.method == "wsm"
    assert food_body.winner in {"anaerobic_digestion", "composting"}
    assert math.isclose(sum(food_body.weights.values()), 1.0, abs_tol=1e-12)
    assert food_body.ranking[0].pathway == food_body.winner

    textile = client.post("/api/evaluate", json={"profile": _preset_profile("textile_dyeing")})
    assert textile.status_code == 200
    textile_body = EvaluateResponse.model_validate(textile.json())
    assert textile_body.winner == "cement_coprocessing"

    electro = client.post("/api/evaluate", json={"profile": _preset_profile("electroplating")})
    assert electro.status_code == 200
    electro_body = EvaluateResponse.model_validate(electro.json())
    assert len(electro_body.ranking) == 1
    assert electro_body.ranking[0].pathway == "secured_landfill"
    assert electro_body.ranking[0].score == 1.0
    assert electro_body.ranking[0].rank == 1
    all_ids = {p["id"] for p in load_pathways_data()["pathways"]}
    assert {r.pathway for r in electro_body.rejected} == all_ids - {"secured_landfill"}
    assert all(r.reason for r in electro_body.rejected)


def test_evaluate_topsis_and_weights() -> None:
    profile = _preset_profile("textile_dyeing")
    resp = client.post(
        "/api/evaluate",
        json={
            "profile": profile,
            "method": "topsis",
            "weights": {"cost_total_inr_yr": 2.0, "recovery": -5.0},
        },
    )
    assert resp.status_code == 200
    body = EvaluateResponse.model_validate(resp.json())
    assert body.method == "topsis"
    assert body.weights["recovery"] == 0.0
    assert math.isclose(sum(body.weights.values()), 1.0, abs_tol=1e-12)
    assert body.ranking[0].score == body.ranking[0].score_topsis

    expected = evaluate(
        Profile.model_validate(profile),
        {"cost_total_inr_yr": 2.0, "recovery": -5.0},
        "topsis",
        load_pathways_data(),
    )
    assert body.model_dump() == expected


def test_sensitivity_route() -> None:
    payload = {"profile": _preset_profile("food_processing"), "method": "wsm"}
    resp = client.post("/api/sensitivity", json=payload)
    assert resp.status_code == 200
    raw = resp.json()
    SensitivityResponse.model_validate(raw)

    assert set(raw["sweeps"]) == {c["id"] for c in CRITERIA_META}
    assert all(len(points) == 11 for points in raw["sweeps"].values())
    assert raw["robustness"]["n"] == 1000
    assert raw["robustness"]["seed"] == 42
    assert math.isclose(sum(raw["robustness"]["share_first"].values()), 1.0, abs_tol=1e-12)
    for flip in raw["flips"]:
        assert {"criterion", "t", "from", "to"} == set(flip)

    resp_topsis = client.post(
        "/api/sensitivity",
        json={"profile": _preset_profile("textile_dyeing"), "method": "topsis"},
    )
    assert resp_topsis.status_code == 200
    SensitivityResponse.model_validate(resp_topsis.json())


def test_export_xlsx_route_headers_and_content() -> None:
    resp = client.post(
        "/api/export/xlsx",
        json={"profile": _preset_profile("textile_dyeing"), "method": "topsis"},
    )
    assert resp.status_code == 200
    assert (
        resp.headers["content-type"]
        == "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    )
    assert resp.headers["content-disposition"] == "attachment; filename=sludge-model.xlsx"
    assert resp.content[:2] == b"PK"


@pytest.mark.parametrize(
    "mutator",
    [
        lambda p: p.__setitem__("quantity_tpa", 0),
        lambda p: p.__setitem__("moisture_pct", 100),
        lambda p: p.__setitem__("organic_pct", 101),
        lambda p: p.__setitem__("cv_dry_kcal_kg", -1),
        lambda p: p.__setitem__("industry", "mining"),
        lambda p: p["metals_mg_kg"].__setitem__("cr", -1),
        lambda p: p.pop("hazardous"),
    ],
)
@pytest.mark.parametrize("path", ["/api/evaluate", "/api/sensitivity", "/api/export/xlsx"])
def test_validation_errors_return_422(path: str, mutator: Any) -> None:
    profile = _preset_profile("food_processing")
    profile["metals_mg_kg"] = dict(profile["metals_mg_kg"])
    mutator(profile)
    resp = client.post(path, json={"profile": profile})
    assert resp.status_code == 422


def test_invalid_method_returns_422() -> None:
    profile = _preset_profile("food_processing")
    for path in ("/api/evaluate", "/api/sensitivity", "/api/export/xlsx"):
        resp = client.post(path, json={"profile": profile, "method": "ahp"})
        assert resp.status_code == 422


def test_cors_headers() -> None:
    origin = "http://localhost:5173"
    get_resp = client.get("/api/health", headers={"Origin": origin})
    assert get_resp.status_code == 200
    assert get_resp.headers["access-control-allow-origin"] == "*"

    preflight = client.options(
        "/api/evaluate",
        headers={
            "Origin": origin,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        },
    )
    assert preflight.status_code == 200
    assert preflight.headers["access-control-allow-origin"] == "*"
    assert "POST" in preflight.headers["access-control-allow-methods"]
