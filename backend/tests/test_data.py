import math

from app.data_loader import CRITERIA_META, load_pathways_data, load_presets_data
from app.models import PresetOut, Profile


def test_presets_validate_against_profile() -> None:
    presets = load_presets_data()
    assert len(presets) == 3

    by_id = {p["id"]: p for p in presets}
    assert set(by_id) == {"food_processing", "textile_dyeing", "electroplating"}

    for preset in presets:
        parsed = PresetOut.model_validate(preset)
        profile = Profile.model_validate(preset["profile"])
        assert parsed.profile == profile
        assert profile.name == preset["label"]
        assert profile.haul_distance_km == 100
        assert profile.local_distance_km == 20

    assert "classification depends on lab analysis" in by_id["textile_dyeing"]["description"]
    assert "classification depends on lab analysis" in by_id["electroplating"]["description"]


def test_presets_match_spec_values() -> None:
    by_id = {p["id"]: p["profile"] for p in load_presets_data()}

    assert by_id["food_processing"] == {
        "name": "Food-processing ETP sludge",
        "industry": "food",
        "quantity_tpa": 1200,
        "moisture_pct": 82,
        "organic_pct": 78,
        "cv_dry_kcal_kg": 4200,
        "metals_mg_kg": {"cr": 20, "ni": 15, "zn": 300, "cu": 80, "pb": 20, "cd": 1},
        "hazardous": False,
        "haul_distance_km": 100,
        "local_distance_km": 20,
    }
    assert by_id["textile_dyeing"] == {
        "name": "Textile dyeing ETP sludge",
        "industry": "textile",
        "quantity_tpa": 2500,
        "moisture_pct": 80,
        "organic_pct": 52,
        "cv_dry_kcal_kg": 3000,
        "metals_mg_kg": {"cr": 300, "ni": 60, "zn": 500, "cu": 250, "pb": 40, "cd": 3},
        "hazardous": True,
        "haul_distance_km": 100,
        "local_distance_km": 20,
    }
    assert by_id["electroplating"] == {
        "name": "Electroplating ETP sludge",
        "industry": "electroplating",
        "quantity_tpa": 600,
        "moisture_pct": 75,
        "organic_pct": 6,
        "cv_dry_kcal_kg": 0,
        "metals_mg_kg": {
            "cr": 18000,
            "ni": 9000,
            "zn": 14000,
            "cu": 7000,
            "pb": 400,
            "cd": 60,
        },
        "hazardous": True,
        "haul_distance_km": 100,
        "local_distance_km": 20,
    }


def test_pathways_schema_and_exact_values() -> None:
    data = load_pathways_data()

    assert set(data) == {
        "globals",
        "default_weights",
        "metal_limits_mg_kg",
        "modifiers",
        "pathways",
    }

    assert data["globals"] == {
        "mech_dewater_floor_pct": 75,
        "mech_cost_inr_per_wet_t": 300,
        "thermal_cost_inr_per_t_water": 1500,
        "transport_inr_per_t_km": 6,
        "kcal_per_kg_to_mwh_per_t": 0.001163,
        "stabilisation_mass_add": 1.15,
    }

    assert data["default_weights"] == {
        "cost_total_inr_yr": 0.25,
        "net_ghg_tco2e_yr": 0.15,
        "residue_t_yr": 0.10,
        "env_risk": 0.10,
        "recovery": 0.15,
        "compliance": 0.15,
        "maturity": 0.05,
        "risk": 0.05,
    }
    assert math.isclose(sum(data["default_weights"].values()), 1.0, rel_tol=0, abs_tol=1e-12)
    assert set(data["default_weights"]) == {c["id"] for c in CRITERIA_META}

    assert data["metal_limits_mg_kg"] == {
        "cd": 5,
        "cr": 50,
        "cu": 300,
        "ni": 50,
        "pb": 100,
        "zn": 1000,
    }

    assert data["modifiers"] == {
        "metal_fraction": 0.5,
        "cv_high": 3500,
        "cv_low": 1500,
    }

    expected_pathway_keys = {
        "id",
        "label",
        "description",
        "haul",
        "target_moisture_pct",
        "gate_fee_inr_per_t",
        "residue_rule",
        "energy_eff",
        "energy_value_inr_per_mwh",
        "material_rev_inr_per_t_dry",
        "ghg_direct_t_per_t_dry",
        "avoided_ghg_t_per_mwh",
        "scores",
        "gates",
        "basis",
    }

    expected_rows = {
        "secured_landfill": (
            "common",
            75,
            3500,
            "dry_x1.15",
            0,
            0,
            0,
            0.10,
            0,
            {"env_risk": 3, "recovery": 1, "compliance": 3, "maturity": 5, "risk": 2},
            {},
        ),
        "incineration": (
            "common",
            50,
            9000,
            "inert",
            0.15,
            4000,
            0,
            1.20,
            0.80,
            {"env_risk": 3, "recovery": 2, "compliance": 4, "maturity": 5, "risk": 2},
            {"organic_pct_min": 20},
        ),
        "cement_coprocessing": (
            "common",
            25,
            2500,
            "none",
            0.60,
            1500,
            0,
            0.60,
            0.34,
            {"env_risk": 2, "recovery": 4, "compliance": 5, "maturity": 4, "risk": 3},
            {"cv_dry_min": 2500},
        ),
        "anaerobic_digestion": (
            "local",
            95,
            1200,
            "inert",
            0.30,
            5000,
            0,
            0.15,
            0.80,
            {"env_risk": 1, "recovery": 4, "compliance": 4, "maturity": 4, "risk": 3},
            {
                "reject_hazardous": True,
                "organic_pct_min": 40,
                "quantity_tpa_min": 1000,
                "check_metals": True,
            },
        ),
        "composting": (
            "local",
            60,
            1000,
            "none",
            0,
            0,
            600,
            0.40,
            0,
            {"env_risk": 2, "recovery": 3, "compliance": 3, "maturity": 5, "risk": 3},
            {
                "reject_hazardous": True,
                "quantity_tpa_min": 500,
                "check_metals": True,
            },
        ),
        "brick_reuse": (
            "local",
            40,
            600,
            "none",
            0,
            0,
            300,
            0.05,
            0,
            {"env_risk": 2, "recovery": 4, "compliance": 2, "maturity": 2, "risk": 4},
            {"reject_hazardous": True, "organic_pct_max": 35},
        ),
        "pyrolysis": (
            "local",
            20,
            5500,
            "inert",
            0.35,
            4000,
            0,
            0.50,
            0.80,
            {"env_risk": 2, "recovery": 4, "compliance": 3, "maturity": 2, "risk": 4},
            {"organic_pct_min": 35, "cv_dry_min": 2000, "quantity_tpa_min": 300},
        ),
    }

    assert len(data["pathways"]) == 7
    by_id = {p["id"]: p for p in data["pathways"]}
    assert set(by_id) == set(expected_rows)

    for pid, expected in expected_rows.items():
        row = by_id[pid]
        assert set(row) == expected_pathway_keys
        assert row["basis"] == "assumption"
        actual = (
            row["haul"],
            row["target_moisture_pct"],
            row["gate_fee_inr_per_t"],
            row["residue_rule"],
            row["energy_eff"],
            row["energy_value_inr_per_mwh"],
            row["material_rev_inr_per_t_dry"],
            row["ghg_direct_t_per_t_dry"],
            row["avoided_ghg_t_per_mwh"],
            row["scores"],
            row["gates"],
        )
        assert actual == expected


def test_data_loader_caches() -> None:
    assert load_pathways_data() is load_pathways_data()
    assert load_presets_data() is load_presets_data()
