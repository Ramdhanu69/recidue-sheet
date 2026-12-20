import copy

from app.data_loader import load_pathways_data, load_presets_data
from app.engine.gates import check_pathway_gates, evaluate_gates
from app.models import Metals, Profile


def _base_profile(**overrides: object) -> Profile:
    data: dict[str, object] = {
        "name": "Test sludge",
        "industry": "other",
        "quantity_tpa": 1500.0,
        "moisture_pct": 80.0,
        "organic_pct": 50.0,
        "cv_dry_kcal_kg": 3000.0,
        "metals_mg_kg": Metals(cr=10, ni=10, zn=100, cu=50, pb=10, cd=1),
        "hazardous": False,
        "haul_distance_km": 100.0,
        "local_distance_km": 20.0,
    }
    data.update(overrides)
    return Profile.model_validate(data)


def _pathway(pathway_id: str) -> dict:
    for p in load_pathways_data()["pathways"]:
        if p["id"] == pathway_id:
            return p
    raise KeyError(pathway_id)


def test_gate_secured_landfill_never_rejected() -> None:
    limits = load_pathways_data()["metal_limits_mg_kg"]
    pathway = _pathway("secured_landfill")
    extreme = _base_profile(
        hazardous=True,
        organic_pct=0.0,
        cv_dry_kcal_kg=0.0,
        quantity_tpa=1.0,
        metals_mg_kg=Metals(cr=99999, ni=99999, zn=99999, cu=99999, pb=99999, cd=99999),
    )
    assert check_pathway_gates(extreme, pathway, limits) is None


def test_gate_incineration_organic_min() -> None:
    limits = load_pathways_data()["metal_limits_mg_kg"]
    pathway = _pathway("incineration")

    assert check_pathway_gates(_base_profile(organic_pct=20.0), pathway, limits) is None

    res = check_pathway_gates(_base_profile(organic_pct=19.9), pathway, limits)
    assert res is not None
    assert res["pathway"] == "incineration"
    assert res["label"] == pathway["label"]
    assert res["gate"] == "organic_pct_min"
    assert "19.9" in res["reason"]
    assert "20" in res["reason"]


def test_gate_cement_coprocessing_cv_min() -> None:
    limits = load_pathways_data()["metal_limits_mg_kg"]
    pathway = _pathway("cement_coprocessing")

    assert check_pathway_gates(_base_profile(cv_dry_kcal_kg=2500.0), pathway, limits) is None

    res = check_pathway_gates(_base_profile(cv_dry_kcal_kg=2499.5), pathway, limits)
    assert res is not None
    assert res["pathway"] == "cement_coprocessing"
    assert res["gate"] == "cv_dry_min"
    assert "2499.5" in res["reason"]
    assert "2500" in res["reason"]


def test_gate_anaerobic_digestion_all_checks() -> None:
    limits = load_pathways_data()["metal_limits_mg_kg"]
    pathway = _pathway("anaerobic_digestion")

    at_limit_metals = Metals(**limits)
    ok_profile = _base_profile(
        hazardous=False,
        organic_pct=40.0,
        quantity_tpa=1000.0,
        metals_mg_kg=at_limit_metals,
    )
    assert check_pathway_gates(ok_profile, pathway, limits) is None

    # Hazardous fails first.
    res_haz = check_pathway_gates(_base_profile(hazardous=True), pathway, limits)
    assert res_haz is not None
    assert res_haz["gate"] == "reject_hazardous"

    # Low organic.
    res_org = check_pathway_gates(_base_profile(organic_pct=39.9), pathway, limits)
    assert res_org is not None
    assert res_org["gate"] == "organic_pct_min"
    assert "39.9" in res_org["reason"]
    assert "40" in res_org["reason"]

    # Low quantity.
    res_qty = check_pathway_gates(_base_profile(quantity_tpa=999.0), pathway, limits)
    assert res_qty is not None
    assert res_qty["gate"] == "quantity_tpa_min"
    assert "999" in res_qty["reason"]
    assert "1000" in res_qty["reason"]

    # Metal strictly above limit.
    bad_metals = Metals(**{**limits, "cr": 51.0})
    res_met = check_pathway_gates(_base_profile(metals_mg_kg=bad_metals), pathway, limits)
    assert res_met is not None
    assert res_met["gate"] == "metals"
    assert "51" in res_met["reason"]
    assert "50" in res_met["reason"]

    # Multiple failures produce one entry, first gate id, all reasons joined with "; ".
    multi = _base_profile(
        hazardous=True,
        organic_pct=10.0,
        quantity_tpa=200.0,
        metals_mg_kg=Metals(**{**limits, "cd": 6.0, "ni": 60.0}),
    )
    res_multi = check_pathway_gates(multi, pathway, limits)
    assert res_multi is not None
    assert res_multi["gate"] == "reject_hazardous"
    parts = res_multi["reason"].split("; ")
    assert len(parts) == 4
    assert "hazardous" in parts[0].lower()
    assert "10" in parts[1] and "40" in parts[1]
    assert "200" in parts[2] and "1000" in parts[2]
    assert "6" in parts[3] and "60" in parts[3]


def test_gate_composting_all_checks() -> None:
    limits = load_pathways_data()["metal_limits_mg_kg"]
    pathway = _pathway("composting")

    ok_profile = _base_profile(
        hazardous=False,
        quantity_tpa=500.0,
        metals_mg_kg=Metals(**limits),
    )
    assert check_pathway_gates(ok_profile, pathway, limits) is None

    res_haz = check_pathway_gates(_base_profile(hazardous=True), pathway, limits)
    assert res_haz is not None
    assert res_haz["gate"] == "reject_hazardous"

    res_qty = check_pathway_gates(_base_profile(quantity_tpa=499.0), pathway, limits)
    assert res_qty is not None
    assert res_qty["gate"] == "quantity_tpa_min"
    assert "499" in res_qty["reason"]
    assert "500" in res_qty["reason"]

    bad_metals = Metals(**{**limits, "zn": 1001.0})
    res_met = check_pathway_gates(_base_profile(metals_mg_kg=bad_metals), pathway, limits)
    assert res_met is not None
    assert res_met["gate"] == "metals"
    assert "1001" in res_met["reason"]
    assert "1000" in res_met["reason"]


def test_gate_brick_reuse_all_checks() -> None:
    limits = load_pathways_data()["metal_limits_mg_kg"]
    pathway = _pathway("brick_reuse")

    assert (
        check_pathway_gates(_base_profile(hazardous=False, organic_pct=35.0), pathway, limits)
        is None
    )

    res_haz = check_pathway_gates(
        _base_profile(hazardous=True, organic_pct=36.0),
        pathway,
        limits,
    )
    assert res_haz is not None
    assert res_haz["gate"] == "reject_hazardous"
    parts = res_haz["reason"].split("; ")
    assert len(parts) == 2
    assert "36" in parts[1] and "35" in parts[1]

    res_org = check_pathway_gates(
        _base_profile(hazardous=False, organic_pct=35.5),
        pathway,
        limits,
    )
    assert res_org is not None
    assert res_org["gate"] == "organic_pct_max"
    assert "35.5" in res_org["reason"]
    assert "35" in res_org["reason"]


def test_gate_pyrolysis_all_checks() -> None:
    limits = load_pathways_data()["metal_limits_mg_kg"]
    pathway = _pathway("pyrolysis")

    ok_profile = _base_profile(
        organic_pct=35.0,
        cv_dry_kcal_kg=2000.0,
        quantity_tpa=300.0,
    )
    assert check_pathway_gates(ok_profile, pathway, limits) is None

    res_org = check_pathway_gates(
        _base_profile(organic_pct=34.0, cv_dry_kcal_kg=1900.0, quantity_tpa=250.0),
        pathway,
        limits,
    )
    assert res_org is not None
    assert res_org["gate"] == "organic_pct_min"
    parts = res_org["reason"].split("; ")
    assert len(parts) == 3
    assert "34" in parts[0] and "35" in parts[0]
    assert "1900" in parts[1] and "2000" in parts[1]
    assert "250" in parts[2] and "300" in parts[2]

    res_cv = check_pathway_gates(
        _base_profile(organic_pct=40.0, cv_dry_kcal_kg=1999.0, quantity_tpa=300.0),
        pathway,
        limits,
    )
    assert res_cv is not None
    assert res_cv["gate"] == "cv_dry_min"
    assert "1999" in res_cv["reason"]
    assert "2000" in res_cv["reason"]

    res_qty = check_pathway_gates(
        _base_profile(organic_pct=40.0, cv_dry_kcal_kg=2000.0, quantity_tpa=299.0),
        pathway,
        limits,
    )
    assert res_qty is not None
    assert res_qty["gate"] == "quantity_tpa_min"
    assert "299" in res_qty["reason"]
    assert "300" in res_qty["reason"]


def test_gates_read_thresholds_from_data() -> None:
    data = copy.deepcopy(load_pathways_data())
    inc = next(p for p in data["pathways"] if p["id"] == "incineration")
    inc["gates"]["organic_pct_min"] = 60

    profile = _base_profile(organic_pct=50.0)
    res = check_pathway_gates(profile, inc, data["metal_limits_mg_kg"])
    assert res is not None
    assert res["gate"] == "organic_pct_min"
    assert "50" in res["reason"]
    assert "60" in res["reason"]


def test_evaluate_gates_electroplating_only_slf_feasible() -> None:
    data = load_pathways_data()
    electro = next(p["profile"] for p in load_presets_data() if p["id"] == "electroplating")
    profile = Profile.model_validate(electro)

    feasible, rejected = evaluate_gates(profile, data)
    assert [p["id"] for p in feasible] == ["secured_landfill"]
    assert len(rejected) == 6
    assert {r["pathway"] for r in rejected} == {
        "incineration",
        "cement_coprocessing",
        "anaerobic_digestion",
        "composting",
        "brick_reuse",
        "pyrolysis",
    }
    assert all(r["reason"] for r in rejected)
    assert len({r["pathway"] for r in rejected}) == len(rejected)
