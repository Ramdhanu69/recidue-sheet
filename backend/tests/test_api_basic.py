import math

from fastapi.testclient import TestClient

from app.main import app
from app.models import PathwaysOut, PresetOut

client = TestClient(app)


def test_health() -> None:
    resp = client.get("/api/health")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok"}


def test_presets() -> None:
    resp = client.get("/api/presets")
    assert resp.status_code == 200
    body = resp.json()
    assert isinstance(body, list)
    assert len(body) == 3
    parsed = [PresetOut.model_validate(item) for item in body]
    assert {p.id for p in parsed} == {"food_processing", "textile_dyeing", "electroplating"}


def test_pathways() -> None:
    resp = client.get("/api/pathways")
    assert resp.status_code == 200
    parsed = PathwaysOut.model_validate(resp.json())
    assert len(parsed.pathways) == 7
    assert len(parsed.criteria) == 8
    assert math.isclose(sum(parsed.default_weights.values()), 1.0, rel_tol=0, abs_tol=1e-12)
    assert set(parsed.default_weights) == {c.id for c in parsed.criteria}
