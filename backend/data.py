"""Data layer: load the challenge CSV, clean it and build a per-model catalog.

The catalog is the single source of truth used by the optimizer and the API:
one row per (model, output length) with quality, speed, footprint and price.
"""

from __future__ import annotations

import os
import re
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

import numpy as np
import pandas as pd

from .prices import PRICES_USD_PER_MTOK

ROOT = Path(__file__).resolve().parent.parent
DATA_PATH = Path(os.getenv("DATA_PATH", ROOT / "master_environmental_dataset.csv"))

# Models seen in the last WINDOW_DAYS of the dataset are "currently available";
# their footprint is the median over that window (robust to day-to-day noise).
WINDOW_DAYS = 30

LENGTHS = {"Short": 300, "Medium": 1000, "Long": 1500}

# Task -> benchmark column. Chosen for coverage: HumanEval / Math 500 / MMLU-Pro
# are ~80-90% empty in the file, so they are deliberately not used.
TASKS: dict[str, dict[str, str]] = {
    "support": {
        "label": "Support client / agent (outils)",
        "metric": "𝜏²-Bench Telecom (Agentic Tool Use)",
        "example": "Chatbot WhatsApp d'un opérateur télécom",
    },
    "general": {
        "label": "Usage général",
        "metric": "Artificial Analysis Intelligence Index",
        "example": "Assistant interne, rédaction, questions diverses",
    },
    "coding": {
        "label": "Développement logiciel",
        "metric": "LiveCodeBench (Coding)",
        "example": "Assistant de code pour une ESN",
    },
    "documents": {
        "label": "Analyse de longs documents",
        "metric": "AA-LCR (Long Context Reasoning)",
        "example": "Contrats, rapports, dossiers de crédit",
    },
    "instructions": {
        "label": "Rédaction guidée / consignes",
        "metric": "IFBench (Instruction Following)",
        "example": "E-mails, fiches produits, résumés formatés",
    },
    "science": {
        "label": "Raisonnement scientifique",
        "metric": "GPQA Diamond (Scientific Reasoning)",
        "example": "R&D, analyse technique",
    },
    "math": {
        "label": "Calcul et mathématiques",
        "metric": "AIME 2025 (Competition Math)",
        "example": "Finance, actuariat, optimisation",
    },
}

IMPACT = {
    "energy_wh": ("Mean Combined Energy (Wh)", "Std Combined Energy (Wh)"),
    "carbon_g": ("Mean Combined Carbon (gCO2e)", "Std Combined Carbon (gCO2e)"),
    "water_ml": ("Mean Combined Water (Site & Source, mL)", "Std Combined Water (Site & Source, mL)"),
}

INFRA = ["PUE", "CIF", "WUE (Site)", "WUE (Source)"]

# Models that produce hidden reasoning tokens (reasoning effort variants, o-series, R1, thinking models).
REASONING_PATTERN = r"\((?:high|medium|low)\)|Reasoning|Thinking|R1|^o\d|V3\.2|Gemini 2\.5|Grok 4"


def to_number(series: pd.Series) -> pd.Series:
    """Parse '76%', '--', '1,079', '128k', '1m', '−28' (unicode minus) into floats."""
    if pd.api.types.is_numeric_dtype(series):
        return series.astype(float)
    s = series.astype(str).str.strip().str.replace("−", "-", regex=False).str.rstrip("%")
    s = s.str.replace(r"(?<=\d),(?=\d{3}\b)", "", regex=True)  # thousands separator
    mult = np.select([s.str.lower().str.endswith("k"), s.str.lower().str.endswith("m")], [1e3, 1e6], 1.0)
    s = s.str.replace(r"[kKmM]$", "", regex=True)
    return pd.to_numeric(s, errors="coerce") * mult


@dataclass(frozen=True)
class Dataset:
    raw: pd.DataFrame           # cleaned full history
    catalog: pd.DataFrame       # one row per (model, length category)
    window_start: pd.Timestamp
    window_end: pd.Timestamp
    equivalents: dict[str, float]


def _clean(raw: pd.DataFrame) -> pd.DataFrame:
    df = raw.copy()
    df["date"] = pd.to_datetime(df["SnapshotDate"], format="%m/%d/%Y", errors="coerce")
    numeric = [t["metric"] for t in TASKS.values()] + [
        "MedianTokens/s", "First AnswerToken (s)", "MedianFirst Chunk (s)", "P95First Chunk (s)",
        "ContextWindow", *INFRA, *[c for pair in IMPACT.values() for c in pair],
    ]
    for col in numeric:
        df[col] = to_number(df[col])
    return df


def _equivalents(df: pd.DataFrame) -> dict[str, float]:
    """Conversion factors implied by the dataset's own 'equivalent' columns."""
    def ratio(num: str, den: str) -> float:
        r = (df[num] / df[den]).replace([np.inf, -np.inf], np.nan).dropna()
        return float(r.median())
    return {
        # tonnes CO2e emitted by one gasoline car in a year
        "t_co2_per_car_year": ratio("Carbon Emissions of 1 Billion Prompts (TonsCO2e)",
                                    "Gasoline Car Equiv. – 1B Prompts (TonsCO2e)"),
        # kL of water in one Olympic swimming pool
        "kl_per_olympic_pool": ratio("Water Consumption of 1 Billion Prompts (Kiloliter)",
                                     "Olympic Swimming Pools Equiv. – 1B Prompts (kL)"),
        # kL of drinking water for one person over a year
        "kl_per_person_year": ratio("Water Consumption of 1 Billion Prompts (Kiloliter)",
                                    "People Annual Drinking Water Equiv. – 1B Prompts (kL)"),
    }


def _build_catalog(df: pd.DataFrame, start: pd.Timestamp) -> pd.DataFrame:
    recent = df[(df["date"] >= start) & df["length"].isin(LENGTHS)].copy()
    recent["hidden_tokens"] = recent["First AnswerToken (s)"] * recent["MedianTokens/s"]

    agg = {f"{k}_mean": (v[0], "median") for k, v in IMPACT.items()}
    agg |= {f"{k}_std": (v[1], "median") for k, v in IMPACT.items()}
    agg |= {
        "ttft_s": ("First AnswerToken (s)", "median"),
        "p95_first_chunk_s": ("P95First Chunk (s)", "median"),
        "tokens_per_s": ("MedianTokens/s", "median"),
        "company": ("Company", "last"), "host": ("Host", "last"), "hardware": ("Hardware", "last"),
        "size": ("Size", "last"), "api_id": ("API ID", "last"), "context_window": ("ContextWindow", "last"),
        **{c.lower().replace(" ", "_").replace("(", "").replace(")", ""): (c, "median") for c in INFRA},
        "snapshots": ("date", "nunique"),
    }
    cat = recent.groupby(["Model", "length"]).agg(**agg).reset_index().rename(columns={"Model": "model"})

    # Hidden "thinking" tokens: only reasoning models think before answering. For the others,
    # time-to-first-token is queueing/network delay, not billed tokens.
    hidden = recent.groupby("Model")["hidden_tokens"].median()
    cat["reasoning"] = cat["model"].str.contains(REASONING_PATTERN, regex=True)
    cat["hidden_tokens"] = np.where(cat["reasoning"], cat["model"].map(hidden).fillna(0).clip(lower=0).round(), 0.0)
    cat["output_tokens"] = cat["length"].map(LENGTHS)

    # Benchmarks are a property of the model: take the latest known value over the full history.
    hist = df.sort_values("date")
    for key, task in TASKS.items():
        last_known = hist.dropna(subset=[task["metric"]]).groupby("Model")[task["metric"]].last()
        cat[f"q_{key}"] = cat["model"].map(last_known)

    prices = cat["api_id"].map(PRICES_USD_PER_MTOK)
    cat["price_in_usd_mtok"] = prices.map(lambda p: p[0] if isinstance(p, tuple) else np.nan)
    cat["price_out_usd_mtok"] = prices.map(lambda p: p[1] if isinstance(p, tuple) else np.nan)
    return cat


@lru_cache(maxsize=1)
def get_dataset() -> Dataset:
    if not DATA_PATH.exists():
        raise RuntimeError(f"Dataset not found at {DATA_PATH}. Set DATA_PATH to the CSV location.")
    df = _clean(pd.read_csv(DATA_PATH, low_memory=False))
    end = df["date"].max()
    start = end - pd.Timedelta(days=WINDOW_DAYS)
    return Dataset(raw=df, catalog=_build_catalog(df, start), window_start=start, window_end=end,
                   equivalents=_equivalents(df))


def slug(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
