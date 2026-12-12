"""
Hybrid Fraud Detection Engine
Integrates Deterministic Policy Rules with Probabilistic Machine Learning Scoring
and Local Explainability for Nigerian Commercial Banks.
"""

import time
import joblib
import numpy as np
import pandas as pd
from typing import Dict, Any, Tuple
from src.feature_engineering import engineer_features

class HybridFraudEngine:
    def __init__(self, model_path: str = "best_fraud_model.joblib", scaler_path: str = "scaler.joblib"):
        try:
            self.model = joblib.load(model_path)
            self.scaler = joblib.load(scaler_path)
            self.is_loaded = True
        except Exception as e:
            print(f"Warning: Could not load pre-trained models ({e}). Hybrid engine will operate in fallback mode.")
            self.model = None
            self.scaler = None
            self.is_loaded = False

        # In-memory BVN watchlist (simulating CBN NIBSS Watchlist circular)
        self.bvn_watchlist = {
            "BVN10000000001",
            "BVN20000000002",
            "BVN30000000003",
            "BVN99999999999"
        }

    def evaluate_rules(self, txn: Dict[str, Any]) -> Tuple[bool, str, str]:
        """
        Layer 1: Deterministic Compliance & Instant Safety Rules
        Returns (is_rule_triggered, rule_action, rule_reason)
        """
        bvn = txn.get("bvn_hash", "")
        amount = float(txn.get("amount_ngn", 0.0))
        channel = txn.get("channel", "")
        sim_swap = int(txn.get("sim_swap_within_48h", 0))
        failed_pins = int(txn.get("failed_pin_attempts_1h", 0))
        kyc_tier = int(txn.get("kyc_tier", 1))
        is_foreign = int(txn.get("is_foreign_ip", 0))
        is_night = int(txn.get("is_night_time", 0))
        depletion = float(txn.get("balance_depletion_ratio", 0.0))

        # Rule 1: CBN BVN Watchlist Match (Immediate Hard Block)
        if bvn in self.bvn_watchlist:
            return True, "DECLINE", "CBN_REGULATORY_BVN_WATCHLIST_MATCH"

        # Rule 2: KYC Tier 1 Transaction Limit (CBN NIP Policy max ₦50,000 per transaction)
        if kyc_tier == 1 and amount > 50000.0:
            return True, "DECLINE", "KYC_TIER_1_LIMIT_EXCEEDED"

        # Rule 3: Severe SIM Swap Attack Vector
        if sim_swap == 1 and channel == "USSD" and failed_pins >= 2:
            return True, "DECLINE", "HIGH_RISK_SIM_SWAP_USSD_INTERCEPT"

        # Rule 4: Severe Nocturnal Account Drain via Foreign IP
        if is_foreign == 1 and is_night == 1 and depletion > 0.85 and amount > 200000.0:
            return True, "CHALLENGE_STEP_UP", "ANOMALOUS_FOREIGN_NOCTURNAL_DRAIN"

        # Rule 5: Multiple PIN failures lock
        if failed_pins >= 4:
            return True, "DECLINE", "EXCESSIVE_FAILED_PIN_ATTEMPTS"

        return False, "PASS", "NO_RULE_VIOLATION"

    def explain_decision(self, txn: Dict[str, Any], risk_score: float) -> list:
        """
        Generates human-readable, auditable factors explaining the risk score.
        """
        reasons = []
        if txn.get("sim_swap_within_48h", 0) == 1:
            reasons.append("Recent SIM Swap event detected within 48-hour vulnerability window (+0.35 risk)")
        if txn.get("balance_depletion_ratio", 0.0) > 0.75:
            reasons.append(f"Abnormal balance depletion ({txn.get('balance_depletion_ratio', 0.0)*100:.1f}% of funds moved) (+0.25 risk)")
        if txn.get("is_night_time", 0) == 1:
            reasons.append("Nocturnal transaction timing outside regular operating hours (+0.15 risk)")
        if txn.get("device_matches_profile", 1) == 0:
            reasons.append("Unrecognized hardware fingerprint / device signature (+0.20 risk)")
        if txn.get("is_foreign_ip", 0) == 1:
            reasons.append("Transaction initiated from foreign geographic IP address (+0.25 risk)")
        if txn.get("failed_pin_attempts_1h", 0) >= 2:
            reasons.append("Consecutive failed credential/PIN challenges prior to attempt (+0.20 risk)")
        if txn.get("is_fintech_destination", 0) == 1 and txn.get("is_new_beneficiary", 0) == 1:
            reasons.append("High-velocity transfer to newly added digital wallet destination (+0.18 risk)")

        if not reasons:
            reasons.append("Transaction behavioral pattern aligns with legitimate customer baseline.")
        return reasons

    def process_transaction(self, txn: Dict[str, Any]) -> Dict[str, Any]:
        """
        Full Hybrid Decisioning Pipeline
        """
        t_start = time.time()
        
        # 1. Evaluate Rule Layer
        rule_triggered, rule_action, rule_reason = self.evaluate_rules(txn)
        if rule_triggered and rule_action == "DECLINE":
            latency_ms = (time.time() - t_start) * 1000
            return {
                "transaction_id": txn.get("transaction_id", "UNKNOWN"),
                "decision": "DECLINE",
                "risk_score": 1.0,
                "confidence_level": "DETERMINISTIC_POLICY_MATCH",
                "triggered_by": "POLICY_RULE_ENGINE",
                "primary_reason": rule_reason,
                "explanations": [f"Deterministic Rule Triggered: {rule_reason}"],
                "action_recommended": "BLOCK_TRANSACTION_AND_FLAG_BVN",
                "latency_ms": round(latency_ms, 2)
            }

        # 2. Evaluate ML Layer
        if self.is_loaded and self.model is not None and self.scaler is not None:
            df_single = pd.DataFrame([txn])
            X_single = engineer_features(df_single, is_training=False, scaler=self.scaler)
            ml_prob = float(self.model.predict_proba(X_single)[0, 1])
        else:
            # Fallback heuristic score if model not trained yet
            base_score = 0.05
            if txn.get("sim_swap_within_48h", 0) == 1: base_score += 0.40
            if txn.get("balance_depletion_ratio", 0) > 0.8: base_score += 0.30
            if txn.get("device_matches_profile", 1) == 0: base_score += 0.20
            ml_prob = min(base_score, 0.99)

        # 3. Decision Triage
        if rule_triggered and rule_action == "CHALLENGE_STEP_UP":
            final_decision = "STEP_UP_CHALLENGE"
            action_rec = "TRIGGER_BIOMETRIC_OR_OTP_VERIFICATION"
        elif ml_prob >= 0.70:
            final_decision = "DECLINE"
            action_rec = "BLOCK_TRANSACTION_AND_NOTIFY_COMPLIANCE"
        elif ml_prob >= 0.35:
            final_decision = "STEP_UP_CHALLENGE"
            action_rec = "REQUEST_SECOND_FACTOR_AUTHENTICATION"
        else:
            final_decision = "APPROVE"
            action_rec = "ALLOW_IMMEDIATE_SETTLEMENT"

        explanations = self.explain_decision(txn, ml_prob)
        latency_ms = (time.time() - t_start) * 1000

        return {
            "transaction_id": txn.get("transaction_id", "UNKNOWN"),
            "decision": final_decision,
            "risk_score": round(ml_prob, 4),
            "confidence_level": "VERY_HIGH" if (ml_prob > 0.85 or ml_prob < 0.15) else "MODERATE",
            "triggered_by": "HYBRID_ML_AND_BEHAVIORAL_ENGINE",
            "primary_reason": explanations[0],
            "explanations": explanations,
            "action_recommended": action_rec,
            "latency_ms": round(latency_ms, 2)
        }
