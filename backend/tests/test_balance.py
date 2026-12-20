import copy
import math

import pytest

from app.data_loader import load_pathways_data
from app.engine.balance import compute_pathway_balance
from app.models import CostOut, MassBalanceOut, Metals, Profile


def _pathway(pathway_id: str) -> dict:
    for p in load_pathways_data()["pathways"]:
        if p["id"] == pathway_id:
            return p
    raise KeyError(pathway_id)


def _profile(**overrides: object) -> Profile:
    data: dict[str, object] = {
        "name": "Balance test",
        "industry": "other",
        "quantity_tpa": 1000.0,
        "moisture_pct": 80.0,
        "organic_pct": 50.0,
        "cv_dry_kcal_kg": 3000.0,
        "metals_mg_kg": Metals(cr=0, ni=0, zn=0, cu=0, pb=0, cd=0),
        "hazardous": False,
        "haul_distance_km": 100.0,
        "local_distance_km": 20.0,
    }
    data.update(overrides)
    return Profile.model_validate(data)


def test_h1_secured_landfill() -> None:
    globals_cfg = load_pathways_data()["globals"]
    pathway = _pathway("secured_landfill")
    profile = _profile(quantity_tpa=1000, moisture_pct=80, haul_distance_km=100)

    res = compute_pathway_balance(profile, pathway, globals_cfg)
    mb = res["mass_balance"]
    cost = res["cost"]

    MassBalanceOut.model_validate(mb)
    CostOut.model_validate(cost)

    assert math.isclose(mb["dry_t"], 200.0, rel_tol=1e-6)
    assert math.isclose(mb["final_moisture_pct"], 75.0, rel_tol=1e-6)
    assert math.isclose(mb["received_t"], 800.0, rel_tol=1e-6)
    assert math.isclose(mb["water_removed_t"], 200.0, rel_tol=1e-6)
    assert math.isclose(res["mech_water_t"], 200.0, rel_tol=1e-6)
    assert math.isclose(res["thermal_water_t"], 0.0, abs_tol=1e-9)
    assert math.isclose(mb["residue_t_yr"], 230.0, rel_tol=1e-6)
    assert math.isclose(mb["energy_mwh_yr"], 0.0, abs_tol=1e-9)

    assert math.isclose(cost["pretreat"], 300_000.0, rel_tol=1e-6)
    assert math.isclose(cost["processing"], 2_800_000.0, rel_tol=1e-6)
    assert math.isclose(cost["haul"], 480_000.0, rel_tol=1e-6)
    assert math.isclose(cost["revenue"], 0.0, abs_tol=1e-9)
    assert math.isclose(cost["total"], 3_580_000.0, rel_tol=1e-6)
    assert math.isclose(cost["per_wet_t"], 3_580.0, rel_tol=1e-6)

    assert math.isclose(res["net_ghg_tco2e_yr"], 20.0, rel_tol=1e-6)


def test_h2_cement_coprocessing() -> None:
    globals_cfg = load_pathways_data()["globals"]
    pathway = _pathway("cement_coprocessing")
    profile = _profile(
        quantity_tpa=1000,
        moisture_pct=80,
        cv_dry_kcal_kg=3000,
        haul_distance_km=100,
    )

    res = compute_pathway_balance(profile, pathway, globals_cfg)
    mb = res["mass_balance"]
    cost = res["cost"]

    MassBalanceOut.model_validate(mb)
    CostOut.model_validate(cost)

    assert math.isclose(mb["dry_t"], 200.0, rel_tol=1e-6)
    assert math.isclose(mb["final_moisture_pct"], 25.0, rel_tol=1e-6)
    assert math.isclose(mb["received_t"], 266.6667, rel_tol=1e-6)
    assert math.isclose(mb["water_removed_t"], 733.3333, rel_tol=1e-6)
    assert math.isclose(res["mech_water_t"], 200.0, rel_tol=1e-6)
    assert math.isclose(res["thermal_water_t"], 533.3333, rel_tol=1e-6)
    assert math.isclose(mb["residue_t_yr"], 0.0, abs_tol=1e-9)
    assert math.isclose(mb["energy_mwh_yr"], 418.68, rel_tol=1e-6)

    assert math.isclose(cost["pretreat"], 1_100_000.0, rel_tol=1e-6)
    assert math.isclose(cost["processing"], 666_666.67, rel_tol=1e-6)
    assert math.isclose(cost["haul"], 160_000.0, rel_tol=1e-6)
    assert math.isclose(cost["revenue"], 628_020.0, rel_tol=1e-6)
    assert math.isclose(cost["total"], 1_298_646.67, rel_tol=1e-6)
    assert math.isclose(cost["per_wet_t"], 1_298.64667, rel_tol=1e-6)

    assert math.isclose(res["net_ghg_tco2e_yr"], -22.3512, rel_tol=1e-6)


def test_moisture_at_mech_floor_skips_mechanical_dewatering() -> None:
    globals_cfg = load_pathways_data()["globals"]
    pathway = _pathway("incineration")
    profile = _profile(quantity_tpa=1000, moisture_pct=75, organic_pct=40, cv_dry_kcal_kg=3000)

    res = compute_pathway_balance(profile, pathway, globals_cfg)
    mb = res["mass_balance"]
    cost = res["cost"]

    assert math.isclose(mb["dry_t"], 250.0, rel_tol=1e-9)
    assert math.isclose(mb["received_t"], 500.0, rel_tol=1e-9)
    assert math.isclose(res["mech_water_t"], 0.0, abs_tol=1e-9)
    assert math.isclose(res["thermal_water_t"], 500.0, rel_tol=1e-9)
    assert math.isclose(cost["pretreat"], 500.0 * 1500.0, rel_tol=1e-9)
    assert math.isclose(mb["residue_t_yr"], 250.0 * 0.60, rel_tol=1e-9)


def test_local_haul_material_revenue_and_no_drying() -> None:
    globals_cfg = load_pathways_data()["globals"]
    pathway = _pathway("composting")
    profile = _profile(
        quantity_tpa=1000,
        moisture_pct=50,
        organic_pct=70,
        cv_dry_kcal_kg=0,
        haul_distance_km=100,
        local_distance_km=20,
    )

    res = compute_pathway_balance(profile, pathway, globals_cfg)
    mb = res["mass_balance"]
    cost = res["cost"]

    assert math.isclose(mb["final_moisture_pct"], 50.0, rel_tol=1e-9)
    assert math.isclose(mb["received_t"], 1000.0, rel_tol=1e-9)
    assert math.isclose(mb["water_removed_t"], 0.0, abs_tol=1e-9)
    assert math.isclose(cost["pretreat"], 0.0, abs_tol=1e-9)
    assert math.isclose(cost["haul"], 1000.0 * 20.0 * 6.0, rel_tol=1e-9)
    assert math.isclose(cost["revenue"], 500.0 * 600.0, rel_tol=1e-9)
    assert math.isclose(mb["residue_t_yr"], 0.0, abs_tol=1e-9)


def test_balance_reads_globals_from_argument() -> None:
    globals_cfg = copy.deepcopy(load_pathways_data()["globals"])
    globals_cfg["transport_inr_per_t_km"] = 10
    globals_cfg["stabilisation_mass_add"] = 1.25
    pathway = _pathway("secured_landfill")
    profile = _profile(quantity_tpa=1000, moisture_pct=80, haul_distance_km=100)

    res = compute_pathway_balance(profile, pathway, globals_cfg)
    assert math.isclose(res["cost"]["haul"], 800.0 * 100.0 * 10.0, rel_tol=1e-9)
    assert math.isclose(res["mass_balance"]["residue_t_yr"], 200.0 * 1.25, rel_tol=1e-9)


def test_unknown_residue_rule_raises() -> None:
    globals_cfg = load_pathways_data()["globals"]
    pathway = copy.deepcopy(_pathway("secured_landfill"))
    pathway["residue_rule"] = "bogus"
    with pytest.raises(ValueError, match="Unknown residue_rule"):
        compute_pathway_balance(_profile(), pathway, globals_cfg)
