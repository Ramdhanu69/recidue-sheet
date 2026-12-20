import math
from typing import Any

from app.models import Profile


def _fmt(value: float) -> str:
    if math.isfinite(value) and float(value).is_integer():
        return str(int(value))
    return str(value)


def check_pathway_gates(
    profile: Profile,
    pathway: dict[str, Any],
    metal_limits_mg_kg: dict[str, float],
) -> dict[str, str] | None:
    """Evaluate all hard gates for a single pathway.

    Returns a rejected entry dict with keys (pathway, label, gate, reason)
    if any gate fails, or None if the pathway is feasible.
    Gate ids are evaluated in the spec order:
    reject_hazardous, organic_pct_min, organic_pct_max, cv_dry_min,
    quantity_tpa_min, metals.
    """
    gates: dict[str, Any] = pathway["gates"]
    failures: list[tuple[str, str]] = []

    if gates.get("reject_hazardous") and profile.hazardous:
        failures.append(
            (
                "reject_hazardous",
                "Sludge is classified as hazardous and is not accepted by this pathway",
            )
        )

    if "organic_pct_min" in gates:
        limit = float(gates["organic_pct_min"])
        if profile.organic_pct < limit:
            failures.append(
                (
                    "organic_pct_min",
                    f"Organic content {_fmt(profile.organic_pct)}% is below minimum {_fmt(limit)}%",
                )
            )

    if "organic_pct_max" in gates:
        limit = float(gates["organic_pct_max"])
        if profile.organic_pct > limit:
            failures.append(
                (
                    "organic_pct_max",
                    f"Organic content {_fmt(profile.organic_pct)}% exceeds maximum {_fmt(limit)}%",
                )
            )

    if "cv_dry_min" in gates:
        limit = float(gates["cv_dry_min"])
        if profile.cv_dry_kcal_kg < limit:
            failures.append(
                (
                    "cv_dry_min",
                    f"Dry calorific value {_fmt(profile.cv_dry_kcal_kg)} kcal/kg is below minimum {_fmt(limit)} kcal/kg",
                )
            )

    if "quantity_tpa_min" in gates:
        limit = float(gates["quantity_tpa_min"])
        if profile.quantity_tpa < limit:
            failures.append(
                (
                    "quantity_tpa_min",
                    f"Sludge quantity {_fmt(profile.quantity_tpa)} t/yr is below minimum {_fmt(limit)} t/yr",
                )
            )

    if gates.get("check_metals"):
        metals = profile.metals_mg_kg.model_dump()
        exceeded = [
            f"{metal.upper()} {_fmt(metals[metal])} mg/kg > {_fmt(float(limit))} mg/kg"
            for metal, limit in metal_limits_mg_kg.items()
            if metals[metal] > float(limit)
        ]
        if exceeded:
            failures.append(
                (
                    "metals",
                    f"Heavy metal limits exceeded: {', '.join(exceeded)}",
                )
            )

    if not failures:
        return None

    return {
        "pathway": pathway["id"],
        "label": pathway["label"],
        "gate": failures[0][0],
        "reason": "; ".join(reason for _, reason in failures),
    }


def evaluate_gates(
    profile: Profile,
    pathways_data: dict[str, Any],
) -> tuple[list[dict[str, Any]], list[dict[str, str]]]:
    """Partition pathways into feasible dicts and rejected gate records."""
    metal_limits: dict[str, float] = pathways_data["metal_limits_mg_kg"]
    feasible: list[dict[str, Any]] = []
    rejected: list[dict[str, str]] = []

    for pathway in pathways_data["pathways"]:
        failure = check_pathway_gates(profile, pathway, metal_limits)
        if failure is None:
            feasible.append(pathway)
        else:
            rejected.append(failure)

    return feasible, rejected
