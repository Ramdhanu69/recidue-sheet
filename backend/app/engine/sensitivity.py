from typing import Any

import numpy as np

from app.engine import build_rows
from app.engine.scoring import DIRECTIONS, normalise_weights, rank_order
from app.models import Profile

SWEEP_TS = [i / 10 for i in range(11)]


def sweep_weights(base: dict[str, float], criterion: str, t: float) -> dict[str, float]:
    """w_c = t; others share (1 - t) in proportion to their base weights.

    If every other base weight is 0, (1 - t) is split equally among them.
    """
    others = [k for k in base if k != criterion]
    total = sum(base[k] for k in others)
    w = {criterion: t}
    for k in others:
        share = base[k] / total if total > 0 else 1 / len(others)
        w[k] = share * (1 - t)
    return w


def run_sweeps(
    rows: list[dict[str, float]],
    ids: list[str],
    base: dict[str, float],
    method: str,
) -> tuple[dict[str, list[dict[str, Any]]], list[dict[str, Any]]]:
    sweeps: dict[str, list[dict[str, Any]]] = {}
    flips: list[dict[str, Any]] = []
    for c in DIRECTIONS:
        points: list[dict[str, Any]] = []
        for t in SWEEP_TS:
            order = rank_order(rows, ids, sweep_weights(base, c, t), method, DIRECTIONS)
            if points and points[-1]["winner"] != order[0]:
                flips.append(
                    {"criterion": c, "t": t, "from": points[-1]["winner"], "to": order[0]}
                )
            points.append({"t": t, "winner": order[0], "order": order})
        sweeps[c] = points
    return sweeps, flips


def run_robustness(
    rows: list[dict[str, float]],
    ids: list[str],
    method: str,
    n: int = 1000,
    seed: int = 42,
) -> dict[str, Any]:
    """Monte Carlo over Dirichlet(1,...,1) weights; share ranked first and mean rank."""
    rng = np.random.default_rng(seed)
    draws = rng.dirichlet(np.ones(len(DIRECTIONS)), size=n)
    first = dict.fromkeys(ids, 0)
    rank_sum = dict.fromkeys(ids, 0)
    for draw in draws:
        w = dict(zip(DIRECTIONS, (float(x) for x in draw), strict=True))
        order = rank_order(rows, ids, w, method, DIRECTIONS)
        first[order[0]] += 1
        for pos, pid in enumerate(order, start=1):
            rank_sum[pid] += pos
    return {
        "n": n,
        "seed": seed,
        "share_first": {p: first[p] / n for p in ids},
        "mean_rank": {p: rank_sum[p] / n for p in ids},
    }


def sensitivity(
    profile: Profile,
    weights: dict[str, float] | None,
    method: str,
    data: dict[str, Any],
) -> dict[str, Any]:
    """Return the /sensitivity payload: weight sweeps, flips and robustness."""
    base = normalise_weights(weights, data["default_weights"])
    records, _ = build_rows(profile, data)
    rows = [r["criteria"] for r in records]
    ids = [r["pathway"] for r in records]
    sweeps, flips = run_sweeps(rows, ids, base, method)
    return {
        "sweeps": sweeps,
        "flips": flips,
        "robustness": run_robustness(rows, ids, method),
    }
