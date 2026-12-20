# Install material for the dualloop brain (read by the planner, not by builders)

Two files are installed from this document. Replace __BASE__ with `git rev-parse --short HEAD`.

## FILE 1: C:\codes\GeminiCLIbrain\projects\EVS_porj.md  (overwrite fully with the text between the lines)
-----8<-----
# Project: EVS_porj

- **Local Path:** `C:\codes\EVS_porj`
- **Goal:** Backend for an industrial sludge decision-support model (college EVS mini project). The frontend is built separately by Ramdhanu.
- **Stack:** Python 3.11+, FastAPI, pydantic v2, numpy, openpyxl, pytest, ruff. All commands run from backend/ using backend\.venv\Scripts\python (T1 creates the venv).
- **Branch / Git Rules:** main only. Smallest atomic commits, plain messages, zero AI attribution, never push. Stage exact paths. Ignore .venv, .claude, caches.
- **Source-of-Truth Docs:** docs/PHASES-backend.md (spec, API contract, parameter tables, test cases)
- **Protected Files / Invariants:** Never touch frontend/. Never rename API fields (sec 2). Never change parameter values in pathways.json or the formulas without Ramdhanu's approval. No dependencies beyond sec 1.
-----8<-----

## FILE 2: C:\codes\GeminiCLIbrain\changes\EVS_porj.md  (overwrite fully; the FIRST line must be written LAST, see rule below)
-----8<-----
Queue-Status: READY
Review: OPUS   # scoring math and gate thresholds are judgement calls; this runner ignores it, so review by hand in tab 1
Base-Commit: __BASE__

# Changes Brain: EVS_porj

## Task Queue
- [ ] [AGY] T1 Scaffold backend/ per docs/PHASES-backend.md sec 1-4 and sec 10: backend\.venv and requirements.txt (install it), .gitignore (.venv, .claude, __pycache__, .pytest_cache, .ruff_cache), pydantic models, pathways.json and presets.json copied verbatim from sec 4, routes /api/health /api/presets /api/pathways, tests. Acceptance: ruff and pytest green via the venv.
- [ ] [AGY] T2 Implement engine/gates.py and engine/balance.py (mass balance, cost, ghg) exactly per sec 5.1-5.4, gate thresholds read from pathways.json, with tests for cases H1 and H2 and one test per gate row (sec 9, sec 10). Acceptance: ruff and pytest green.
- [ ] [OPUS] T3 Implement engine/scoring.py (modifiers sec 5.5, min-max, WSM, TOPSIS, tie-break), engine/sensitivity.py and the evaluate() orchestrator in engine/__init__.py per sec 6 and sec 7, with tests for H3, H4, single-feasible, all-equal, zero-weights, negative-cost. Acceptance: ruff and pytest green.
- [ ] [AGY] T4 Implement /api/evaluate /api/sensitivity /api/export/xlsx per sec 2 and sec 8 with request validation and CORS, and tests for every route, H5 golden presets and the xlsx (formulas present, weights sum 1, Values sheet equals engine). Acceptance: ruff and pytest green.
- [ ] [AGY] T5 Generate docs/sample-responses/<preset>.json for the 3 presets from real engine output, dump docs/openapi.json, write backend/README.md (run, endpoints, 3 curl examples). Acceptance: files exist, JSON parses.

<!-- AUTO-GIT-SNAPSHOT-START -->
<!-- AUTO-GIT-SNAPSHOT-END -->
-----8<-----

Rule: the runner starts the moment it sees `Queue-Status: READY`. Write the file with `Queue-Status: IDLE` first, then make a separate final edit that changes only that line to READY.
