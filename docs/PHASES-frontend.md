# PHASES-frontend: the UI, the Vercel deploy, and the two-mode sheet

Source of truth for every agent working on `frontend/` and the deploy files. Read it fully before any task.
The backend contract lives in `docs/PHASES-backend.md` sec 2 and is frozen. Ground truth for response shapes:
`docs/openapi.json` and `docs/sample-responses/*.json`. If this file and the backend spec disagree about the API, the backend spec wins.

## 0. Rules for agents (non-negotiable)

1. Work on `main` only. Commit in the smallest atomic unit: one feature or one function per commit, plain imperative messages (`feat: add flow diagram layout`). No AI attribution of any kind (no Co-Authored-By, no "Generated with", no session links). Never push. Stage exact paths, never `git add .` or `-A`.
2. Never edit anything under `backend/` except where a task names the file. Never rename or reshape an API field. Never change parameter values or formulas.
3. Do not invent numbers. Every number on screen comes from an API response. The cost and threshold parameters are indicative assumptions (`"basis":"assumption"`); the UI must say so in a persistent, visible note (sec 5.6).
4. No new dependency beyond sec 2. If something seems to need one, stop and report it in the final line instead of adding it.
5. Each task ends only when its acceptance line passes. Run the checks yourself and paste the result into the report. Do not claim a pass you did not run.
6. Ignore: `node_modules/`, `dist/`, `.venv/`, `.claude/`, caches, `test-results/`, `playwright-report/`.

## 1. Architecture and the deployment decision

One Vercel project serves everything from the repo root:

- `frontend/` builds with Vite to `frontend/dist` (static files).
- `api/index.py` is a thin Vercel Python function that imports the existing FastAPI `app` from `backend/app/main.py`. The app already prefixes every route with `/api`, so the browser calls the same origin (`/api/...`), no CORS and no environment variables are needed.
- Why this and not Render, Railway or Fly: one URL, one push, no cold-start sleep, no second account, Vercel is already connected, and a push to `main` redeploys automatically.
- Local development: `uvicorn app.main:app --port 8000` in `backend/`, and `npm run dev` in `frontend/` with a Vite proxy `/api -> http://127.0.0.1:8000`. The client code always uses the relative base `/api`.

Deploy files (task T1):

- `api/index.py`: add `backend/` to `sys.path`, then `from app.main import app` (the name `app` must be exposed).
- `requirements.txt` at the repo root, runtime only: `fastapi`, `pydantic>=2`, `numpy`, `openpyxl`. Leave `backend/requirements.txt` (dev tools) untouched.
- `vercel.json`:
  - `buildCommand`: `cd frontend && npm ci && npm run build`
  - `outputDirectory`: `frontend/dist`
  - `rewrites`: `/api/(.*)` to `/api/index`
  - `functions`: `api/index.py` with `includeFiles: "backend/app/data/**"` (the JSON parameter tables are read at runtime and would otherwise be left out of the bundle) and `excludeFiles: "{frontend,docs,backend/tests}/**"`.
- `.vercelignore`: `frontend/node_modules`, `backend/.venv`, `**/__pycache__`, `docs/sample-responses`.

The human does the last mile (agents never push): push `main` to GitHub, import the repo in Vercel, framework preset Other, root directory the repo root. Nothing else to configure.

## 2. Frontend stack (fixed)

Vite, React 18, TypeScript (strict), `three` (only inside the Implementation chunk), `vitest`, `@testing-library/react`, `jsdom`, `@playwright/test` (T9 only). No UI kit, no Tailwind, no chart library, no state library. Plain CSS files with CSS variables. Every chart and diagram is hand-drawn SVG. This is deliberate: the look must not resemble a dashboard template.

Layout:

```
frontend/
  index.html
  package.json  vite.config.ts  tsconfig.json  vitest.config.ts
  src/
    main.tsx  App.tsx
    api/        client.ts  types.ts        (types written by hand from docs/openapi.json)
    state/      store.ts                   (one reducer + context; no library)
    lib/        format.ts  flow.ts  matrix.ts  robust.ts  rank.ts   (pure functions, all unit-tested)
    styles/     tokens.css  sheet.css  type.css
    sheet/      Sheet.tsx  Corners.tsx  TitleBlock.tsx  ModeSwitch.tsx  Loader.tsx  Dimension.tsx
    blueprint/  InputPanel.tsx  Weights.tsx  FlowDiagram.tsx  Matrix.tsx  Robustness.tsx  Detail.tsx  Honesty.tsx
    implementation/  World.tsx  scene.ts  plants.ts  labels.ts   (lazy chunk)
  tests/        (vitest) fixtures read from ../docs/sample-responses
  e2e/          (playwright, T9)
```

## 3. Design system (taken from the chosen Framer template, rebuilt standalone)

The product is an engineer's drafting sheet. It is not a dashboard: no cards with drop shadows, no rounded KPI tiles, no gradient headers.

Tokens (`tokens.css`):

| Token | Value |
|---|---|
| `--plaster` | `rgb(238,235,228)` page |
| `--surface` | `rgb(248,246,241)` raised paper |
| `--ink` | `rgb(20,22,25)` |
| `--ink-64` / `--ink-46` | `rgba(20,22,25,.64)` / `.46` |
| `--line` / `--line-soft` | `rgba(20,22,25,.12)` / `.06` |
| `--verdigris` | `rgb(23,128,109)` the only accent (winner, active, progress) |
| `--verdigris-text` | `rgb(15,107,90)` |
| `--verdigris-wash` | `rgba(23,128,109,.10)` |
| `--night` | `rgb(16,24,38)` Implementation-mode backdrop |
| `--reject` | `rgba(20,22,25,.30)` rejected pathways, always with a hatch pattern |

Type: headings and big numerals in Instrument Serif 400 (negative letter-spacing); everything else General Sans 400/500; numbers in tables use `font-variant-numeric: tabular-nums`. Load Instrument Serif from Google Fonts and General Sans from Fontshare in `index.html` with `display=swap`; fall back to `Georgia` and `system-ui`. Scale: 128 / 84 / 54 / 32 serif; 20 lead, 16 body, 14 small, 13 meta, 12 eyebrow (uppercase, 0.08em).

Sheet chrome (always present, in both modes): a 40px minor and 200px major hairline grid behind everything; crop marks in the four corners; title block top-left (`Industrial Sludge · Sheet 01`, with the active profile name beneath); top-right sheet info (`Sheet 01, Blueprint` or `Sheet 02, Implementation`, `Scale 1 : n`, preset name); bottom-left a large serif readout (the winner's score, or loading percent). Dimension lines with end ticks are used for real quantities (tonnes per year of the input, distance to the plant). Corner radius is 0 everywhere except the mode switch (full pill).

Motion: 150 to 400ms, ease-out only. Honour `prefers-reduced-motion` (no auto-rotate, no fly-to, instant transitions).

## 4. The mode switch ("Blueprint" and "Implementation")

A segmented pill, top-centre of the sheet, always visible. Both modes read the same `result` from the store, so switching never refetches. The mode is mirrored to `?mode=blueprint|implementation` (shareable, default blueprint) and to the keys `B` and `I` (ignored while typing in an input). Switching crossfades over 400ms; the title block, grid and corner marks stay put so the sheet feels like one object that changes drawings.

- **Blueprint** is the working tool: inputs, flow diagram, decision matrix, robustness, detail, export.
- **Implementation** shows the same answer as a 3D world: 7 plants on a small planet. It has no inputs of its own; a slim read-only strip shows the profile name and a "Back to Blueprint to change inputs" link.
- If WebGL is unavailable or the chunk fails, stay in Blueprint and show a one-line notice. Never a blank screen.

## 5. Blueprint mode

### 5.1 Input panel (left, 320px, hairline-bordered, no card shadow)
- Preset chips from `GET /api/presets` (food_processing, textile_dyeing, electroplating) plus "Custom". Choosing a preset fills the form.
- Fields per the profile in backend sec 2: name, industry, quantity_tpa, moisture_pct, organic_pct, cv_dry_kcal_kg, six metals (cr, ni, zn, cu, pb, cd) in mg/kg, hazardous, haul_distance_km, local_distance_km. Number inputs, client-side range checks mirroring the backend validation; invalid fields show an inline hairline-red note and block the request.
- Weights: 8 sliders (criteria and defaults from `GET /api/pathways`), live-normalised to sum 1, each shows its percent, a reset button, and the label "weights are yours, the model re-ranks live". Method toggle WSM / TOPSIS.
- Evaluate is automatic: debounce 250ms after any change, cancel stale requests (AbortController), keep the previous result dimmed while loading.

### 5.2 Flow diagram (the signature view)
A horizontal Sankey-style SVG. Left: one block "Sludge, {quantity_tpa} t/yr" with a dimension line. Middle: the 7 pathway nodes in rank order. Right: the three outputs per pathway taken from `mass_balance` (as the API names them: residue/disposal, recovered product or energy, losses). Ribbon width is proportional to tonnes. Rejected pathways stay in the diagram as hatched, desaturated stubs ending in a small "gate" tag with the reason text; they carry no flow. Hover or focus a pathway: its ribbon turns verdigris, everything else fades to 25%. The winner is labelled with a serif numeral `1` and a verdigris dimension bracket. The layout is computed by the pure function `lib/flow.ts` (no layout library). Invariants, unit-tested: ribbons into a node sum to its input, ribbons out sum to its input within 1e-6, no overlap, all ribbon widths >= 1px when flow > 0.

### 5.3 Decision matrix
Rows are the 8 criteria, columns are pathways in rank order. Each cell shows the raw value (rounded) and a thin horizontal bar for the `normalised` value (0..1). The winner column has a verdigris wash. Rejected columns are hatched and show the gate in the header. A footer row shows the score. Always show **both** `score_wsm` and `score_topsis`, label which one is active, and when the winner differs between the two, show a plain-language line ("TOPSIS prefers X; the weighted sum prefers Y"). Sorting by clicking a criterion header re-orders columns by that criterion (does not change the ranking).

### 5.4 Robustness (from `POST /api/sensitivity`, requested on demand and after each settled evaluate)
Draws: rank-1 share per pathway from the Monte Carlo as horizontal hairline bars with percent in serif numerals; the weight-sweep as small multiples (one tiny line chart per criterion: winner across the sweep, flips marked with a tick); a sentence stating the verdict from the data: "Robust", "Fragile" or "Contested", with the rule written next to it: Robust if the winner takes >= 80% of draws, Contested if < 60%, otherwise Fragile. Never hide a fragile result.

### 5.5 Detail panel
Selecting a pathway (matrix column, flow node, or via the 3D scene) opens a right-side sheet with that pathway's `mass_balance`, `cost` and GHG, its `notes`, and where the numbers come from (`basis`). Rounding via `lib/format.ts`: money in INR with the Indian digit grouping (`en-IN`), tonnes to 1 decimal, scores to 3 decimals, never raw floats such as `499.9999999999999`.

### 5.6 Honesty strip (always visible, bottom)
One line: "All cost, distance and threshold parameters are indicative assumptions, not measurements. Results rank options; they do not certify compliance." A link opens a small panel listing the parameter table with its `basis` tags (data from `GET /api/pathways`). Export button: `POST /api/export/xlsx` then download `sludge-model.xlsx`.

### 5.7 Empty, error and edge states
Single feasible pathway (electroplating preset): show it as "the only legal route" with the other six listed under their gates; do not draw a one-bar robustness chart, say "no alternatives to compare". API error: inline message with a retry, state preserved. Loading skeletons use hatched hairline boxes, not grey blocks.

## 6. Implementation mode (three.js, lazy chunk)

A small low-poly planet (flat-shaded icosahedron, detail 3, off-white terrain with a teal ring) on a `--night` backdrop that keeps the sheet grid faintly visible, with 7 procedural plants on it, one per pathway. No external models or textures: every plant is assembled from primitives in `plants.ts`:

| Pathway | Plant |
|---|---|
| secured_landfill | terraced mound with a liner edge and a cap |
| incineration | boiler hall and a tall stack |
| cement_coprocessing | horizontal rotary kiln, preheater tower, two silos |
| anaerobic_digestion | two domed digesters and a gas holder |
| composting | row of long windrows |
| brick_reuse | tunnel kiln and a pallet stack |
| pyrolysis | vertical retort tower and a char hopper |

Behaviour:
- Winner: a verdigris ring on the ground and a thin vertical beacon beam; its label shows `1` and the score.
- Feasible non-winners: neutral, label shows rank and score.
- Rejected: desaturated, no windows lit, a flat hatched pad, label shows the gate and reason.
- Click a plant (or Tab to focus and Enter, as every plant is also in a hidden accessible list) to fly the camera to it and open the same Detail panel as sec 5.5. `Esc` returns.
- Drag to rotate, wheel/pinch to zoom within limits, slow idle auto-rotate (off for reduced motion).
- Labels are HTML overlays projected from 3D (`labels.ts`), not canvas text.
- Cap devicePixelRatio at 2, a single directional light plus ambient, no shadows maps, no post-processing. Target 60fps on a mid laptop; dispose geometries and renderer on unmount.
- The 3D scene is derived purely from `result`; changing weights in Blueprint and switching back must change what glows.

## 7. Loader

A drafting-sheet loader shown on first paint: the wireframe sphere spinning, the title block, and a large serif percent readout labelled "Computing mass balance". The percent is real: presets loaded, pathways loaded, first evaluate done, fonts ready, each worth a share. It opens (iris wipe, 500ms) when the percent reaches 100. Skipped on reload if `sessionStorage` says it already ran. Never block longer than 6s: after that, open anyway.

## 8. Quality bars

- `npm run build` has no TypeScript errors and no console errors at runtime.
- Unit tests (vitest) cover everything in `lib/` using the three sample responses as fixtures: rounding, flow invariants, matrix ordering, robustness verdict thresholds, weight normalisation.
- Responsive: usable at 1280, 1024 and 390 wide. Below 900 the input panel collapses to a drawer. Implementation mode on phones: one-finger rotate, tap to select.
- Accessibility: every interactive element is reachable by keyboard, visible focus ring in verdigris, `aria-live` on the winner line, the matrix is a real `<table>`, colour is never the only carrier of meaning (hatch for rejected).
- Bundle: the Blueprint entry chunk under 250 KB gzipped; `three` only in the lazy chunk.

## 9. Task list (also installed as the queue; see docs/QUEUE-frontend.md)

- T1 [AGY] Deploy scaffolding (sec 1): `api/index.py`, root `requirements.txt`, `vercel.json`, `.vercelignore`, plus a test in `deploy_tests/test_entry.py` (never inside `api/`, because every file there ships as a function) that imports `api.index` from the repo root and gets 200 on `/api/health` and on `/api/presets` via `TestClient`.
- T2 [AGY] Scaffold `frontend/` (sec 2), tokens and fonts (sec 3), `Sheet`, `Corners`, `TitleBlock`, `Dimension`, Vite proxy, vitest config, one smoke test.
- T3 [AGY] `api/client.ts`, `api/types.ts`, `state/store.ts`, and `lib/format.ts`, `lib/rank.ts`, `lib/matrix.ts`, `lib/robust.ts` with unit tests against the fixtures.
- T4 [OPUS] `lib/flow.ts` and `blueprint/FlowDiagram.tsx` (sec 5.2) with the geometry invariants tested.
- T5 [AGY] `InputPanel`, `Weights`, auto-evaluate with debounce and abort, `ModeSwitch` (shell only, Implementation lazy-loaded as a stub), `Honesty`, export button.
- T6 [AGY] `Matrix`, `Robustness`, `Detail` (sec 5.3 to 5.5, 5.7).
- T7 [OPUS] Implementation mode (sec 6): `plants.ts`, `scene.ts`, `World.tsx`, `labels.ts`, fly-to, accessible list, disposal, WebGL fallback.
- T8 [AGY] `Loader` (sec 7), responsive pass, reduced-motion, accessibility pass, bundle check, `frontend/README.md`.
- T9 [AGY] Playwright smoke in `e2e/`: starts both servers, loads each preset, asserts the winner text matches the sample responses (food: anaerobic_digestion, textile: cement_coprocessing, electroplating: secured_landfill), toggles the mode, saves screenshots of both modes for each preset to `docs/screens/`. If browsers cannot be installed here, say so in the report and leave the test file in place.

## 10. Known facts to design around (from the backend review)

- Food preset is fragile: anaerobic_digestion wins on a net cost of about INR 1,390 per year and tops only about 56% of Monte Carlo draws against about 40% for cement co-processing. Show it as Fragile; do not tune data to make it look decisive.
- Textile flips under TOPSIS (pyrolysis about 0.808 versus cement about 0.792). Both scores must be visible.
- Electroplating leaves one feasible pathway (secured_landfill, score 1.0); six are rejected by gates.
- The API returns unrounded floats. Round for display only; never round before computing geometry.
