"""GreenGate decision engine.

For each workload line we compare the company's current model (the baseline) with every
model that (1) keeps at least `quality_floor` of the current quality on the task benchmark and
(2) respects the latency limit. Among those, we pick the one minimizing a weighted, normalized
objective of cost, carbon and water. Lines are independent, so choosing the minimum per line is
the exact optimum of the overall linear objective.
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np
import pandas as pd

from .data import TASKS, Dataset
from .schemas import Preferences, Scenario, WorkloadLine

Z95 = 1.645  # one-sided 95% quantile of a normal distribution


def per_request(row: pd.Series, line: WorkloadLine) -> dict[str, float]:
    hidden = float(row["hidden_tokens"])
    out = float(row["output_tokens"])
    pin, pout = row["price_in_usd_mtok"], row["price_out_usd_mtok"]
    cost = (line.input_tokens * pin + (out + hidden) * pout) / 1e6 if pd.notna(pin) and pd.notna(pout) else math.nan
    return {
        "billed_tokens": line.input_tokens + out + hidden,
        "hidden_tokens": hidden,
        "cost_usd": cost,
        "energy_wh": float(row["energy_wh_mean"]),
        "carbon_g": float(row["carbon_g_mean"]),
        "carbon_g_std": float(row["carbon_g_std"]),
        "water_ml": float(row["water_ml_mean"]),
        "water_ml_std": float(row["water_ml_std"]),
    }


def monthly(pr: dict[str, float], n: int, usd_to_tnd: float) -> dict[str, float]:
    # Uncertainty is a modelling (scenario) uncertainty, shared by all requests: it scales with n, not sqrt(n).
    return {
        "billed_tokens": pr["billed_tokens"] * n,
        "hidden_tokens": pr["hidden_tokens"] * n,
        "cost_usd": pr["cost_usd"] * n,
        "cost_tnd": pr["cost_usd"] * n * usd_to_tnd,
        "energy_kwh": pr["energy_wh"] * n / 1e3,
        "carbon_kg": pr["carbon_g"] * n / 1e3,
        "carbon_kg_std": pr["carbon_g_std"] * n / 1e3,
        "water_l": pr["water_ml"] * n / 1e3,
        "water_l_std": pr["water_ml_std"] * n / 1e3,
    }


def _model_view(row: pd.Series, quality_col: str) -> dict[str, Any]:
    return {
        "model": row["model"], "company": row["company"], "host": row["host"], "hardware": row["hardware"],
        "quality": _f(row[quality_col]), "p95_first_chunk_s": _f(row["p95_first_chunk_s"]),
        "tokens_per_s": _f(row["tokens_per_s"]), "reasoning": bool(row["reasoning"]),
    }


def _f(x: Any) -> float | None:
    try:
        x = float(x)
    except (TypeError, ValueError):
        return None
    return None if math.isnan(x) or math.isinf(x) else x


def _clean(d: dict[str, Any]) -> dict[str, Any]:
    return {k: (_f(v) if isinstance(v, (float, np.floating)) else v) for k, v in d.items()}


def optimize_line(ds: Dataset, line: WorkloadLine, prefs: Preferences) -> dict[str, Any]:
    qcol = f"q_{line.task}"
    pool = ds.catalog[ds.catalog["length"] == line.length].copy()
    candidates = pool.dropna(subset=[qcol, "carbon_g_mean", "water_ml_mean"])
    warnings: list[str] = []

    # Baseline = what the company uses today (or, by default, the best model for the task).
    if line.current_model and (pool["model"] == line.current_model).any():
        base = pool[pool["model"] == line.current_model].iloc[0]
    else:
        if line.current_model:
            warnings.append(f"Modèle actuel « {line.current_model} » introuvable : on part du meilleur modèle à la place.")
        best = candidates.sort_values([qcol, "carbon_g_mean"], ascending=[False, True])
        base = best.iloc[0]

    ref_quality = base[qcol] if pd.notna(base[qcol]) else candidates[qcol].max()
    floor = line.quality_floor * ref_quality

    w = np.array([prefs.weight_cost, prefs.weight_carbon, prefs.weight_water], dtype=float)
    w = w / w.sum() if w.sum() > 0 else np.array([0.0, 1.0, 0.0])
    risk = Z95 if prefs.risk_aware else 0.0

    def objective_parts(row: pd.Series) -> tuple[float, float, float]:
        pr = per_request(row, line)
        return pr["cost_usd"], pr["carbon_g"] + risk * pr["carbon_g_std"], pr["water_ml"] + risk * pr["water_ml_std"]

    base_parts = objective_parts(base)
    scale = [p if (p and not math.isnan(p) and p > 0) else 1.0 for p in base_parts]

    rows = []
    for _, r in candidates.iterrows():
        parts = objective_parts(r)
        reasons = []
        if r[qcol] < floor - 1e-9:
            reasons.append("qualité insuffisante")
        if line.max_p95_s is not None and not (r["p95_first_chunk_s"] <= line.max_p95_s):
            reasons.append("trop lent (P95)")
        if w[0] > 0 and math.isnan(parts[0]):
            reasons.append("prix inconnu")
        score = sum(wi * (p / s) for wi, p, s in zip(w, parts, scale) if wi > 0)
        rows.append({"row": r, "score": score, "feasible": not reasons, "reasons": reasons})

    feasible = [x for x in rows if x["feasible"]]
    if feasible:
        choice = min(feasible, key=lambda x: x["score"])["row"]
    else:
        choice = base
        warnings.append("Aucun modèle ne respecte toutes les contraintes : on garde le modèle actuel.")

    pr_base, pr_new = per_request(base, line), per_request(choice, line)
    m_base = monthly(pr_base, line.requests_per_month, prefs.usd_to_tnd)
    m_new = monthly(pr_new, line.requests_per_month, prefs.usd_to_tnd)

    ranked = sorted(rows, key=lambda x: (not x["feasible"], x["score"]))
    options = [{
        **_model_view(x["row"], qcol),
        **_clean(per_request(x["row"], line)),
        "score": _f(x["score"]), "feasible": x["feasible"], "reasons": x["reasons"],
        "is_choice": x["row"]["model"] == choice["model"], "is_baseline": x["row"]["model"] == base["model"],
    } for x in ranked]

    return {
        "line": line.model_dump(),
        "task_label": TASKS[line.task]["label"],
        "benchmark": TASKS[line.task]["metric"],
        "quality_floor_value": _f(floor),
        "baseline": {**_model_view(base, qcol), "per_request": _clean(pr_base), "monthly": _clean(m_base)},
        "recommended": {**_model_view(choice, qcol), "per_request": _clean(pr_new), "monthly": _clean(m_new)},
        "quality_kept": _f(choice[qcol] / ref_quality) if ref_quality else None,
        "options": options,
        "warnings": warnings,
    }


def _sum(lines: list[dict[str, Any]], side: str) -> dict[str, float]:
    keys = lines[0][side]["monthly"].keys()
    return {k: float(np.nansum([ln[side]["monthly"][k] or 0.0 for ln in lines])) for k in keys}


def optimize(ds: Dataset, scenario: Scenario) -> dict[str, Any]:
    prefs = scenario.preferences
    lines = [optimize_line(ds, ln, prefs) for ln in scenario.lines]
    before, after = _sum(lines, "baseline"), _sum(lines, "recommended")

    def pct(k: str) -> float | None:
        return _f(100 * (1 - after[k] / before[k])) if before[k] else None

    saved = {k: before[k] - after[k] for k in before}
    eq = ds.equivalents
    year_carbon_t = 12 * saved["carbon_kg"] / 1e3
    year_water_kl = 12 * saved["water_l"] / 1e3
    year_cost = 12 * saved["cost_usd"]
    return {
        "company": scenario.company,
        "preferences": prefs.model_dump(),
        "lines": lines,
        "totals": {
            "before": before, "after": after, "saved_monthly": saved,
            "saved_pct": {k: pct(k) for k in ("cost_usd", "carbon_kg", "water_l", "energy_kwh", "billed_tokens")},
            "hidden_share_before": _f(before["hidden_tokens"] / before["billed_tokens"]) if before["billed_tokens"] else None,
            "hidden_share_after": _f(after["hidden_tokens"] / after["billed_tokens"]) if after["billed_tokens"] else None,
        },
        "annual": {
            "cost_saved_usd": year_cost,
            "cost_saved_tnd": year_cost * prefs.usd_to_tnd,
            "carbon_saved_t": year_carbon_t,
            "water_saved_kl": year_water_kl,
            "greengate_fee_usd": max(year_cost, 0) * prefs.success_fee,
            "client_net_saving_usd": year_cost - max(year_cost, 0) * prefs.success_fee,
            "equivalents": {
                "car_years": year_carbon_t / eq["t_co2_per_car_year"],
                "olympic_pools": year_water_kl / eq["kl_per_olympic_pool"],
                "people_drinking_water_years": year_water_kl / eq["kl_per_person_year"],
            },
        },
    }
