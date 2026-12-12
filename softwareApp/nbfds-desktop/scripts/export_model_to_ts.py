"""
Build-time export utility: converts trained scikit-learn HistGradientBoostingClassifier
and StandardScaler (.joblib) into a compact, self-contained JSON artifact for pure-TypeScript
offline inference inside the NBFDS desktop application.
"""

import json
import math
import os
import sys
import joblib
import numpy as np

ROOT_PROJECT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, ROOT_PROJECT)

from src.feature_engineering import FEATURE_COLUMNS, engineer_features
from src.data_generator import generate_nigerian_transactions

CONTINUOUS_COLS = [
    "amount_log",
    "balance_depletion_ratio",
    "velocity_1h",
    "velocity_24h",
    "amount_to_avg_ratio",
    "failed_pin_attempts_1h",
    "customer_age",
]


def export_model():
    model_path = os.path.join(ROOT_PROJECT, "best_fraud_model.joblib")
    scaler_path = os.path.join(ROOT_PROJECT, "scaler.joblib")
    out_path = os.path.abspath(
        os.path.join(os.path.dirname(__file__), "..", "packages", "engine", "assets", "model_artifact.json")
    )
    os.makedirs(os.path.dirname(out_path), exist_ok=True)

    model = joblib.load(model_path)
    scaler = joblib.load(scaler_path)

    baseline = float(np.asarray(model._baseline_prediction).ravel()[0])
    trees = []
    for iter_predictors in model._predictors:
        predictor = iter_predictors[0]
        nodes = []
        for n in predictor.nodes:
            nodes.append({
                "v": round(float(n["value"]), 8),
                "f": int(n["feature_idx"]),
                "t": round(float(n["num_threshold"]), 8),
                "l": int(n["left"]),
                "r": int(n["right"]),
                "leaf": int(n["is_leaf"]),
                "ml": int(n["missing_go_to_left"]),
            })
        trees.append(nodes)

    artifact = {
        "model_name": "HistGradientBoostingClassifier",
        "version": "1.0.0",
        "feature_columns": FEATURE_COLUMNS,
        "continuous_columns": CONTINUOUS_COLS,
        "scaler": {
            "mean": [float(x) for x in scaler.mean_],
            "scale": [float(x) for x in scaler.scale_],
        },
        "baseline_prediction": baseline,
        "trees": trees,
    }

    # Verify exact numerical parity against scikit-learn predict_proba
    df = generate_nigerian_transactions(num_records=300, fraud_ratio=0.1, random_seed=77)
    X_scaled = engineer_features(df, is_training=False, scaler=scaler).values
    sk_probs = model.predict_proba(X_scaled)[:, 1]

    max_diff = 0.0
    for row, sk_p in zip(X_scaled, sk_probs):
        raw = baseline
        for nodes in trees:
            idx = 0
            while nodes[idx]["leaf"] == 0:
                node = nodes[idx]
                val = row[node["f"]]
                if math.isnan(val):
                    idx = node["l"] if node["ml"] == 1 else node["r"]
                elif val <= node["t"]:
                    idx = node["l"]
                else:
                    idx = node["r"]
            raw += nodes[idx]["v"]
        ts_p = 1.0 / (1.0 + math.exp(-max(min(raw, 500.0), -500.0)))
        diff = abs(ts_p - float(sk_p))
        if diff > max_diff:
            max_diff = diff

    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(artifact, f, separators=(",", ":"))

    size_kb = os.path.getsize(out_path) / 1024
    print(f"Exported {len(trees)} trees to {out_path} ({size_kb:.1f} KB)")
    print(f"Max probability parity diff vs scikit-learn across 300 txns: {max_diff:.10f}")
    assert max_diff < 1e-4, f"Parity mismatch too high: {max_diff}"
    print("PARITY VERIFIED OK!")


if __name__ == "__main__":
    export_model()
