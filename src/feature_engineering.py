"""
Feature Engineering and Data Preprocessing Pipeline for Fraud Detection
"""

import numpy as np
import pandas as pd
from sklearn.preprocessing import StandardScaler

FEATURE_COLUMNS = [
    "amount_log",
    "balance_depletion_ratio",
    "velocity_1h",
    "velocity_24h",
    "amount_to_avg_ratio",
    "failed_pin_attempts_1h",
    "sim_swap_within_48h",
    "is_night_time",
    "is_weekend",
    "device_anomaly",
    "location_anomaly",
    "is_foreign_ip",
    "is_fintech_destination",
    "is_new_beneficiary",
    "kyc_tier",
    "customer_age",
    "sim_swap_ussd_risk",
    "nocturnal_drain_risk",
    "channel_NIP_MOBILE",
    "channel_NIP_WEB",
    "channel_USSD",
    "channel_POS",
    "channel_ATM",
    "channel_BRANCH"
]

def engineer_features(df: pd.DataFrame, is_training: bool = True, scaler: StandardScaler = None):
    """
    Transform raw transaction records into enriched machine learning feature vectors.
    """
    data = df.copy()

    # Log transform of monetary values
    data["amount_log"] = np.log1p(data["amount_ngn"].astype(float))
    
    # Velocity and ratio features
    avg_txn_24h = data["amount_transacted_24h"] / (data["velocity_24h"] + 1.0)
    data["amount_to_avg_ratio"] = (data["amount_ngn"] / (avg_txn_24h + 1.0)).clip(0, 50)

    # Inverted match flags (1 indicates anomalous deviation from profile)
    data["device_anomaly"] = 1 - data["device_matches_profile"]
    data["location_anomaly"] = 1 - data["state_matches_profile"]

    # Domain-specific interaction features for Nigerian fraud typologies
    data["sim_swap_ussd_risk"] = ((data["sim_swap_within_48h"] == 1) & (data["channel"] == "USSD")).astype(int)
    data["nocturnal_drain_risk"] = ((data["is_night_time"] == 1) & (data["balance_depletion_ratio"] > 0.7)).astype(int)

    # One-hot encode channel
    all_channels = ["NIP_MOBILE", "NIP_WEB", "USSD", "POS", "ATM", "BRANCH"]
    for ch in all_channels:
        data[f"channel_{ch}"] = (data["channel"] == ch).astype(int)

    X = data[FEATURE_COLUMNS].copy()

    if is_training:
        scaler = StandardScaler()
        continuous_cols = ["amount_log", "balance_depletion_ratio", "velocity_1h", "velocity_24h", "amount_to_avg_ratio", "failed_pin_attempts_1h", "customer_age"]
        X[continuous_cols] = scaler.fit_transform(X[continuous_cols])
        return X, scaler
    else:
        if scaler is not None:
            continuous_cols = ["amount_log", "balance_depletion_ratio", "velocity_1h", "velocity_24h", "amount_to_avg_ratio", "failed_pin_attempts_1h", "customer_age"]
            X[continuous_cols] = scaler.transform(X[continuous_cols])
        return X
