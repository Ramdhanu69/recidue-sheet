import io
import math
import zipfile

import pytest
from openpyxl import load_workbook
from openpyxl.utils import get_column_letter

from app.data_loader import CRITERIA_META, load_pathways_data, load_presets_data
from app.engine import evaluate
from app.export_xlsx import export_xlsx_bytes
from app.models import Profile

EXPECTED_SHEETS = ["Inputs", "Parameters", "Matrix", "Rejected", "Sensitivity", "Values"]


def _preset(preset_id: str) -> Profile:
    for item in load_presets_data():
        if item["id"] == preset_id:
            return Profile.model_validate(item["profile"])
    raise KeyError(preset_id)


@pytest.mark.parametrize("preset_id", ["food_processing", "textile_dyeing", "electroplating"])
@pytest.mark.parametrize("method", ["wsm", "topsis"])
def test_xlsx_structure_formulas_and_values_match_engine(preset_id: str, method: str) -> None:
    data = load_pathways_data()
    profile = _preset(preset_id)
    expected = evaluate(profile, None, method, data)
    xlsx_bytes = export_xlsx_bytes(profile, None, method, data)

    # Confirm no macros are embedded in the .xlsx archive
    with zipfile.ZipFile(io.BytesIO(xlsx_bytes)) as zf:
        names = zf.namelist()
        assert not any("vbaProject" in name for name in names)

    wb = load_workbook(io.BytesIO(xlsx_bytes), data_only=False)
    assert wb.sheetnames == EXPECTED_SHEETS

    for name in EXPECTED_SHEETS:
        ws = wb[name]
        assert ws.freeze_panes is not None
        assert any(dim.width for dim in ws.column_dimensions.values())

    # Matrix sheet: editable weights sum to 1, live SUM cell, directions, live formulas
    ws_m = wb["Matrix"]
    n_crit = len(CRITERIA_META)
    n_path = len(expected["ranking"])
    last_crit_col = get_column_letter(1 + n_crit)
    score_col_idx = 2 + n_crit
    rank_col_idx = 3 + n_crit
    score_col = get_column_letter(score_col_idx)

    weights_vals = [ws_m.cell(row=1, column=2 + i).value for i in range(n_crit)]
    assert all(isinstance(v, (int, float)) for v in weights_vals)
    assert math.isclose(sum(weights_vals), 1.0, abs_tol=1e-12)
    assert ws_m.cell(row=1, column=score_col_idx).value == f"=SUM(B1:{last_crit_col}1)"

    dirs_row = [ws_m.cell(row=2, column=2 + i).value for i in range(n_crit)]
    assert dirs_row == [c["direction"] for c in CRITERIA_META]
    assert ws_m.cell(row=3, column=1).font.bold

    raw_start = 4
    raw_end = raw_start + n_path - 1
    norm_hdr = raw_end + 2
    norm_start = norm_hdr + 1
    norm_end = norm_start + n_path - 1

    assert ws_m.cell(row=norm_hdr, column=score_col_idx).value == "Score"
    assert ws_m.cell(row=norm_hdr, column=rank_col_idx).value == "Rank"
    assert ws_m.cell(row=norm_hdr, column=score_col_idx).font.bold

    for idx, entry in enumerate(expected["ranking"]):
        raw_row = raw_start + idx
        norm_row = norm_start + idx
        assert ws_m.cell(row=raw_row, column=1).value == entry["pathway"]
        assert ws_m.cell(row=norm_row, column=1).value == f"=A{raw_row}"

        for offset, meta in enumerate(CRITERIA_META):
            col_idx = 2 + offset
            col_letter = get_column_letter(col_idx)
            raw_val = ws_m.cell(row=raw_row, column=col_idx).value
            assert math.isclose(raw_val, entry["criteria"][meta["id"]], abs_tol=1e-12)

            formula = ws_m.cell(row=norm_row, column=col_idx).value
            rng = f"${col_letter}${raw_start}:${col_letter}${raw_end}"
            x_ref = f"{col_letter}{raw_row}"
            if meta["direction"] == "max":
                want = f"=IF(MAX({rng})=MIN({rng}),1,({x_ref}-MIN({rng}))/(MAX({rng})-MIN({rng})))"
            else:
                want = f"=IF(MAX({rng})=MIN({rng}),1,(MAX({rng})-{x_ref})/(MAX({rng})-MIN({rng})))"
            assert formula == want

        score_formula = ws_m.cell(row=norm_row, column=score_col_idx).value
        rank_formula = ws_m.cell(row=norm_row, column=rank_col_idx).value
        assert score_formula == f"=SUMPRODUCT($B$1:${last_crit_col}$1,B{norm_row}:{last_crit_col}{norm_row})"
        assert rank_formula == f"=RANK({score_col}{norm_row},${score_col}${norm_start}:${score_col}${norm_end})"

    # Values sheet holds plain numeric engine scores matching evaluate()
    ws_v = wb["Values"]
    assert ws_v.cell(row=1, column=1).font.bold
    assert ws_v.max_row == 1 + n_path
    for idx, entry in enumerate(expected["ranking"]):
        r = 2 + idx
        assert ws_v.cell(row=r, column=1).value == entry["pathway"]
        assert ws_v.cell(row=r, column=2).value == entry["label"]
        assert ws_v.cell(row=r, column=3).value == entry["rank"]
        for col_idx, key in ((4, "score_wsm"), (5, "score_topsis"), (6, "score")):
            val = ws_v.cell(row=r, column=col_idx).value
            assert isinstance(val, (int, float))
            assert math.isclose(val, entry[key], abs_tol=1e-12)

    # Rejected sheet mirrors engine rejected list
    ws_r = wb["Rejected"]
    assert ws_r.max_row == 1 + len(expected["rejected"])
    for idx, item in enumerate(expected["rejected"]):
        r = 2 + idx
        assert ws_r.cell(row=r, column=1).value == item["pathway"]
        assert ws_r.cell(row=r, column=2).value == item["label"]
        assert ws_r.cell(row=r, column=3).value == item["gate"]
        assert ws_r.cell(row=r, column=4).value == item["reason"]
