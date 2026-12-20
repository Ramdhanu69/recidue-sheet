from typing import Any

from app.engine.balance import compute_pathway_balance
from app.engine.gates import evaluate_gates
from app.engine.scoring import (
    DIRECTIONS,
    apply_modifiers,
    normalise_weights,
    rank_indices,
    score_matrix,
)
from app.models import Profile


def build_rows(
    profile: Profile,
    data: dict[str, Any],
) -> tuple[list[dict[str, Any]], list[dict[str, str]]]:
    """Feasible pathway records with raw criteria values, plus rejected entries."""
    feasible, rejected = evaluate_gates(profile, data)
    records: list[dict[str, Any]] = []
    for p in feasible:
        bal = compute_pathway_balance(profile, p, data["globals"])
        scores, notes = apply_modifiers(
            profile, p, data["modifiers"], data["metal_limits_mg_kg"]
        )
        raw = {
            "cost_total_inr_yr": bal["cost"]["total"],
            "net_ghg_tco2e_yr": bal["net_ghg_tco2e_yr"],
            "residue_t_yr": bal["mass_balance"]["residue_t_yr"],
            **scores,
        }
        records.append(
            {
                "pathway": p["id"],
                "label": p["label"],
                "criteria": {c: raw[c] for c in DIRECTIONS},
                "balance": bal,
                "notes": notes,
            }
        )
    return records, rejected


def evaluate(
    profile: Profile,
    weights: dict[str, float] | None,
    method: str,
    data: dict[str, Any],
) -> dict[str, Any]:
    """Run gates, balance, modifiers and scoring; return the /evaluate payload."""
    w = normalise_weights(weights, data["default_weights"])
    records, rejected = build_rows(profile, data)
    rows = [r["criteria"] for r in records]
    ids = [r["pathway"] for r in records]
    scored = score_matrix(rows, w, DIRECTIONS)
    order = rank_indices(ids, scored[method], [r["cost_total_inr_yr"] for r in rows])

    ranking = [
        {
            "rank": k + 1,
            "pathway": records[i]["pathway"],
            "label": records[i]["label"],
            "score": scored[method][i],
            "score_wsm": scored["wsm"][i],
            "score_topsis": scored["topsis"][i],
            "criteria": records[i]["criteria"],
            "normalised": scored["normalised"][i],
            "mass_balance": records[i]["balance"]["mass_balance"],
            "cost": records[i]["balance"]["cost"],
            "notes": records[i]["notes"],
        }
        for k, i in enumerate(order)
    ]
    first = records[0]["balance"]
    return {
        "method": method,
        "winner": ranking[0]["pathway"],
        "weights": w,
        "summary": {
            "wet_t": first["mass_balance"]["wet_t"],
            "dry_t": first["mass_balance"]["dry_t"],
            "inert_frac": first["inert_frac"],
        },
        "ranking": ranking,
        "rejected": rejected,
    }
