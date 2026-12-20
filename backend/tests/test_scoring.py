import math

from app.data_loader import load_pathways_data, load_presets_data
from app.engine import evaluate
from app.engine.scoring import (
    apply_modifiers,
    minmax_normalise,
    normalise_weights,
    rank_indices,
    score_matrix,
    topsis_scores,
)
from app.models import EvaluateResponse, Metals, Profile

H3_DIRS = {"cost_total_inr_yr": "min", "recovery": "max"}
H3_W = {"cost_total_inr_yr": 0.5, "recovery": 0.5}


def _profile(**overrides: object) -> Profile:
    data: dict[str, object] = {
        "name": "Scoring test",
        "industry": "other",
        "quantity_tpa": 1500.0,
        "moisture_pct": 80.0,
        "organic_pct": 50.0,
        "cv_dry_kcal_kg": 3000.0,
        "metals_mg_kg": Metals(cr=0, ni=0, zn=0, cu=0, pb=0, cd=0),
        "hazardous": False,
    }
    data.update(overrides)
    return Profile.model_validate(data)


def _preset(preset_id: str) -> Profile:
    for p in load_presets_data():
        if p["id"] == preset_id:
            return Profile.model_validate(p["profile"])
    raise KeyError(preset_id)


def _pathway(pathway_id: str) -> dict:
    for p in load_pathways_data()["pathways"]:
        if p["id"] == pathway_id:
            return p
    raise KeyError(pathway_id)


def _modify(profile: Profile, pathway_id: str) -> tuple[dict[str, float], list[str]]:
    data = load_pathways_data()
    return apply_modifiers(
        profile, _pathway(pathway_id), data["modifiers"], data["metal_limits_mg_kg"]
    )


def test_h3_wsm_and_topsis() -> None:
    rows = [
        {"cost_total_inr_yr": 100.0, "recovery": 5.0},
        {"cost_total_inr_yr": 200.0, "recovery": 3.0},
        {"cost_total_inr_yr": 300.0, "recovery": 1.0},
    ]
    scored = score_matrix(rows, H3_W, H3_DIRS)
    for got, want in zip(scored["wsm"], [1.0, 0.5, 0.0], strict=True):
        assert math.isclose(got, want, abs_tol=1e-3)
    for got, want in zip(scored["topsis"], [1.0, 0.5, 0.0], strict=True):
        assert math.isclose(got, want, abs_tol=1e-3)


def test_single_feasible_scores_one() -> None:
    scored = score_matrix([{"cost_total_inr_yr": 123.0, "recovery": 2.0}], H3_W, H3_DIRS)
    assert scored["wsm"] == [1.0]
    assert scored["topsis"] == [1.0]
    assert scored["normalised"] == [{"cost_total_inr_yr": 1.0, "recovery": 1.0}]


def test_single_feasible_evaluate_electroplating() -> None:
    for method in ("wsm", "topsis"):
        out = evaluate(_preset("electroplating"), None, method, load_pathways_data())
        assert out["winner"] == "secured_landfill"
        assert len(out["ranking"]) == 1
        entry = out["ranking"][0]
        assert entry["rank"] == 1
        assert entry["score"] == 1.0
        assert entry["score_wsm"] == 1.0
        assert entry["score_topsis"] == 1.0
        assert len(out["rejected"]) == 6
        assert all(r["reason"] for r in out["rejected"])


def test_all_equal_rows_tie_break_alphabetical() -> None:
    rows = [{"cost_total_inr_yr": 50.0, "recovery": 3.0} for _ in range(3)]
    scored = score_matrix(rows, H3_W, H3_DIRS)
    assert scored["wsm"] == [1.0, 1.0, 1.0]
    assert scored["topsis"] == [1.0, 1.0, 1.0]
    assert all(n == {"cost_total_inr_yr": 1.0, "recovery": 1.0} for n in scored["normalised"])
    ids = ["c_path", "a_path", "b_path"]
    order = rank_indices(ids, scored["wsm"], [r["cost_total_inr_yr"] for r in rows])
    assert [ids[i] for i in order] == ["a_path", "b_path", "c_path"]


def test_tie_break_lower_cost_first() -> None:
    order = rank_indices(["a", "b", "c"], [0.7, 0.7, 0.9], [300.0, 100.0, 500.0])
    assert order == [2, 1, 0]


def test_zero_weights_fall_back_to_defaults() -> None:
    defaults = load_pathways_data()["default_weights"]
    zeros = dict.fromkeys(defaults, 0.0)
    assert normalise_weights(zeros, defaults) == normalise_weights(None, defaults)

    data = load_pathways_data()
    profile = _preset("textile_dyeing")
    assert evaluate(profile, zeros, "wsm", data) == evaluate(profile, None, "wsm", data)


def test_weights_negative_missing_and_scaling() -> None:
    defaults = load_pathways_data()["default_weights"]
    w = normalise_weights({"cost_total_inr_yr": -3.0, "recovery": 2.0, "bogus": 9.0}, defaults)
    assert set(w) == set(defaults)
    assert w["cost_total_inr_yr"] == 0.0
    assert math.isclose(sum(w.values()), 1.0)
    # recovery 2.0 against the other six defaults (0.6 total)
    assert math.isclose(w["recovery"], 2.0 / 2.6)
    assert math.isclose(w["compliance"], 0.15 / 2.6)


def test_negative_cost_handled() -> None:
    rows = [
        {"cost_total_inr_yr": -500.0, "recovery": 3.0},
        {"cost_total_inr_yr": 100.0, "recovery": 3.0},
        {"cost_total_inr_yr": 300.0, "recovery": 3.0},
    ]
    norm = minmax_normalise(rows, H3_DIRS)
    assert [n["cost_total_inr_yr"] for n in norm] == [1.0, 0.25, 0.0]

    scored = score_matrix(rows, H3_W, H3_DIRS)
    assert [round(s, 9) for s in scored["wsm"]] == [1.0, 0.625, 0.5]
    assert all(0.0 <= s <= 1.0 for s in scored["topsis"])
    assert math.isclose(scored["topsis"][0], 1.0)
    assert math.isclose(scored["topsis"][2], 0.0, abs_tol=1e-12)
    assert scored["topsis"][0] > scored["topsis"][1] > scored["topsis"][2]


def test_all_negative_cost_topsis_prefers_most_negative() -> None:
    rows = [{"cost_total_inr_yr": -100.0}, {"cost_total_inr_yr": -400.0}]
    s = topsis_scores(rows, {"cost_total_inr_yr": 1.0}, {"cost_total_inr_yr": "min"})
    assert math.isclose(s[1], 1.0) and math.isclose(s[0], 0.0, abs_tol=1e-12)


def test_topsis_zero_column_gives_zero_r() -> None:
    rows = [{"cost_total_inr_yr": 0.0, "recovery": 5.0}, {"cost_total_inr_yr": 0.0, "recovery": 1.0}]
    s = topsis_scores(rows, H3_W, H3_DIRS)
    assert math.isclose(s[0], 1.0) and math.isclose(s[1], 0.0, abs_tol=1e-12)


def test_modifier_metals_raise_env_risk() -> None:
    near = _profile(metals_mg_kg=Metals(cr=25, ni=0, zn=0, cu=0, pb=0, cd=0))
    for pid in ("anaerobic_digestion", "composting"):
        base = _pathway(pid)["scores"]["env_risk"]
        scores, notes = _modify(near, pid)
        assert scores["env_risk"] == base + 1
        assert len(notes) == 1 and "CR 25" in notes[0]

    below = _profile(metals_mg_kg=Metals(cr=24.9, ni=0, zn=0, cu=0, pb=0, cd=0))
    scores, notes = _modify(below, "composting")
    assert scores["env_risk"] == _pathway("composting")["scores"]["env_risk"]
    assert notes == []

    # metal modifier does not apply to other pathways
    assert _modify(near, "secured_landfill")[1] == []


def test_modifier_cv_recovery() -> None:
    high = _profile(cv_dry_kcal_kg=3500)
    low = _profile(cv_dry_kcal_kg=1499)
    mid = _profile(cv_dry_kcal_kg=2500)
    for pid in ("incineration", "cement_coprocessing", "pyrolysis"):
        base = _pathway(pid)["scores"]["recovery"]
        hs, hn = _modify(high, pid)
        ls, ln = _modify(low, pid)
        ms, mn = _modify(mid, pid)
        assert hs["recovery"] == min(5, base + 1) and len(hn) == 1
        assert ls["recovery"] == max(1, base - 1) and len(ln) == 1
        assert ms["recovery"] == base and mn == []
    # incineration recovery 2 -> 1 at low cv; secured_landfill untouched
    assert _modify(low, "incineration")[0]["recovery"] == 1
    assert _modify(high, "secured_landfill")[1] == []


def test_modifier_clamps_to_five() -> None:
    data = load_pathways_data()
    pathway = dict(_pathway("cement_coprocessing"))
    pathway["scores"] = {**pathway["scores"], "recovery": 5}
    scores, notes = apply_modifiers(
        _profile(cv_dry_kcal_kg=5000), pathway, data["modifiers"], data["metal_limits_mg_kg"]
    )
    assert scores["recovery"] == 5.0
    assert len(notes) == 1


def test_evaluate_shape_for_presets() -> None:
    data = load_pathways_data()
    for preset in load_presets_data():
        profile = Profile.model_validate(preset["profile"])
        for method in ("wsm", "topsis"):
            out = evaluate(profile, None, method, data)
            EvaluateResponse.model_validate(out)
            assert math.isclose(sum(out["weights"].values()), 1.0)
            assert [e["rank"] for e in out["ranking"]] == list(range(1, len(out["ranking"]) + 1))
            assert out["winner"] == out["ranking"][0]["pathway"]
            assert len(out["ranking"]) + len(out["rejected"]) == len(data["pathways"])
            key = "score_wsm" if method == "wsm" else "score_topsis"
            assert all(e["score"] == e[key] for e in out["ranking"])
            scores = [e["score"] for e in out["ranking"]]
            assert scores == sorted(scores, reverse=True)
            for e in out["ranking"]:
                assert all(0.0 <= v <= 1.0 for v in e["normalised"].values())
