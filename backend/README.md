# Industrial Sludge Decision-Support Backend

FastAPI backend comparing treatment, reuse, and disposal pathways for industrial sludge (mass balance, cost, GHG, hard gates, WSM/TOPSIS scoring, sensitivity analysis, and Excel export).

All numeric parameters in `app/data/pathways.json` are indicative assumptions (`"basis": "assumption"`), not measured or sourced engineering values.

## Setup and Run

From `backend/`:

```powershell
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
.\.venv\Scripts\python -m uvicorn app.main:app --reload --port 8000
```

Interactive OpenAPI docs are served at `http://127.0.0.1:8000/docs` while running. A static schema dump lives at `../docs/openapi.json` and sample `/api/evaluate` payloads for the three presets live in `../docs/sample-responses/`.

CORS is configured to allow all origins (`allow_origins=["*"]`, `allow_credentials=False`).

## Checks

From `backend/`:

```powershell
.\.venv\Scripts\python -m ruff check .
.\.venv\Scripts\python -m pytest -q
```

## Endpoints

All routes are prefixed with `/api`. Validation errors return FastAPI's default HTTP `422`.

| Method | Path | Body | Response |
| --- | --- | --- | --- |
| `GET` | `/api/health` | none | `{"status":"ok"}` |
| `GET` | `/api/presets` | none | Array of 3 preset objects (`id`, `label`, `description`, `profile`) |
| `GET` | `/api/pathways` | none | `pathways`, `criteria` (8 entries with `direction` and `unit`), and `default_weights` |
| `POST` | `/api/evaluate` | `{"profile": Profile, "weights": dict \| null, "method": "wsm" \| "topsis"}` | `method`, `winner`, normalised `weights`, `summary`, ranked feasible pathways, and `rejected` list |
| `POST` | `/api/sensitivity` | Same as `/api/evaluate` | 11-point weight `sweeps` per criterion, winner `flips`, and 1000-draw Dirichlet `robustness` (`seed: 42`) |
| `POST` | `/api/export/xlsx` | Same as `/api/evaluate` | Binary `.xlsx` workbook (`Content-Disposition: attachment; filename=sludge-model.xlsx`) with live WSM formulas on `Matrix` |

`weights` defaults to `null` (uses `default_weights` from `pathways.json`) and `method` defaults to `"wsm"`.

## curl Examples

Examples use POSIX shell quoting. On Windows PowerShell 5.1, use `curl.exe` (not the `curl` alias) and pipe the JSON body via `--data-binary "@-"` so PowerShell preserves inner double quotes.

### 1. List presets

```sh
curl -s http://127.0.0.1:8000/api/presets
```

### 2. Evaluate a sludge profile (WSM, default weights)

```sh
curl -s -X POST http://127.0.0.1:8000/api/evaluate \
  -H "Content-Type: application/json" \
  -d '{"profile":{"name":"Textile dyeing ETP sludge","industry":"textile","quantity_tpa":2500,"moisture_pct":80,"organic_pct":52,"cv_dry_kcal_kg":3000,"metals_mg_kg":{"cr":300,"ni":60,"zn":500,"cu":250,"pb":40,"cd":3},"hazardous":true,"haul_distance_km":100,"local_distance_km":20},"weights":null,"method":"wsm"}'
```

### 3. Export workbook as `.xlsx`

```sh
curl -s -X POST http://127.0.0.1:8000/api/export/xlsx \
  -H "Content-Type: application/json" \
  -d '{"profile":{"name":"Food-processing ETP sludge","industry":"food","quantity_tpa":1200,"moisture_pct":82,"organic_pct":78,"cv_dry_kcal_kg":4200,"metals_mg_kg":{"cr":20,"ni":15,"zn":300,"cu":80,"pb":20,"cd":1},"hazardous":false,"haul_distance_km":100,"local_distance_km":20},"weights":null,"method":"wsm"}' \
  -o sludge-model.xlsx
```
