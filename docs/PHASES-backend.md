# EVS_porj — Backend Phase Doc (Industrial Sludge Decision-Support Model)

Topic 41: digital model comparing treatment, reuse and disposal pathways for industrial sludge.
Deadline: Tuesday. Backend only. The UI lives in `frontend/` and is NOT touched by any agent.

## §0 Rules for every agent
- Work on `main`. Commit in the smallest atomic units: one commit per function, per test file, per data file and per route (code and its test may share a commit). Plain messages (`feat: gates`), NO trailers, NO co-author, NO session links. Stage exact paths. NEVER push.
- Do not touch `frontend/`. Do not add dependencies beyond §1.
- Engine code is pure functions: no I/O, no globals mutated. Parameter data is loaded once from `backend/app/data/*.json`.
- Every numeric parameter is an INDICATIVE ASSUMPTION (order-of-magnitude, not measured). Keep `"basis": "assumption"` on each parameter record. Never present them as sourced facts.
- Done = `ruff check .` and `python -m pytest -q` both green, run from `backend/`.

## §1 Stack and layout
Python 3.11+, FastAPI, pydantic v2, uvicorn, numpy, openpyxl, pytest, httpx, ruff.
```
backend/
  requirements.txt
  app/main.py            # FastAPI app, CORS (allow all origins), routes
  app/models.py          # pydantic request/response models
  app/data_loader.py     # loads app/data/*.json once (functools.lru_cache); engine functions receive the loaded dict as an argument, they never read files
  app/data/pathways.json # §4 table
  app/data/presets.json  # §4 presets
  app/engine/gates.py    # §5.1
  app/engine/balance.py  # §5.2-5.4 mass balance, cost, ghg
  app/engine/scoring.py  # §6
  app/engine/sensitivity.py # §7
  app/engine/__init__.py # evaluate(profile, weights, method) orchestrator
  app/export_xlsx.py     # §8
  tests/
docs/  (this file, sample-responses/, openapi.json)
```
Run: `cd backend; uvicorn app.main:app --reload --port 8000`.

## §2 API contract (frontend builds against this; do not change field names without telling Ramdhanu)
All under `/api`. JSON. Numbers are plain floats.

- `GET /health` -> `{"status":"ok"}`
- `GET /presets` -> `[{"id","label","description","profile":{...}}]`
- `GET /pathways` -> `{"pathways":[{"id","label","description","haul"}],"criteria":[{"id","label","direction":"min"|"max","unit"}],"default_weights":{...}}`
- `POST /evaluate` body `{"profile":Profile,"weights":{criterion:float}|null,"method":"wsm"|"topsis"}` (method default `wsm`) ->
```
{
 "method":"wsm", "winner":"cement_coprocessing",
 "weights":{...normalised, sum 1},
 "summary":{"wet_t":2500,"dry_t":500,"inert_frac":0.48},
 "ranking":[{
   "rank":1,"pathway":"...","label":"...",
   "score":0.91,                       // score under chosen method
   "score_wsm":0.91,"score_topsis":0.88,
   "criteria":{"cost_total_inr_yr":..,"net_ghg_tco2e_yr":..,"residue_t_yr":..,"env_risk":..,"recovery":..,"compliance":..,"maturity":..,"risk":..},
   "normalised":{ same keys, 0..1, 1 = best },
   "mass_balance":{"wet_t","dry_t","final_moisture_pct","received_t","water_removed_t","residue_t_yr","energy_mwh_yr"},
   "cost":{"pretreat","processing","haul","revenue","total","per_wet_t"},
   "notes":["..."]
 }],
 "rejected":[{"pathway","label","gate","reason"}]   // ONE entry per rejected pathway: gate = id of the first failed gate (§5.1), reason = ALL failed reasons joined with "; "
}
```
- `POST /sensitivity` body `{"profile","weights"|null,"method"}` -> `{"sweeps":{criterion:[{"t":0.0,"winner":"..","order":["..",..]},... 11 points]},"flips":[{"criterion","t","from","to"}],"robustness":{"n":1000,"seed":42,"share_first":{pathway:float},"mean_rank":{pathway:float}}}`
- `POST /export/xlsx` body same as `/evaluate` -> binary `.xlsx` (`Content-Disposition: attachment; filename=sludge-model.xlsx`)
- Validation errors -> FastAPI default 422.

### Profile
```
{"name":str,"industry":"textile"|"tannery"|"electroplating"|"food"|"pharma"|"other",
 "quantity_tpa":float>0,        # wet tonnes per year
 "moisture_pct":float 0..99,    # of wet sludge
 "organic_pct":float 0..100,    # volatile solids, % of dry solids
 "cv_dry_kcal_kg":float>=0,     # calorific value, dry basis
 "metals_mg_kg":{"cr","ni","zn","cu","pb","cd"}  # each >=0, mg/kg dry solids
 "hazardous":bool,
 "haul_distance_km":float>=0 (default 100),   # to common facilities
 "local_distance_km":float>=0 (default 20)}   # to nearby units
```

## §3 Criteria (8) and default weights
| id | direction | unit | default weight |
|---|---|---|---|
| cost_total_inr_yr | min | INR/yr | 0.25 |
| net_ghg_tco2e_yr | min | tCO2e/yr (negative = net saving) | 0.15 |
| residue_t_yr | min | t/yr to landfill | 0.10 |
| env_risk | min | score 1-5 | 0.10 |
| recovery | max | score 1-5 | 0.15 |
| compliance | max | score 1-5 | 0.15 |
| maturity | max | score 1-5 | 0.05 |
| risk | min | score 1-5 | 0.05 |

## §4 Parameter data (write to `pathways.json` exactly; ids are the API ids)
Global constants (put in `pathways.json` under `"globals"`): mech_dewater_floor_pct=75, mech_cost_inr_per_wet_t=300, thermal_cost_inr_per_t_water=1500, transport_inr_per_t_km=6, kcal_per_kg_to_mwh_per_t=0.001163, stabilisation_mass_add=1.15.

| id | label | haul | target_moisture_pct | gate_fee_inr_per_t | residue_rule | energy_eff | energy_value_inr_per_mwh | material_rev_inr_per_t_dry | ghg_direct_t_per_t_dry | avoided_ghg_t_per_mwh |
|---|---|---|---|---|---|---|---|---|---|---|
| secured_landfill | Secured landfill (after stabilisation) | common | 75 | 3500 | dry_x1.15 | 0 | 0 | 0 | 0.10 | 0 |
| incineration | Incineration | common | 50 | 9000 | inert | 0.15 | 4000 | 0 | 1.20 | 0.80 |
| cement_coprocessing | Cement kiln co-processing | common | 25 | 2500 | none | 0.60 | 1500 | 0 | 0.60 | 0.34 |
| anaerobic_digestion | Anaerobic digestion | local | 95 | 1200 | inert | 0.30 | 5000 | 0 | 0.15 | 0.80 |
| composting | Composting / land application | local | 60 | 1000 | none | 0 | 0 | 600 | 0.40 | 0 |
| brick_reuse | Brick / construction-material reuse | local | 40 | 600 | none | 0 | 0 | 300 | 0.05 | 0 |
| pyrolysis | Pyrolysis / gasification | local | 20 | 5500 | inert | 0.35 | 4000 | 0 | 0.50 | 0.80 |

`target_moisture_pct` = maximum moisture accepted at the facility inlet. `residue_rule`: `dry_x1.15` = dry_t x stabilisation_mass_add; `inert` = dry_t x inert_frac; `none` = 0.

Base qualitative scores (1-5): 
| id | env_risk | recovery | compliance | maturity | risk |
|---|---|---|---|---|---|
| secured_landfill | 3 | 1 | 3 | 5 | 2 |
| incineration | 3 | 2 | 4 | 5 | 2 |
| cement_coprocessing | 2 | 4 | 5 | 4 | 3 |
| anaerobic_digestion | 1 | 4 | 4 | 4 | 3 |
| composting | 2 | 3 | 3 | 5 | 3 |
| brick_reuse | 2 | 4 | 2 | 2 | 4 |
| pyrolysis | 2 | 4 | 3 | 2 | 4 |

Metal limits for bio/land routes (mg/kg dry, indicative, modelled on India's compost FCO limits): cd 5, cr 50, cu 300, ni 50, pb 100, zn 1000.

### 4.1 pathways.json layout (T1 creates exactly this shape and includes EVERYTHING below; T2/T3 only read it and never add keys)
```
{
 "globals": {"mech_dewater_floor_pct":75,"mech_cost_inr_per_wet_t":300,"thermal_cost_inr_per_t_water":1500,
             "transport_inr_per_t_km":6,"kcal_per_kg_to_mwh_per_t":0.001163,"stabilisation_mass_add":1.15},
 "default_weights": { the 8 weights from §3 },
 "metal_limits_mg_kg": {"cd":5,"cr":50,"cu":300,"ni":50,"pb":100,"zn":1000},
 "modifiers": {"metal_fraction":0.5,"cv_high":3500,"cv_low":1500},
 "pathways": [ {
    "id","label","description","haul","target_moisture_pct","gate_fee_inr_per_t","residue_rule",
    "energy_eff","energy_value_inr_per_mwh","material_rev_inr_per_t_dry","ghg_direct_t_per_t_dry","avoided_ghg_t_per_mwh",
    "scores": {"env_risk","recovery","compliance","maturity","risk"},
    "gates": { only the keys that apply, from: "reject_hazardous":true, "organic_pct_min", "organic_pct_max", "cv_dry_min", "quantity_tpa_min", "check_metals":true },
    "basis": "assumption" } ]
}
```
Gate values per pathway (mirror of §5.1): secured_landfill `{}`; incineration `{organic_pct_min:20}`; cement_coprocessing `{cv_dry_min:2500}`; anaerobic_digestion `{reject_hazardous:true, organic_pct_min:40, quantity_tpa_min:1000, check_metals:true}`; composting `{reject_hazardous:true, quantity_tpa_min:500, check_metals:true}`; brick_reuse `{reject_hazardous:true, organic_pct_max:35}`; pyrolysis `{organic_pct_min:35, cv_dry_min:2000, quantity_tpa_min:300}`.

### Presets (write to `presets.json`)
| id | label | quantity_tpa | moisture | organic | cv_dry | cr | ni | zn | cu | pb | cd | hazardous | industry |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| food_processing | Food-processing ETP sludge | 1200 | 82 | 78 | 4200 | 20 | 15 | 300 | 80 | 20 | 1 | false | food |
| textile_dyeing | Textile dyeing ETP sludge | 2500 | 80 | 52 | 3000 | 300 | 60 | 500 | 250 | 40 | 3 | true | textile |
| electroplating | Electroplating ETP sludge | 600 | 75 | 6 | 0 | 18000 | 9000 | 14000 | 7000 | 400 | 60 | true | electroplating |
(haul 100 km, local 20 km for all; Profile `name` = the preset label.) Descriptions: one sentence each; textile and electroplating note "classification depends on lab analysis".

## §5 Engine spec
### 5.1 Hard gates (`gates.py`). Return list of `{pathway, gate, reason}` for rejected; reason is a human sentence containing the actual numbers.
| pathway | rejected when |
|---|---|
| secured_landfill | never (always-feasible fallback) |
| incineration | organic_pct < 20 |
| cement_coprocessing | cv_dry_kcal_kg < 2500 |
| anaerobic_digestion | hazardous, or organic_pct < 40, or quantity_tpa < 1000, or any metal > limit |
| composting | hazardous, or quantity_tpa < 500, or any metal > limit |
| brick_reuse | hazardous, or organic_pct > 35 |
| pyrolysis | organic_pct < 35, or cv_dry_kcal_kg < 2000, or quantity_tpa < 300 |
Thresholds live in `pathways.json` under each pathway's `gates` (layout in §4.1); no thresholds in Python. Gate ids for the `gate` field, in this order: `reject_hazardous`, `organic_pct_min`, `organic_pct_max`, `cv_dry_min`, `quantity_tpa_min`, `metals`. Evaluate every gate for a pathway. A pathway with any failure produces exactly ONE `rejected` entry: `gate` = first failed gate id, `reason` = all failed reasons joined with "; ". Reason sentences contain the actual numbers. All thresholds are indicative assumptions.

### 5.2 Mass balance (per pathway, all tonnes per year)
Every constant below (75, 300, 1500, 6, 0.001163, 1.15) comes from `globals` in pathways.json. No numeric literals for them in code.
```
wet = quantity_tpa;  dry = wet*(1-moisture/100);  inert_frac = 1-organic/100
final_m   = min(moisture, target_moisture_pct)
received  = dry/(1-final_m/100)
water_removed = wet - received
mech_water = max(0, wet - dry/(1-max(final_m,75)/100))  if moisture>75 else 0
thermal_water = max(0, water_removed - mech_water)
residue = per residue_rule
energy_mwh = dry*cv_dry*0.001163*energy_eff
```
### 5.3 Cost (INR/yr)
```
pretreat   = (300*wet if mech_water>0 else 0) + 1500*thermal_water
km         = haul_distance_km if haul=="common" else local_distance_km
processing = received*gate_fee
haul       = received*km*6
revenue    = energy_mwh*energy_value + dry*material_rev
total      = pretreat+processing+haul-revenue ;  per_wet_t = total/wet
```
### 5.4 GHG
`net_ghg = ghg_direct*dry - energy_mwh*avoided_ghg_t_per_mwh`

### 5.5 Qualitative score modifiers (applied in scoring.py, clamp each to 1..5; thresholds 0.5/3500/1500 come from `modifiers` in pathways.json)
- anaerobic_digestion, composting: if any metal >= 50% of its limit -> env_risk +1.
- incineration, cement_coprocessing, pyrolysis: recovery +1 if cv_dry >= 3500; recovery -1 if cv_dry < 1500.
Add a human sentence to the pathway's `notes` whenever a modifier fires.

## §6 Scoring (`scoring.py`)
- Weights: use given or defaults; missing keys -> default; negatives -> 0; divide by sum; if sum is 0 use defaults.
- Min-max normalise across FEASIBLE pathways only, direction-aware: max-type `(x-min)/(max-min)`; min-type `(max-x)/(max-min)`; if max==min -> 1.0 for all.
- WSM score = sum(w_i * n_i).
- TOPSIS: vector-normalise raw values `r=x/sqrt(sum x^2)` (denominator 0 -> r=0), `v=w*r`, ideal best/worst per direction, closeness = d_worst/(d_best+d_worst), if both 0 -> 1.0. Use the raw values, not the min-max ones.
- Rank by chosen method's score descending; ties -> lower cost_total, then pathway id alphabetical.
- One feasible pathway -> score 1.0, rank 1.

## §7 Sensitivity (`sensitivity.py`)
- Sweep: for each criterion c and t in 0.0,0.1,...,1.0: w_c=t, every other weight = base_other*(1-t)/sum(base_others), where base = the request's weights after normalisation (or the defaults if none were sent). Record winner and full order. `flips` = points where winner differs from the previous t.
- Robustness: numpy `default_rng(42)`, 1000 weight vectors from Dirichlet(alpha=1 for all 8). Output share of draws each pathway ranks first and its mean rank. Deterministic for the same seed.
- Uses whichever method is requested. The sweep uses the request's weights as its base; the Monte Carlo draws its own random weights and ignores them.

## §8 Excel export (`export_xlsx.py`, openpyxl)
Sheets: `Inputs` (profile), `Parameters` (pathway table), `Matrix`, `Rejected`, `Sensitivity`, `Values`.
`Matrix`: row 1 weights (editable cells, one per criterion, plus a sum cell), row 2 direction (min/max), then one row per FEASIBLE pathway with raw criteria values, then a normalised block built with LIVE FORMULAS: `=IF(MAX(rng)=MIN(rng),1,(x-MIN(rng))/(MAX(rng)-MIN(rng)))` (min-type: `(MAX(rng)-x)/(...)`), then `Score` = SUMPRODUCT(weights, normalised row) and `Rank` = RANK(score, scores). Editing a weight in Excel must re-rank. `Matrix` always shows the weighted-sum method, whatever `method` was requested. `Values` holds the engine's computed WSM and TOPSIS scores as plain numbers for cross-checking. Header styling: bold, fixed column widths, freeze panes. No macros.

## §9 Acceptance cases
H1 (SLF): wet 1000, moisture 80, haul 100 km, secured_landfill -> dry 200, final_m 75, received 800, water_removed 200, mech_water 200, thermal 0, pretreat 300000, processing 2800000, haul 480000, revenue 0, total 3580000, residue 230, energy 0.
H2 (cement): wet 1000, moisture 80, cv_dry 3000, haul 100 km -> dry 200, received 266.6667, water_removed 733.3333, mech 200, thermal 533.3333, pretreat 1100000, processing 666666.67, haul 160000, energy 418.68 MWh, revenue 628020, total 1298646.67, residue 0, net_ghg -22.3512.
H3 (scoring, 2 criteria cost-min / recovery-max, weights .5/.5): A(100,5) B(200,3) C(300,1) -> WSM A 1.0, B 0.5, C 0.0; TOPSIS closeness A 1.0, B 0.5, C 0.0 (tolerance 1e-3).
H4: same seed -> identical robustness output across two calls.
H5 (golden presets, via `/evaluate`, wsm, default weights): food_processing winner in {anaerobic_digestion, composting}; textile_dyeing winner = cement_coprocessing; electroplating -> exactly one feasible pathway, secured_landfill, score 1.0, and rejected list has the other 6 with reasons. If a golden case fails, adjust the DATA in `pathways.json` only after telling Ramdhanu, never the formulas.

## §10 Task list (queue lines point here)
- T1 scaffold + data + models + /health /presets /pathways. Acceptance: ruff+pytest green, presets validate against the Profile model, pathways.json matches §4 exactly.
- T2 gates + mass balance + cost + ghg. Acceptance: H1, H2 pass to 1e-6 relative; gate unit test per row of §5.1.
- T3 scoring + modifiers + sensitivity + evaluate() orchestrator. Acceptance: H3, H4, single-feasible, all-equal, zero-weights, negative-cost cases pass.
- T4 API endpoints + validation + CORS + xlsx export. Acceptance: TestClient tests for every route, H5 passes, xlsx test (formulas present, weights sum 1, Values sheet equals engine).
- T5 `docs/sample-responses/<preset>.json` for the 3 presets (real engine output, `/evaluate` shape), `docs/openapi.json` dump, `backend/README.md` (run, endpoints, 3 curl examples). Acceptance: files exist, JSON parses, README commands work.
