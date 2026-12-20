# Industrial Sludge Decision Sheet — Frontend

Vite + React 18 + TypeScript (strict) UI for the industrial sludge decision-support backend. Styled as an engineer's drafting sheet with plain CSS tokens, hand-drawn SVG diagrams, and a lazy-loaded three.js Implementation mode.

## Local run

Start the FastAPI backend from `backend/` on port 8000:

```powershell
cd backend
.\.venv\Scripts\python -m uvicorn app.main:app --port 8000
```

In a second terminal, install and run the frontend from `frontend/`:

```powershell
cd frontend
npm ci
npm run dev
```

Vite proxies `/api/*` to `http://127.0.0.1:8000`. All client requests use the relative `/api` base, so no environment variables or CORS configuration are needed.

## Build & test

```powershell
cd frontend
npm test        # Vitest unit & component suite
npm run build   # TypeScript check (tsc --noEmit) + Vite production build to frontend/dist
```

Latest measured output (`npm run build`, Vite 6.4.6):

| Asset | Raw | Gzip |
|---|---|---|
| `dist/index.html` | 0.81 kB | 0.42 kB |
| `dist/assets/index-*.js` (Blueprint entry chunk) | 209.55 kB | **65.33 kB** |
| `dist/assets/index-*.css` (entry styles) | 34.33 kB | 6.26 kB |
| `dist/assets/World-*.js` (lazy Implementation chunk with `three`) | 491.87 kB | 126.86 kB |
| `dist/assets/World-*.css` (lazy view styles) | 1.90 kB | 0.74 kB |

- Entry chunk gzipped size: **65.33 kB** (limit: 250 KB gzipped).
- `three` is isolated in the lazy `World-*.js` chunk and absent from `index-*.js`.

## Mode switch (`Blueprint` / `Implementation`)

- **Control:** Segmented pill at the top-centre of the sheet (`Blueprint` | `Implementation`).
- **URL:** Mirrored to `?mode=blueprint` or `?mode=implementation` via `history.replaceState` (default: `blueprint`).
- **Keyboard:** Press `B` for Blueprint or `I` for Implementation (ignored while typing inside an input, textarea, select, or contenteditable element).
- **State sharing:** Both modes read the same `result` from the store, so switching modes never refetches `/api/evaluate`.
- **Fallback:** If WebGL is unavailable or the lazy chunk fails to load, the app stays on Blueprint and shows a one-line notice.

## Loader, responsive & accessibility notes

- **Loader (`src/sheet/Loader.tsx`):** Displays real boot progress across 4 equal milestones (presets loaded, pathways loaded, first evaluate done, fonts ready; 25% each), opens with a 500ms iris wipe at 100%, skips on reload via `sessionStorage` key `evs_loader_seen`, and opens anyway after a hard 6s cap.
- **Responsive:** Two-column grid at desktop (`320px` input panel, `280px` between `901px` and `1100px`); below `900px` the input panel collapses into a left slide-over drawer toggled by the `Inputs & weights` button (`Escape` or backdrop click closes and restores focus).
- **Reduced motion:** Honours `prefers-reduced-motion: reduce` (disables loader sphere spin, iris wipe transition, CSS panel fades, and 3D auto-rotate/fly-to).
- **Keyboard & screen readers:** Skip link to `#sheet-main`, verdigris `:focus-visible` outlines, `aria-live="polite" aria-atomic="true"` on the winner line, real `<table>` for the decision matrix, focus move and restore on the `Detail` dialog and mobile drawer, hatched patterns on rejected pathways (colour is never the sole indicator), and an accessible plant button list for the 3D view.

## Deploy (Vercel)

One Vercel project deploys both the static frontend and the FastAPI serverless function from the repo root:

1. Push `main` to GitHub (never push from automation; do this manually).
2. Import the repository in Vercel with:
   - Framework preset: `Other`
   - Root directory: repo root (`.`)
3. Vercel reads `vercel.json`:
   - `buildCommand`: `cd frontend && npm ci && npm run build`
   - `outputDirectory`: `frontend/dist`
   - Rewrite: `/api/(.*)` -> `/api/index`
   - Function bundling for `api/index.py` includes `backend/app/data/**` and excludes frontend/docs/tests.
4. No environment variables are required.

All numeric cost, distance, emission, and gate threshold parameters in the backend are indicative assumptions (`basis: "assumption"`), not site measurements. Results rank options; they do not certify regulatory compliance.
