# Install material for the dualloop brain, frontend and deploy batch (read by the planner, not by builders)

Two files are installed from this document. Replace __BASE__ with `git rev-parse --short HEAD`.
This batch supersedes the finished backend batch; the project file below covers both halves of the repo.

## FILE 1: C:\codes\GeminiCLIbrain\projects\EVS_porj.md  (overwrite fully with the text between the lines)
-----8<-----
# Project: EVS_porj

- **Local Path:** `C:\codes\EVS_porj`
- **Goal:** Industrial sludge decision-support model (college EVS mini project). Backend is finished (FastAPI engine). This batch builds the deployable UI: a Vite + React + TypeScript drafting-sheet app with two modes (Blueprint tool and a three.js Implementation world) and the Vercel deploy files so one push to main ships frontend and API together.
- **Stack:** Backend: Python 3.11+, FastAPI, pydantic v2, numpy, openpyxl, pytest, ruff (use backend\.venv\Scripts\python, run from backend/ unless a task says otherwise). Frontend: Node, Vite, React 18, TypeScript strict, three (lazy chunk only), vitest, @testing-library/react, Playwright (T9 only), plain CSS, hand-drawn SVG. No other dependencies.
- **Branch / Git Rules:** main only. Smallest atomic commits (one feature or function each), plain messages, zero AI attribution, never push. Stage exact paths. Ignore node_modules, dist, .venv, .claude, caches, test-results, playwright-report.
- **Source-of-Truth Docs:** docs/PHASES-frontend.md (this batch), docs/PHASES-backend.md sec 2 (frozen API contract), docs/openapi.json, docs/sample-responses/*.json.
- **Protected Files / Invariants:** Do not edit backend/ (only T1 may add files outside it: api/, requirements.txt, vercel.json, .vercelignore). Never rename or reshape API fields. Never change pathways.json, presets.json or formulas. Every number on screen comes from an API response; parameters are indicative assumptions and the UI must say so. No dependency beyond the stack above.
-----8<-----

## FILE 2: C:\codes\GeminiCLIbrain\changes\EVS_porj.md  (overwrite fully; the FIRST line must be written LAST, see rule below)
-----8<-----
Queue-Status: READY
Review: OPUS   # T4 and T7 are Opus tasks; the runner ignores this header, so do the final review by hand in tab 1 after DONE
Base-Commit: __BASE__

# Changes Brain: EVS_porj

## Task Queue
- [ ] [AGY] T1 Deploy scaffolding per docs/PHASES-frontend.md sec 1: api/index.py (adds backend/ to sys.path, exposes app from app.main), root requirements.txt (runtime only: fastapi, pydantic>=2, numpy, openpyxl), vercel.json (buildCommand, outputDirectory frontend/dist, rewrite /api/(.*) to /api/index, functions includeFiles backend/app/data/** and excludeFiles), .vercelignore, and a test at deploy_tests/test_entry.py (never inside api/, every file there is deployed as a function) that imports api.index from the repo root and checks 200 on /api/health and /api/presets with TestClient. Acceptance: that test and the existing backend pytest both pass via backend\.venv, ruff clean.
- [ ] [AGY] T2 Scaffold frontend/ per sec 2 and sec 3: Vite React TS strict, package.json scripts (dev, build, test), Vite proxy /api to 127.0.0.1:8000, tokens.css, type.css, sheet.css, font links in index.html, Sheet, Corners, TitleBlock, Dimension components, vitest config and one render smoke test. Acceptance: npm ci, npm run build and npm test all succeed.
- [ ] [AGY] T3 Implement api/client.ts and api/types.ts (hand-written from docs/openapi.json), state/store.ts, and lib/format.ts, lib/rank.ts, lib/matrix.ts, lib/robust.ts per sec 5 and sec 8, with vitest tests that load docs/sample-responses/*.json as fixtures (rounding, Indian grouping, matrix ordering, rank, robustness verdict thresholds 80 and 60, weight normalisation). Acceptance: npm test and npm run build pass.
- [ ] [OPUS] T4 Implement lib/flow.ts (pure Sankey layout, no library) and blueprint/FlowDiagram.tsx per sec 5.2, including rejected hatched stubs with gate tags, hover and focus highlighting, keyboard access, and tests for the invariants (inflow equals outflow within 1e-6, no overlap, minimum ribbon width, single-feasible case, all three presets). Acceptance: npm test and npm run build pass and the diagram renders from each sample response.
- [ ] [AGY] T5 Implement blueprint/InputPanel.tsx, Weights.tsx (8 normalised sliders, reset, WSM/TOPSIS toggle), debounced auto-evaluate with AbortController and dimmed previous result, sheet/ModeSwitch.tsx with ?mode= and B/I keys and a lazy-loaded Implementation stub, Honesty.tsx with the parameter table panel, and the xlsx export button per sec 4, 5.1, 5.6. Acceptance: npm test and npm run build pass; with the backend running, changing a preset updates the winner.
- [ ] [AGY] T6 Implement blueprint/Matrix.tsx (real table, bars, hatched rejected columns, both scores, disagreement line, header sort), Robustness.tsx (Monte Carlo bars, sweep small multiples, verdict sentence with its rule), Detail.tsx (mass balance, cost, GHG, notes, basis) and the empty, single-feasible and error states per sec 5.3 to 5.5 and 5.7. Acceptance: npm test and npm run build pass; component tests cover single-feasible and error states.
- [ ] [OPUS] T7 Implement the Implementation mode per sec 6: implementation/plants.ts (7 procedural low-poly plants from primitives), scene.ts, World.tsx (lazy chunk, winner ring and beacon, rejected hatched pad, drag rotate, zoom limits, fly-to on select, Esc to return, hidden accessible plant list, reduced-motion, DPR cap, full disposal, WebGL fallback to Blueprint) and labels.ts (projected HTML labels), driven only by the store result. Acceptance: npm run build passes with three only in the lazy chunk, tests cover the pure helpers (placement, label projection math, state to visual mapping), and switching mode keeps the result without refetching.
- [ ] [AGY] T8 Implement sheet/Loader.tsx per sec 7 (real progress, iris open, 6s cap, sessionStorage skip), then the responsive pass (1280, 1024, 390; drawer below 900), reduced-motion and keyboard and focus-ring pass, aria-live winner line, bundle size check (entry chunk under 250 KB gzipped), and frontend/README.md (run, build, deploy steps, mode switch). Acceptance: npm test and npm run build pass; README lists measured entry chunk size.
- [ ] [AGY] T9 Add Playwright e2e per sec 9 T9: start backend and frontend, for each preset assert the winner (food anaerobic_digestion, textile cement_coprocessing, electroplating secured_landfill), toggle both modes, save screenshots to docs/screens/<preset>-<mode>.png. Acceptance: if browsers install, npx playwright test passes and the 6 screenshots exist; if they cannot be installed, say exactly why in the report and leave the test file committed.

<!-- AUTO-GIT-SNAPSHOT-START -->
<!-- AUTO-GIT-SNAPSHOT-END -->
-----8<-----

Rule: the runner starts the moment it sees `Queue-Status: READY`. Write the file with `Queue-Status: IDLE` first, then make a separate final edit that changes only that line to READY.
