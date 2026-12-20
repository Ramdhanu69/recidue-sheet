import itertools
import math

from app.data_loader import load_pathways_data, load_presets_data
from app.engine.scoring import DIRECTIONS, normalise_weights
from app.engine.sensitivity import sensitivity, sweep_weights
from app.models import Profile, SensitivityResponse


def _preset(preset_id: str) -> Profile:
    for p in load_presets_data():
        if p["id"] == preset_id:
            return Profile.model_validate(p["profile"])
    raise KeyError(preset_id)


def test_h4_robustness_deterministic() -> None:
    data = load_pathways_data()
    profile = _preset("food_processing")
    for method in ("wsm", "topsis"):
        a = sensitivity(profile, None, method, data)
        b = sensitivity(profile, None, method, data)
        assert a["robustness"] == b["robustness"]
        assert a["robustness"]["n"] == 1000 and a["robustness"]["seed"] == 42


def test_sensitivity_shape_and_invariants() -> None:
    data = load_pathways_data()
    out = sensitivity(_preset("textile_dyeing"), None, "wsm", data)
    SensitivityResponse.model_validate(out)

    assert list(out["sweeps"]) == list(DIRECTIONS)
    for c, points in out["sweeps"].items():
        assert [p["t"] for p in points] == [i / 10 for i in range(11)]
        for prev, cur in itertools.pairwise(points):
            if prev["winner"] != cur["winner"]:
                assert {"criterion": c, "t": cur["t"], "from": prev["winner"], "to": cur["winner"]} in out["flips"]
        assert all(p["winner"] == p["order"][0] for p in points)

    rob = out["robustness"]
    assert math.isclose(sum(rob["share_first"].values()), 1.0)
    n = len(rob["mean_rank"])
    assert all(1.0 <= r <= n for r in rob["mean_rank"].values())


def test_sweep_weights_sum_to_one() -> None:
    base = normalise_weights(None, load_pathways_data()["default_weights"])
    for c in base:
        for t in (0.0, 0.3, 1.0):
            w = sweep_weights(base, c, t)
            assert math.isclose(sum(w.values()), 1.0)
            assert w[c] == t
    # others keep their relative proportions
    w = sweep_weights(base, "cost_total_inr_yr", 0.5)
    assert math.isclose(w["recovery"] / w["maturity"], 0.15 / 0.05)


def test_sweep_weights_all_others_zero() -> None:
    base = {"a": 1.0, "b": 0.0, "c": 0.0}
    w = sweep_weights(base, "a", 0.2)
    assert w == {"a": 0.2, "b": 0.4, "c": 0.4}


def test_single_feasible_sensitivity() -> None:
    out = sensitivity(_preset("electroplating"), None, "topsis", load_pathways_data())
    assert out["flips"] == []
    assert out["robustness"]["share_first"] == {"secured_landfill": 1.0}
    assert out["robustness"]["mean_rank"] == {"secured_landfill": 1.0}
