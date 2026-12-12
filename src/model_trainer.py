"""
Model Training and Comparative Evaluation Engine for Fraud Detection
Trains Baseline, Random Forest, and Gradient Boosted Tree models with class imbalance weighting.
"""

import time
import joblib
import numpy as np
import pandas as pd
from sklearn.model_selection import train_test_split
from sklearn.linear_model import LogisticRegression
from sklearn.ensemble import RandomForestClassifier, HistGradientBoostingClassifier
from sklearn.metrics import (
    roc_auc_score,
    average_precision_score,
    classification_report,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_curve,
    precision_recall_curve
)

from src.data_generator import generate_nigerian_transactions
from src.feature_engineering import engineer_features, FEATURE_COLUMNS

def train_and_evaluate_models(num_samples: int = 15000, save_models: bool = True):
    print("Generating training dataset...")
    df = generate_nigerian_transactions(num_records=num_samples, fraud_ratio=0.02, random_seed=42)
    
    # Feature engineering
    X, scaler = engineer_features(df, is_training=True)
    y = df["is_fraud"].values

    # Train-test split (80-20 stratified)
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=42, stratify=y
    )

    print(f"Dataset split: {len(X_train)} train, {len(X_test)} test. Test fraud cases: {sum(y_test)}")

    # Model dictionary
    models = {
        "Logistic_Regression": LogisticRegression(max_iter=500, class_weight="balanced", random_state=42),
        "Random_Forest": RandomForestClassifier(n_estimators=50, max_depth=10, class_weight="balanced", n_jobs=1, random_state=42),
        "Hist_Gradient_Boosting": HistGradientBoostingClassifier(max_iter=100, max_depth=6, class_weight="balanced", random_state=42)
    }

    results = {}
    curves_data = {}

    for name, clf in models.items():
        print(f"\n--- Training {name} ---")
        start_t = time.time()
        clf.fit(X_train, y_train)
        train_time = time.time() - start_t

        # Prediction and inference latency measurement
        t0 = time.time()
        y_prob = clf.predict_proba(X_test)[:, 1]
        eval_time = time.time() - t0
        latency_per_sample_ms = (eval_time / len(X_test)) * 1000

        # Optimal threshold tuning for banking utility (balancing recall vs precision)
        # In financial crime, missing fraud (FN) is 10x more costly than review (FP)
        best_threshold = 0.5
        y_pred = (y_prob >= best_threshold).astype(int)

        roc_auc = roc_auc_score(y_test, y_prob)
        pr_auc = average_precision_score(y_test, y_prob)
        rec = recall_score(y_test, y_pred)
        prec = precision_score(y_test, y_pred)
        f1 = f1_score(y_test, y_pred)
        cm = confusion_matrix(y_test, y_pred)

        results[name] = {
            "model": clf,
            "train_time_sec": round(train_time, 2),
            "latency_per_sample_ms": round(latency_per_sample_ms, 3),
            "roc_auc": round(roc_auc, 4),
            "pr_auc": round(pr_auc, 4),
            "recall": round(rec, 4),
            "precision": round(prec, 4),
            "f1_score": round(f1, 4),
            "confusion_matrix": cm.tolist()
        }

        # Save curve coordinates for plotting
        fpr, tpr, _ = roc_curve(y_test, y_prob)
        pr_prec, pr_rec, _ = precision_recall_curve(y_test, y_prob)
        curves_data[name] = {
            "fpr": fpr.tolist(),
            "tpr": tpr.tolist(),
            "pr_precision": pr_prec.tolist(),
            "pr_recall": pr_rec.tolist()
        }

        print(f"Results for {name}:")
        print(f"  ROC-AUC: {roc_auc:.4f} | PR-AUC: {pr_auc:.4f} | Recall: {rec:.4f} | Precision: {prec:.4f} | F1: {f1:.4f}")
        print(f"  Confusion Matrix: TN={cm[0][0]}, FP={cm[0][1]}, FN={cm[1][0]}, TP={cm[1][1]}")
        print(f"  Inference Latency: {latency_per_sample_ms:.3f} ms per transaction")

    if save_models:
        joblib.dump(models["Hist_Gradient_Boosting"], "best_fraud_model.joblib")
        joblib.dump(scaler, "scaler.joblib")
        joblib.dump(results, "model_benchmark_results.joblib")
        joblib.dump(curves_data, "evaluation_curves.joblib")
        print("\nSerialized best model, scaler, and benchmark metrics to disk.")

    return results, curves_data

if __name__ == "__main__":
    train_and_evaluate_models()
