"""GreenGate ML: predict the energy of one prompt (Wh) for an AI model never seen before.

Run from the project root:  python ml/energy_model.py
Outputs: ml/energy_model.joblib (trained pipeline) and ml/results.json (scores).
"""

from __future__ import annotations

import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer, TransformedTargetRegressor
from sklearn.ensemble import HistGradientBoostingRegressor, RandomForestRegressor
from sklearn.impute import SimpleImputer
from sklearn.inspection import permutation_importance
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import GroupKFold, GroupShuffleSplit, cross_validate
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "master_environmental_dataset.csv"
OUT = Path(__file__).resolve().parent
SEED = 42

TARGET = "Mean Combined Energy (Wh)"
GROUP = "Model"  # rows of the same model must stay on the same side of every split


# ---------------------------------------------------------------- STEP 1: load
def load() -> pd.DataFrame:
    df = pd.read_csv(DATA, low_memory=False)
    print(f"[1] Loaded {df.shape[0]:,} rows x {df.shape[1]} columns, {df[GROUP].nunique()} models")
    return df


# ---------------------------------------------------------- STEP 2: clean text
def to_number(s: pd.Series) -> pd.Series:
    """'76%' -> 76, '--' -> NaN, '1,079' -> 1079, '128k' -> 128000, '1m' -> 1e6, '−28' -> -28."""
    if pd.api.types.is_numeric_dtype(s):
        return s.astype(float)
    s = s.astype(str).str.strip().str.replace("−", "-", regex=False).str.rstrip("%")
    s = s.str.replace(r"(?<=\d),(?=\d{3}\b)", "", regex=True)
    mult = np.select([s.str.lower().str.endswith("k"), s.str.lower().str.endswith("m")], [1e3, 1e6], 1.0)
    return pd.to_numeric(s.str.replace(r"[kKmM]$", "", regex=True), errors="coerce") * mult


CATEGORICAL = ["Company", "Size", "Hardware", "Host"]


def clean(df: pd.DataFrame) -> pd.DataFrame:
    keep_text = set(CATEGORICAL) | {GROUP, "API ID", "SnapshotDate", "length"}
    parsed = {col: to_number(df[col]) for col in df.columns if col not in keep_text}
    date = pd.to_datetime(df["SnapshotDate"], format="%m/%d/%Y")
    parsed["days_since_start"] = (date - date.min()).dt.days
    # Rebuild the frame in one go instead of 100 column writes (avoids a fragmented DataFrame).
    df = pd.concat([df[list(keep_text)], pd.DataFrame(parsed)], axis=1)
    print(f"[2] Cleaned: text numbers parsed, date -> days_since_start")
    return df


# ------------------------------------------------------- STEP 3: remove leakage
LEAK_WORDS = ["Carbon", "Energy", "Water", "Equiv.", "Prompts"]


def drop_leaks(df: pd.DataFrame) -> pd.DataFrame:
    """Carbon, water, 'X billion prompts' and 'equivalent' columns are the target x a constant.
    Keeping them would give R² ≈ 1.00 while learning nothing."""
    leaks = [c for c in df.columns if c != TARGET and any(w in c for w in LEAK_WORDS)]
    useless = ["API ID", "SnapshotDate", "length"]  # identifier, raw date, duplicate of Query Length
    empty = [c for c in df.columns if df[c].isna().mean() > 0.6]  # Chatbot Arena, HumanEval, ...
    df = df.drop(columns=sorted(set(leaks + useless + empty) - {TARGET}))
    missing_target = int(df[TARGET].isna().sum())
    df = df.dropna(subset=[TARGET]).reset_index(drop=True)
    print(f"[3] Dropped {len(leaks)} leaking columns, {len(empty)} mostly-empty columns -> {df.shape[1]} left; "
          f"{missing_target} rows without target removed")
    return df


# ---------------------------------------------------- STEP 4: feature engineering
def add_features(df: pd.DataFrame) -> pd.DataFrame:
    """Physics: energy ≈ busy time × power × datacentre overhead (PUE)."""
    d = df.copy()
    tps = d["MedianTokens/s"].where(d["MedianTokens/s"] > 0)
    d["gen_time_s"] = d["MedianFirst Chunk (s)"] + d["Query Length"] / tps
    gpu_util = (d["Max GPU Power Utilization"] + d["Min GPU Power Utilization"]) / 2
    d["power_kw"] = d["GPUs Power Draw"] * gpu_util + d["Non-GPUs Power Draw"] * d["Non-GPU Power Utilization"]
    d["energy_proxy_wh"] = d["gen_time_s"] * d["power_kw"] * d["PUE"] * 1000 / 3600
    d["log_energy_proxy"] = np.log1p(d["energy_proxy_wh"])
    d["latency_spread_s"] = d["P95First Chunk (s)"] - d["P5First Chunk (s)"]
    r = np.corrcoef(d["log_energy_proxy"].fillna(d["log_energy_proxy"].median()), np.log1p(d[TARGET]))[0, 1]
    print(f"[4] Physics feature energy_proxy_wh built; corr(log proxy, log target) = {r:.3f}")
    return d


# ----------------------------------------------------------- STEP 5: grouped split
def split(df: pd.DataFrame):
    """Hold out whole models: the test score answers 'how well do we predict a NEW model?'."""
    X = df.drop(columns=[TARGET, GROUP])
    y = df[TARGET].to_numpy()
    groups = df[GROUP].to_numpy()
    train_idx, test_idx = next(GroupShuffleSplit(n_splits=1, test_size=0.2, random_state=SEED).split(X, y, groups))
    print(f"[5] Train: {len(train_idx):,} rows / {len(set(groups[train_idx]))} models | "
          f"Test: {len(test_idx):,} rows / {len(set(groups[test_idx]))} unseen models")
    return X.iloc[train_idx], X.iloc[test_idx], y[train_idx], y[test_idx], groups[train_idx], groups[test_idx]


# ------------------------------------------------------------ STEP 6: pipeline
def make_pipeline(X: pd.DataFrame, regressor) -> Pipeline:
    numeric = [c for c in X.columns if c not in CATEGORICAL]
    pre = ColumnTransformer([
        ("num", Pipeline([("impute", SimpleImputer(strategy="median")), ("scale", StandardScaler())]), numeric),
        ("cat", Pipeline([("impute", SimpleImputer(strategy="most_frequent")),
                          ("onehot", OneHotEncoder(handle_unknown="ignore"))]), CATEGORICAL),
    ])
    # Energy is very skewed (0.04 -> 63 Wh): learn log1p(y), predict back in Wh.
    model = TransformedTargetRegressor(regressor, func=np.log1p, inverse_func=np.expm1)
    return Pipeline([("pre", pre), ("model", model)])


MODELS = {
    "Ridge (linear baseline)": Ridge(alpha=1.0),
    "RandomForest": RandomForestRegressor(n_estimators=200, min_samples_leaf=3, n_jobs=-1, random_state=SEED),
    "HistGradientBoosting": HistGradientBoostingRegressor(max_iter=300, learning_rate=0.05, random_state=SEED),
}


# ------------------------------------------------- STEP 7: grouped cross-validation
def compare(X_train, y_train, g_train) -> str:
    print("[7] 5-fold GroupKFold cross-validation on train (RMSE in Wh, lower is better)")
    scores = {}
    for name, reg in MODELS.items():
        cv = cross_validate(make_pipeline(X_train, reg), X_train, y_train, groups=g_train, cv=GroupKFold(5),
                            scoring={"rmse": "neg_root_mean_squared_error", "r2": "r2"})
        rmse, r2 = -cv["test_rmse"], cv["test_r2"]
        scores[name] = rmse.mean()
        print(f"    {name:26s} RMSE {rmse.mean():.3f} ± {rmse.std():.3f}   R² {r2.mean():.3f}")
    best = min(scores, key=scores.get)
    print(f"    -> best: {best}")
    return best


# ----------------------------------------------- STEP 8: final test + baselines
def evaluate(best: str, X_train, X_test, y_train, y_test, g_test):
    pipe = make_pipeline(X_train, MODELS[best]).fit(X_train, y_train)
    pred = pipe.predict(X_test)
    k = np.nanmedian(y_train / X_train["energy_proxy_wh"].replace(0, np.nan))  # 1-parameter physics model
    physics = k * X_test["energy_proxy_wh"].fillna(X_train["energy_proxy_wh"].median())
    res = {
        "model": best,
        "test_mae_wh": mean_absolute_error(y_test, pred),
        "test_rmse_wh": mean_squared_error(y_test, pred) ** 0.5,
        "test_r2": r2_score(y_test, pred),
        "baseline_mean_mae_wh": mean_absolute_error(y_test, np.full_like(y_test, y_train.mean())),
        "baseline_physics_mae_wh": mean_absolute_error(y_test, physics),
    }
    print(f"[8] Test on unseen models: MAE {res['test_mae_wh']:.3f} Wh | RMSE {res['test_rmse_wh']:.3f} | R² {res['test_r2']:.3f}")
    print(f"    Baselines: predict the mean MAE {res['baseline_mean_mae_wh']:.3f} | physics only MAE {res['baseline_physics_mae_wh']:.3f}")
    per_model = (pd.DataFrame({"model": g_test, "actual_wh": y_test, "predicted_wh": pred})
                 .groupby("model").median()
                 .assign(error_pct=lambda t: 100 * (t.predicted_wh / t.actual_wh - 1))
                 .sort_values("actual_wh").round(2))
    print(per_model.to_string())
    res["per_model"] = per_model.reset_index().to_dict(orient="records")
    return pipe, res


# ------------------------------------------------------- STEP 9: explainability
def explain(pipe, X_test, y_test, res):
    sample = X_test.sample(min(3000, len(X_test)), random_state=SEED)
    pi = permutation_importance(pipe, sample, y_test[X_test.index.get_indexer(sample.index)], n_repeats=3,
                                random_state=SEED, scoring="neg_root_mean_squared_error")
    imp = pd.Series(pi.importances_mean, index=X_test.columns).sort_values(ascending=False).head(10)
    print("[9] Top drivers (RMSE increase in Wh when the column is shuffled):")
    print(imp.round(3).to_string())
    res["top_features"] = imp.round(4).to_dict()


# ----------------------------------------------------------------- STEP 10: save
def main():
    df = add_features(drop_leaks(clean(load())))
    X_train, X_test, y_train, y_test, g_train, g_test = split(df)
    print(f"[6] Pipeline: impute -> scale / one-hot -> log-target regressor")
    best = compare(X_train, y_train, g_train)
    pipe, res = evaluate(best, X_train, X_test, y_train, y_test, g_test)
    explain(pipe, X_test, y_test, res)
    joblib.dump({"pipeline": pipe, "features": list(X_train.columns), "target": TARGET}, OUT / "energy_model.joblib")
    (OUT / "results.json").write_text(json.dumps(res, indent=2, default=float), encoding="utf-8")
    print(f"[10] Saved {OUT / 'energy_model.joblib'} and results.json")


if __name__ == "__main__":
    main()
