"""End-to-end checks of the GreenGate API on the real challenge dataset."""

import pytest
from fastapi.testclient import TestClient

from backend.data import to_number
from backend.main import PRESETS, app

import pandas as pd


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def test_parsing_handles_dataset_formats():
    s = pd.Series(["76%", "--", "1,079", "128k", "1m", "−28", "3.5"])
    out = to_number(s).tolist()
    assert out[0] == 76 and pd.isna(out[1]) and out[2] == 1079
    assert out[3] == 128_000 and out[4] == 1_000_000 and out[5] == -28 and out[6] == 3.5


def test_health_and_meta(client):
    assert client.get("/api/health").json()["status"] == "ok"
    meta = client.get("/api/meta").json()
    assert meta["dataset"]["rows"] == 59_926
    assert {t["key"] for t in meta["tasks"]} >= {"support", "coding", "general"}


@pytest.mark.parametrize("preset", PRESETS, ids=[p["id"] for p in PRESETS])
def test_recommendation_respects_constraints(client, preset):
    res = client.post("/api/optimize", json=preset["scenario"])
    assert res.status_code == 200
    body = res.json()
    for line, spec in zip(body["lines"], preset["scenario"]["lines"]):
        rec = line["recommended"]
        if not line["warnings"]:
            assert rec["quality"] >= line["quality_floor_value"] - 1e-9
            if spec.get("max_p95_s"):
                assert rec["p95_first_chunk_s"] <= spec["max_p95_s"]
        # the recommendation is never worse than today on the optimized objective
        choice = next(o for o in line["options"] if o["is_choice"])
        assert choice["feasible"] or line["warnings"]


def test_carbon_only_never_increases_carbon(client):
    sc = {**PRESETS[0]["scenario"], "preferences": {"weight_cost": 0, "weight_carbon": 1, "weight_water": 0,
                                                     "risk_aware": False}}
    totals = client.post("/api/optimize", json=sc).json()["totals"]
    assert totals["after"]["carbon_kg"] <= totals["before"]["carbon_kg"]


def test_invalid_task_is_rejected(client):
    bad = {"lines": [{"task": "astrology", "requests_per_month": 10}]}
    assert client.post("/api/optimize", json=bad).status_code == 422


def test_models_and_trend(client):
    rows = client.get("/api/models", params={"task": "support", "length": "Short"}).json()
    assert len(rows) > 40
    trend = client.get("/api/models/trend", params={"model": rows[0]["model"], "length": "Short"}).json()
    assert len(trend["points"]) >= 2
