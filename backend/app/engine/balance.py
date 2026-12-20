from typing import Any

from app.models import Profile


def compute_mass_balance(
    profile: Profile,
    pathway: dict[str, Any],
    globals_cfg: dict[str, float],
) -> dict[str, float]:
    """Compute annual mass balance (tonnes/yr) and energy recovery (MWh/yr)."""
    mech_floor = float(globals_cfg["mech_dewater_floor_pct"])
    kcal_to_mwh = float(globals_cfg["kcal_per_kg_to_mwh_per_t"])
    stab_mass_add = float(globals_cfg["stabilisation_mass_add"])

    wet = float(profile.quantity_tpa)
    moisture = float(profile.moisture_pct)
    organic = float(profile.organic_pct)
    cv_dry = float(profile.cv_dry_kcal_kg)

    dry = wet * (1.0 - moisture / 100.0)
    inert_frac = 1.0 - organic / 100.0

    final_m = min(moisture, float(pathway["target_moisture_pct"]))
    received = dry / (1.0 - final_m / 100.0)
    water_removed = max(0.0, wet - received)

    if moisture > mech_floor:
        mech_water = max(0.0, wet - dry / (1.0 - max(final_m, mech_floor) / 100.0))
    else:
        mech_water = 0.0

    thermal_water = max(0.0, water_removed - mech_water)

    rule = pathway["residue_rule"]
    if rule == "dry_x1.15":
        residue = dry * stab_mass_add
    elif rule == "inert":
        residue = dry * inert_frac
    elif rule == "none":
        residue = 0.0
    else:
        raise ValueError(f"Unknown residue_rule: {rule}")

    energy_mwh = dry * cv_dry * kcal_to_mwh * float(pathway["energy_eff"])

    return {
        "wet_t": wet,
        "dry_t": dry,
        "inert_frac": inert_frac,
        "final_moisture_pct": final_m,
        "received_t": received,
        "water_removed_t": water_removed,
        "mech_water_t": mech_water,
        "thermal_water_t": thermal_water,
        "residue_t_yr": residue,
        "energy_mwh_yr": energy_mwh,
    }


def compute_cost(
    profile: Profile,
    pathway: dict[str, Any],
    globals_cfg: dict[str, float],
    mass_balance: dict[str, float],
) -> dict[str, float]:
    """Compute annual cost breakdown (INR/yr) and per wet tonne cost."""
    mech_cost = float(globals_cfg["mech_cost_inr_per_wet_t"])
    thermal_cost = float(globals_cfg["thermal_cost_inr_per_t_water"])
    transport_rate = float(globals_cfg["transport_inr_per_t_km"])

    wet = mass_balance["wet_t"]
    dry = mass_balance["dry_t"]
    received = mass_balance["received_t"]
    mech_water = mass_balance["mech_water_t"]
    thermal_water = mass_balance["thermal_water_t"]
    energy_mwh = mass_balance["energy_mwh_yr"]

    pretreat = (mech_cost * wet if mech_water > 0.0 else 0.0) + thermal_cost * thermal_water
    km = (
        float(profile.haul_distance_km)
        if pathway["haul"] == "common"
        else float(profile.local_distance_km)
    )
    processing = received * float(pathway["gate_fee_inr_per_t"])
    haul = received * km * transport_rate
    revenue = energy_mwh * float(pathway["energy_value_inr_per_mwh"]) + dry * float(
        pathway["material_rev_inr_per_t_dry"]
    )
    total = pretreat + processing + haul - revenue
    per_wet_t = total / wet

    return {
        "pretreat": pretreat,
        "processing": processing,
        "haul": haul,
        "revenue": revenue,
        "total": total,
        "per_wet_t": per_wet_t,
    }


def compute_ghg(
    pathway: dict[str, Any],
    mass_balance: dict[str, float],
) -> float:
    """Compute annual net GHG emissions (tCO2e/yr; negative = net saving)."""
    dry = mass_balance["dry_t"]
    energy_mwh = mass_balance["energy_mwh_yr"]
    return float(pathway["ghg_direct_t_per_t_dry"]) * dry - energy_mwh * float(
        pathway["avoided_ghg_t_per_mwh"]
    )


def compute_pathway_balance(
    profile: Profile,
    pathway: dict[str, Any],
    globals_cfg: dict[str, float],
) -> dict[str, Any]:
    """Compute mass balance, cost breakdown, and net GHG for one pathway."""
    mb = compute_mass_balance(profile, pathway, globals_cfg)
    cost = compute_cost(profile, pathway, globals_cfg, mb)
    net_ghg = compute_ghg(pathway, mb)

    return {
        "inert_frac": mb["inert_frac"],
        "mech_water_t": mb["mech_water_t"],
        "thermal_water_t": mb["thermal_water_t"],
        "mass_balance": {
            "wet_t": mb["wet_t"],
            "dry_t": mb["dry_t"],
            "final_moisture_pct": mb["final_moisture_pct"],
            "received_t": mb["received_t"],
            "water_removed_t": mb["water_removed_t"],
            "residue_t_yr": mb["residue_t_yr"],
            "energy_mwh_yr": mb["energy_mwh_yr"],
        },
        "cost": cost,
        "net_ghg_tco2e_yr": net_ghg,
    }
