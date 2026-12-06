"""GreenGate API: the right AI for the right job (cost, carbon, water)."""

from __future__ import annotations

import os
from contextlib import asynccontextmanager
from typing import Any

import pandas as pd
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .data import IMPACT, LENGTHS, ROOT, TASKS, get_dataset
from .optimizer import _f, optimize
from .schemas import Scenario

PRESETS: list[dict[str, Any]] = [
    {
        "id": "callcenter-sfax",
        "title": "Centre d'appels à Sfax",
        "market": "TN",
        "description": "Chatbot WhatsApp pour un opérateur télécom, aujourd'hui entièrement sur GPT-5 (high).",
        "scenario": {
            "company": "Centre d'appels (Sfax)",
            "lines": [
                {"name": "Chatbot WhatsApp (questions simples)", "task": "support", "requests_per_month": 180_000,
                 "length": "Short", "input_tokens": 400, "quality_floor": 0.9, "max_p95_s": 10,
                 "current_model": "GPT-5 (high)"},
                {"name": "Réclamations complexes", "task": "support", "requests_per_month": 20_000,
                 "length": "Medium", "input_tokens": 1500, "quality_floor": 0.95, "max_p95_s": None,
                 "current_model": "GPT-5 (high)"},
            ],
        },
    },
    {
        "id": "esn-tunis",
        "title": "ESN offshore à Tunis",
        "market": "TN",
        "description": "Assistant de code et rédaction de documentation pour des clients français.",
        "scenario": {
            "company": "ESN offshore (Tunis)",
            "lines": [
                {"name": "Assistant de code", "task": "coding", "requests_per_month": 60_000, "length": "Medium",
                 "input_tokens": 3000, "quality_floor": 0.9, "max_p95_s": None, "current_model": "Claude 4.5 Sonnet"},
                {"name": "Documentation technique", "task": "instructions", "requests_per_month": 15_000,
                 "length": "Long", "input_tokens": 2000, "quality_floor": 0.9, "max_p95_s": None,
                 "current_model": "GPT-5 (medium)"},
            ],
        },
    },
    {
        "id": "ecommerce-lyon",
        "title": "E-commerce à Lyon",
        "market": "EU",
        "description": "Service client, fiches produits et analyse de contrats fournisseurs (reporting RSE).",
        "scenario": {
            "company": "E-commerce (Lyon)",
            "lines": [
                {"name": "Service client", "task": "support", "requests_per_month": 1_000_000, "length": "Short",
                 "input_tokens": 600, "quality_floor": 0.9, "max_p95_s": 15, "current_model": "Claude 4.5 Sonnet"},
                {"name": "Fiches produits", "task": "instructions", "requests_per_month": 50_000, "length": "Medium",
                 "input_tokens": 800, "quality_floor": 0.9, "max_p95_s": None, "current_model": "GPT-4.1"},
                {"name": "Contrats fournisseurs", "task": "documents", "requests_per_month": 5_000,
                 "length": "Long", "input_tokens": 20000, "quality_floor": 0.95, "max_p95_s": None,
                 "current_model": "GPT-5 (high)"},
            ],
        },
    },
]


@asynccontextmanager
async def lifespan(_: FastAPI):
    get_dataset()  # load and index the CSV once at startup
    yield


app = FastAPI(
    title="GreenGate API",
    description="Choose the right AI model for each job: same quality, lower cost, carbon and water. "
                "Built on master_environmental_dataset.csv (MindShift 3.0).",
    version="1.0.0",
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(","),
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health() -> dict[str, Any]:
    ds = get_dataset()
    return {"status": "ok", "rows": len(ds.raw), "models_available": int(ds.catalog["model"].nunique())}


@app.get("/api/meta")
def meta() -> dict[str, Any]:
    ds = get_dataset()
    return {
        "tasks": [{"key": k, **v} for k, v in TASKS.items()],
        "lengths": [{"key": k, "output_tokens": v} for k, v in LENGTHS.items()],
        "models": sorted(ds.catalog["model"].unique().tolist()),
        "dataset": {
            "rows": len(ds.raw), "models_total": int(ds.raw["Model"].nunique()),
            "first_snapshot": ds.raw["date"].min().date().isoformat(),
            "last_snapshot": ds.window_end.date().isoformat(),
            "window_start": ds.window_start.date().isoformat(),
            "models_available": int(ds.catalog["model"].nunique()),
        },
        "equivalents": ds.equivalents,
    }


@app.get("/api/presets")
def presets() -> list[dict[str, Any]]:
    return PRESETS


@app.get("/api/models")
def models(task: str = Query("general"), length: str = Query("Short")) -> list[dict[str, Any]]:
    if task not in TASKS or length not in LENGTHS:
        raise HTTPException(422, "unknown task or length")
    ds = get_dataset()
    cat = ds.catalog[ds.catalog["length"] == length]
    q = f"q_{task}"
    out = []
    for _, r in cat.iterrows():
        cost = (r["output_tokens"] + r["hidden_tokens"]) * r["price_out_usd_mtok"] / 1e6
        out.append({
            "model": r["model"], "company": r["company"], "host": r["host"], "hardware": r["hardware"],
            "size": r["size"], "reasoning": bool(r["reasoning"]),
            "quality": _f(r[q]), "energy_wh": _f(r["energy_wh_mean"]), "carbon_g": _f(r["carbon_g_mean"]),
            "carbon_g_std": _f(r["carbon_g_std"]), "water_ml": _f(r["water_ml_mean"]),
            "hidden_tokens": _f(r["hidden_tokens"]), "p95_first_chunk_s": _f(r["p95_first_chunk_s"]),
            "tokens_per_s": _f(r["tokens_per_s"]), "pue": _f(r["pue"]), "cif": _f(r["cif"]),
            "output_cost_usd_per_1k_requests": _f(cost * 1000),
            "quality_per_gco2": _f(r[q] / r["carbon_g_mean"]) if pd.notna(r[q]) and r["carbon_g_mean"] else None,
        })
    return sorted(out, key=lambda m: (m["quality"] is None, -(m["quality"] or 0)))


@app.get("/api/models/trend")
def trend(model: str, length: str = Query("Short")) -> dict[str, Any]:
    ds = get_dataset()
    rows = ds.raw[(ds.raw["Model"] == model) & (ds.raw["length"] == length)]
    if rows.empty:
        raise HTTPException(404, f"no data for {model!r} / {length!r}")
    monthly = (rows.assign(month=rows["date"].dt.to_period("M").astype(str))
               .groupby("month")[[IMPACT["energy_wh"][0], IMPACT["carbon_g"][0], IMPACT["water_ml"][0]]]
               .median().reset_index())
    monthly.columns = ["month", "energy_wh", "carbon_g", "water_ml"]
    return {"model": model, "length": length, "points": monthly.round(4).to_dict(orient="records")}


@app.post("/api/optimize")
def run_optimize(scenario: Scenario) -> dict[str, Any]:
    return optimize(get_dataset(), scenario)


# Serve the built React app (frontend/dist) when present: one process for the demo.
DIST = ROOT / "frontend" / "dist"
if DIST.exists():
    app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str) -> FileResponse:
        target = DIST / path
        return FileResponse(target if path and target.is_file() else DIST / "index.html")
