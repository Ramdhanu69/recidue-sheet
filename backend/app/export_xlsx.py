import io
import json
from typing import Any

from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.worksheet import Worksheet

from app.data_loader import CRITERIA_META
from app.engine import evaluate
from app.engine.sensitivity import sensitivity
from app.models import Profile

_BOLD = Font(bold=True)
_HEADER_FILL = PatternFill(fill_type="solid", fgColor="D9E1F2")
_INPUT_FILL = PatternFill(fill_type="solid", fgColor="FFF2CC")


def _style_row(ws: Worksheet, row_idx: int, col_count: int, fill: PatternFill | None = None) -> None:
    for col_idx in range(1, col_count + 1):
        cell = ws.cell(row=row_idx, column=col_idx)
        cell.font = _BOLD
        if fill is not None:
            cell.fill = fill


def _set_widths(ws: Worksheet, widths: list[float]) -> None:
    for col_idx, width in enumerate(widths, start=1):
        ws.column_dimensions[get_column_letter(col_idx)].width = width


def _write_inputs_sheet(
    ws: Worksheet,
    profile: Profile,
    method: str,
    summary: dict[str, float],
) -> None:
    ws.append(["Field", "Value", "Unit / Notes"])
    _style_row(ws, 1, 3, _HEADER_FILL)

    rows: list[tuple[str, Any, str]] = [
        ("name", profile.name, "Sludge profile name"),
        ("industry", profile.industry, "textile|tannery|electroplating|food|pharma|other"),
        ("quantity_tpa", profile.quantity_tpa, "wet t/yr"),
        ("moisture_pct", profile.moisture_pct, "% of wet sludge"),
        ("organic_pct", profile.organic_pct, "volatile solids, % of dry solids"),
        ("cv_dry_kcal_kg", profile.cv_dry_kcal_kg, "kcal/kg dry basis"),
        ("hazardous", profile.hazardous, "boolean"),
        ("haul_distance_km", profile.haul_distance_km, "km to common facilities"),
        ("local_distance_km", profile.local_distance_km, "km to local units"),
    ]
    for metal, value in profile.metals_mg_kg.model_dump().items():
        rows.append((f"metals_mg_kg.{metal}", value, "mg/kg dry solids"))
    rows.extend(
        [
            ("requested_method", method, "wsm|topsis (Matrix always shows WSM)"),
            ("summary.wet_t", summary["wet_t"], "wet t/yr"),
            ("summary.dry_t", summary["dry_t"], "dry t/yr"),
            ("summary.inert_frac", summary["inert_frac"], "fraction of dry solids"),
        ]
    )
    for field, value, note in rows:
        ws.append([field, value, note])

    _set_widths(ws, [24, 30, 44])
    ws.freeze_panes = "A2"


def _write_parameters_sheet(ws: Worksheet, data: dict[str, Any]) -> None:
    headers = [
        "id",
        "label",
        "haul",
        "target_moisture_pct",
        "gate_fee_inr_per_t",
        "residue_rule",
        "energy_eff",
        "energy_value_inr_per_mwh",
        "material_rev_inr_per_t_dry",
        "ghg_direct_t_per_t_dry",
        "avoided_ghg_t_per_mwh",
        "env_risk",
        "recovery",
        "compliance",
        "maturity",
        "risk",
        "gates",
        "basis",
    ]
    ws.append(headers)
    _style_row(ws, 1, len(headers), _HEADER_FILL)

    for p in data["pathways"]:
        scores = p["scores"]
        ws.append(
            [
                p["id"],
                p["label"],
                p["haul"],
                p["target_moisture_pct"],
                p["gate_fee_inr_per_t"],
                p["residue_rule"],
                p["energy_eff"],
                p["energy_value_inr_per_mwh"],
                p["material_rev_inr_per_t_dry"],
                p["ghg_direct_t_per_t_dry"],
                p["avoided_ghg_t_per_mwh"],
                scores["env_risk"],
                scores["recovery"],
                scores["compliance"],
                scores["maturity"],
                scores["risk"],
                json.dumps(p["gates"], sort_keys=True),
                p["basis"],
            ]
        )

    ws.append([])
    for section_title, mapping in (
        ("Globals", data["globals"]),
        ("Metal limits (mg/kg dry)", data["metal_limits_mg_kg"]),
        ("Modifiers", data["modifiers"]),
    ):
        ws.append([section_title, "Value"])
        _style_row(ws, ws.max_row, 2, _HEADER_FILL)
        for key, value in mapping.items():
            ws.append([key, value])
        ws.append([])

    _set_widths(
        ws,
        [22, 34, 10, 18, 18, 14, 12, 22, 24, 22, 22, 10, 10, 12, 10, 8, 42, 12],
    )
    ws.freeze_panes = "B2"


def _write_matrix_sheet(ws: Worksheet, eval_result: dict[str, Any]) -> None:
    crit_ids = [c["id"] for c in CRITERIA_META]
    directions = [c["direction"] for c in CRITERIA_META]
    n_crit = len(crit_ids)
    last_crit_col = get_column_letter(1 + n_crit)  # I for 8 criteria
    score_col_idx = 2 + n_crit  # J
    rank_col_idx = 3 + n_crit  # K
    score_col = get_column_letter(score_col_idx)

    # Row 1: editable weights + live SUM cell
    weights_row: list[Any] = ["Weights"]
    weights_row.extend(eval_result["weights"][c] for c in crit_ids)
    weights_row.append(f"=SUM(B1:{last_crit_col}1)")
    weights_row.append("Sum of weights")
    ws.append(weights_row)
    _style_row(ws, 1, 1)
    for col_idx in range(2, 2 + n_crit):
        cell = ws.cell(row=1, column=col_idx)
        cell.fill = _INPUT_FILL
        cell.number_format = "0.000"
    sum_cell = ws.cell(row=1, column=score_col_idx)
    sum_cell.font = _BOLD
    sum_cell.number_format = "0.000"
    ws.cell(row=1, column=rank_col_idx).font = _BOLD

    # Row 2: optimisation direction (min/max)
    dir_row: list[Any] = ["Direction", *directions, "", ""]
    ws.append(dir_row)
    _style_row(ws, 2, 1)

    # Row 3: raw criteria headers
    ws.append(["Pathway (raw)", *crit_ids, "", ""])
    _style_row(ws, 3, rank_col_idx, _HEADER_FILL)

    ranking = eval_result["ranking"]
    raw_start = 4
    for entry in ranking:
        row_vals = [entry["pathway"], *(entry["criteria"][c] for c in crit_ids)]
        ws.append(row_vals)
        cur = ws.max_row
        for col_idx in range(2, 2 + n_crit):
            ws.cell(row=cur, column=col_idx).number_format = "#,##0.00"
    raw_end = raw_start + len(ranking) - 1

    # Blank separator row, then live-formula normalised block (always WSM)
    ws.append([])
    ws.append(["Pathway (normalised)", *crit_ids, "Score", "Rank"])
    norm_hdr = ws.max_row
    _style_row(ws, norm_hdr, rank_col_idx, _HEADER_FILL)

    norm_start = norm_hdr + 1
    norm_end = norm_start + len(ranking) - 1
    for idx in range(len(ranking)):
        raw_row = raw_start + idx
        norm_row = norm_start + idx
        formulas: list[Any] = [f"=A{raw_row}"]
        for offset, direction in enumerate(directions):
            col_letter = get_column_letter(2 + offset)
            rng = f"${col_letter}${raw_start}:${col_letter}${raw_end}"
            x_ref = f"{col_letter}{raw_row}"
            if direction == "max":
                expr = f"=IF(MAX({rng})=MIN({rng}),1,({x_ref}-MIN({rng}))/(MAX({rng})-MIN({rng})))"
            else:
                expr = f"=IF(MAX({rng})=MIN({rng}),1,(MAX({rng})-{x_ref})/(MAX({rng})-MIN({rng})))"
            formulas.append(expr)
        formulas.append(f"=SUMPRODUCT($B$1:${last_crit_col}$1,B{norm_row}:{last_crit_col}{norm_row})")
        formulas.append(f"=RANK({score_col}{norm_row},${score_col}${norm_start}:${score_col}${norm_end})")
        ws.append(formulas)
        for col_idx in range(2, score_col_idx + 1):
            ws.cell(row=norm_row, column=col_idx).number_format = "0.000"
        ws.cell(row=norm_row, column=rank_col_idx).number_format = "0"

    _set_widths(ws, [24, *([18] * n_crit), 14, 14])
    ws.freeze_panes = "B4"


def _write_rejected_sheet(ws: Worksheet, rejected: list[dict[str, str]]) -> None:
    ws.append(["pathway", "label", "gate", "reason"])
    _style_row(ws, 1, 4, _HEADER_FILL)
    for item in rejected:
        ws.append([item["pathway"], item["label"], item["gate"], item["reason"]])

    _set_widths(ws, [22, 34, 20, 72])
    ws.freeze_panes = "A2"


def _write_sensitivity_sheet(
    ws: Worksheet,
    sens_result: dict[str, Any],
    method: str,
) -> None:
    rob = sens_result["robustness"]
    ws.append(["Robustness", "Value", "Notes"])
    _style_row(ws, 1, 3, _HEADER_FILL)
    ws.append(["method", method, "Method used for sweeps, flips, and robustness"])
    ws.append(["n", rob["n"], "Monte Carlo Dirichlet(1,...,1) draws"])
    ws.append(["seed", rob["seed"], "Deterministic RNG seed"])
    ws.append([])

    ws.append(["pathway", "share_first", "mean_rank"])
    _style_row(ws, ws.max_row, 3, _HEADER_FILL)
    for pid, share in rob["share_first"].items():
        ws.append([pid, share, rob["mean_rank"][pid]])
        cur = ws.max_row
        ws.cell(row=cur, column=2).number_format = "0.000"
        ws.cell(row=cur, column=3).number_format = "0.000"
    ws.append([])

    ws.append(["Flips", "t", "from", "to"])
    _style_row(ws, ws.max_row, 4, _HEADER_FILL)
    for flip in sens_result["flips"]:
        ws.append([flip["criterion"], flip["t"], flip["from"], flip["to"]])
    ws.append([])

    ws.append(["Sweep criterion", "t", "winner", "order"])
    _style_row(ws, ws.max_row, 4, _HEADER_FILL)
    for criterion, points in sens_result["sweeps"].items():
        for pt in points:
            ws.append([criterion, pt["t"], pt["winner"], ", ".join(pt["order"])])

    _set_widths(ws, [24, 14, 24, 68])
    ws.freeze_panes = "A2"


def _write_values_sheet(ws: Worksheet, eval_result: dict[str, Any]) -> None:
    ws.append(["pathway", "label", "rank", "score_wsm", "score_topsis", "score"])
    _style_row(ws, 1, 6, _HEADER_FILL)
    for entry in eval_result["ranking"]:
        ws.append(
            [
                entry["pathway"],
                entry["label"],
                entry["rank"],
                entry["score_wsm"],
                entry["score_topsis"],
                entry["score"],
            ]
        )
        cur = ws.max_row
        for col_idx in (4, 5, 6):
            ws.cell(row=cur, column=col_idx).number_format = "0.000000"

    _set_widths(ws, [24, 36, 8, 14, 14, 14])
    ws.freeze_panes = "A2"


def build_workbook(
    profile: Profile,
    weights: dict[str, float] | None,
    method: str,
    data: dict[str, Any],
) -> Workbook:
    """Build the multi-sheet decision-support workbook with live Matrix formulas."""
    eval_result = evaluate(profile, weights, method, data)
    sens_result = sensitivity(profile, weights, method, data)

    wb = Workbook()
    ws_inputs = wb.active
    assert ws_inputs is not None
    ws_inputs.title = "Inputs"
    _write_inputs_sheet(ws_inputs, profile, method, eval_result["summary"])

    _write_parameters_sheet(wb.create_sheet("Parameters"), data)
    _write_matrix_sheet(wb.create_sheet("Matrix"), eval_result)
    _write_rejected_sheet(wb.create_sheet("Rejected"), eval_result["rejected"])
    _write_sensitivity_sheet(wb.create_sheet("Sensitivity"), sens_result, method)
    _write_values_sheet(wb.create_sheet("Values"), eval_result)
    return wb


def export_xlsx_bytes(
    profile: Profile,
    weights: dict[str, float] | None,
    method: str,
    data: dict[str, Any],
) -> bytes:
    """Serialise the decision-support workbook to in-memory .xlsx bytes."""
    wb = build_workbook(profile, weights, method, data)
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()
