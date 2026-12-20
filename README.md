# Residue: Industrial Sludge Decision Sheet

**Live demo: https://residue-sheet-one.vercel.app/**

A decision-support model that compares treatment, reuse and disposal pathways for industrial sludge (EVS mini project, Topic 41). Enter a sludge profile, or pick a preset, and the model removes illegal routes, computes mass balance, cost and GHG for each remaining pathway, scores eight criteria with your weights, and shows how stable the winner is.

## What it does

- **7 pathways:** secured landfill, incineration, cement co-processing, anaerobic digestion, composting, brick reuse, pyrolysis.
- **Hard gates** reject pathways that cannot legally or technically take the sludge, and say why.
- **Scoring:** 8 criteria, weighted sum (WSM) and TOPSIS side by side.
- **Robustness:** weight sweeps and a seeded Monte Carlo run, with a Robust / Fragile / Contested verdict.
- **Two modes on one sheet:** *Blueprint* (inputs, flow diagram, decision matrix, robustness, Excel export) and *Implementation* (a 3D world with one plant per pathway; the winner glows). Switch at the top, or press `B` / `I`.
- **Presets:** food processing, textile dyeing, electroplating.

## Important note on the data

All cost, distance and threshold parameters in `backend/app/data/pathways.json` are **indicative assumptions** (`"basis": "assumption"`), not measured or sourced values. The results rank options; they do not certify compliance.

## Repository layout

| Path | Contents |
|---|---|
| `backend/` | FastAPI engine and tests (`backend/README.md`) |
| `frontend/` | Vite + React + TypeScript app with three.js (`frontend/README.md`) |
| `api/index.py` | Vercel entry point that exposes the FastAPI app |
| `vercel.json` | Build and routing for the single Vercel project |
| `docs/` | Specs (`PHASES-*.md`), OpenAPI schema, sample responses, screenshots in `docs/screens/` |

## Run locally

Backend (from `backend/`):

```powershell
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
.\.venv\Scripts\python -m uvicorn app.main:app --port 8000
```

Frontend (from `frontend/`, in a second terminal):

```powershell
npm ci
npm run dev
```

Vite proxies `/api` to port 8000. Tests: `.\.venv\Scripts\python -m pytest` in `backend/`, `npm test` in `frontend/`.

## Deployment

One Vercel project serves everything: the frontend builds to `frontend/dist`, and the FastAPI app runs as a Python function under `/api`. Push to `main` and Vercel redeploys. In the project settings the framework preset must be **Other**.
