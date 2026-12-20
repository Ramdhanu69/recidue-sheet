import math
from typing import Any

from app.data_loader import CRITERIA_META
from app.models import Profile

DIRECTIONS: dict[str, str] = {c["id"]: c["direction"] for c in CRITERIA_META}

_METAL_MODIFIER_PATHWAYS = ("anaerobic_digestion", "composting")
_CV_MODIFIER_PATHWAYS = ("incineration", "cement_coprocessing", "pyrolysis")


def _fmt(value: float) -> str:
    return str(int(value)) if float(value).is_integer() else str(value)


def normalise_weights(
    weights: dict[str, float] | None,
    defaults: dict[str, float],
) -> dict[str, float]:
    """Fill missing keys from defaults, clip negatives to 0, scale to sum 1.

    Falls back to the defaults when the resulting sum is 0.
    """
    merged = {k: float(v) for k, v in defaults.items()}
    for k in merged:
        if weights and k in weights:
            merged[k] = max(0.0, float(weights[k]))
    total = sum(merged.values())
    if total == 0:
        merged = {k: float(v) for k, v in defaults.items()}
        total = sum(merged.values())
    return {k: v / total for k, v in merged.items()}


def apply_modifiers(
    profile: Profile,
    pathway: dict[str, Any],
    modifiers: dict[str, float],
    metal_limits_mg_kg: dict[str, float],
) -> tuple[dict[str, float], list[str]]:
    """Return the pathway's qualitative scores after the sec 5.5 modifiers, plus notes."""
    scores = {k: float(v) for k, v in pathway["scores"].items()}
    notes: list[str] = []
    pid = pathway["id"]

    def bump(key: str, delta: int, why: str) -> None:
        old = scores[key]
        scores[key] = min(5.0, max(1.0, old + delta))
        notes.append(f"{key} score changed from {_fmt(old)} to {_fmt(scores[key])}: {why}")

    if pid in _METAL_MODIFIER_PATHWAYS:
        fraction = float(modifiers["metal_fraction"])
        metals = profile.metals_mg_kg.model_dump()
        near = [
            f"{m.upper()} {_fmt(metals[m])} mg/kg"
            for m, limit in metal_limits_mg_kg.items()
            if metals[m] >= fraction * float(limit)
        ]
        if near:
            bump(
                "env_risk",
                1,
                f"{', '.join(near)} at or above {_fmt(fraction * 100)}% of the limit",
            )

    if pid in _CV_MODIFIER_PATHWAYS:
        cv = float(profile.cv_dry_kcal_kg)
        cv_high = float(modifiers["cv_high"])
        cv_low = float(modifiers["cv_low"])
        if cv >= cv_high:
            bump(
                "recovery",
                1,
                f"dry calorific value {_fmt(cv)} kcal/kg >= {_fmt(cv_high)} kcal/kg",
            )
        elif cv < cv_low:
            bump(
                "recovery",
                -1,
                f"dry calorific value {_fmt(cv)} kcal/kg < {_fmt(cv_low)} kcal/kg",
            )

    return scores, notes


def minmax_normalise(
    rows: list[dict[str, float]],
    directions: dict[str, str],
) -> list[dict[str, float]]:
    """Direction-aware min-max across the given rows; 1 = best, equal values -> 1.0."""
    out: list[dict[str, float]] = [{} for _ in rows]
    for c, d in directions.items():
        col = [r[c] for r in rows]
        lo, hi = min(col), max(col)
        for i, x in enumerate(col):
            if hi == lo:
                out[i][c] = 1.0
            elif d == "max":
                out[i][c] = (x - lo) / (hi - lo)
            else:
                out[i][c] = (hi - x) / (hi - lo)
    return out


def wsm_scores(
    normalised: list[dict[str, float]],
    weights: dict[str, float],
) -> list[float]:
    return [sum(weights[c] * n[c] for c in weights) for n in normalised]


def topsis_scores(
    rows: list[dict[str, float]],
    weights: dict[str, float],
    directions: dict[str, str],
) -> list[float]:
    """TOPSIS closeness on raw values (vector normalisation)."""
    v: list[dict[str, float]] = [{} for _ in rows]
    best: dict[str, float] = {}
    worst: dict[str, float] = {}
    for c, d in directions.items():
        denom = math.sqrt(sum(r[c] ** 2 for r in rows))
        for i, r in enumerate(rows):
            v[i][c] = weights[c] * (r[c] / denom if denom > 0 else 0.0)
        col = [vi[c] for vi in v]
        best[c], worst[c] = (max(col), min(col)) if d == "max" else (min(col), max(col))

    out: list[float] = []
    for vi in v:
        d_best = math.sqrt(sum((vi[c] - best[c]) ** 2 for c in directions))
        d_worst = math.sqrt(sum((vi[c] - worst[c]) ** 2 for c in directions))
        out.append(1.0 if d_best + d_worst == 0 else d_worst / (d_best + d_worst))
    return out


def score_matrix(
    rows: list[dict[str, float]],
    weights: dict[str, float],
    directions: dict[str, str],
) -> dict[str, Any]:
    """Return normalised rows and WSM/TOPSIS scores; a single row scores 1.0."""
    normalised = minmax_normalise(rows, directions)
    if len(rows) == 1:
        return {"normalised": normalised, "wsm": [1.0], "topsis": [1.0]}
    return {
        "normalised": normalised,
        "wsm": wsm_scores(normalised, weights),
        "topsis": topsis_scores(rows, weights, directions),
    }


def rank_indices(
    ids: list[str],
    scores: list[float],
    costs: list[float],
) -> list[int]:
    """Indices ordered by score desc, then lower cost, then id alphabetical."""
    return sorted(
        range(len(ids)),
        key=lambda i: (-round(scores[i], 12), costs[i], ids[i]),
    )


def rank_order(
    rows: list[dict[str, float]],
    ids: list[str],
    weights: dict[str, float],
    method: str,
    directions: dict[str, str],
) -> list[str]:
    """Pathway ids in ranked order under the given weights and method."""
    scored = score_matrix(rows, weights, directions)
    costs = [r.get("cost_total_inr_yr", 0.0) for r in rows]
    return [ids[i] for i in rank_indices(ids, scored[method], costs)]
