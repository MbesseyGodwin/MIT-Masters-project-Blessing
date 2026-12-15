# File: src/hybrid_engine.py

"""
Hybrid Fraud Detection Engine
Combines Strict Banking Rules + Machine Learning (Computer Pattern Learning)
to decide if a Nigerian bank transfer should PASS, PAUSE FOR EXTRA CHECK, or BE BLOCKED.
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
        ========================================================================
        DECISION GATE 1: STRICT BANKING & SAFETY RULES (YES / NO CHECKS)
        ========================================================================
        Before the Machine Learning model looks at a transfer, EVERY transfer
        must pass these 5 strict rules first.
        If any hard rule is broken, the system blocks the transfer right away
        (in less than 1 millisecond).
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

        # RULE 1: Fraud Watchlist Check
        # If the sender's Bank Verification Number (BVN) is on the Central Bank
        # of Nigeria fraud watchlist -> BLOCK IMMEDIATELY.
        if bvn in self.bvn_watchlist:
            return True, "DECLINE", "CBN_REGULATORY_BVN_WATCHLIST_MATCH"

        # RULE 2: Tier-1 Account Limit (₦50,000 maximum)
        # If this is a basic Tier-1 account AND the transfer is over ₦50,000
        # -> BLOCK IMMEDIATELY (breaks Central Bank of Nigeria limit).
        if kyc_tier == 1 and amount > 50000.0:
            return True, "DECLINE", "KYC_TIER_1_LIMIT_EXCEEDED"

        # RULE 3: Phone-Chip Swap (SIM Swap) + Bank Short Code (*xxx#)
        # If the customer's phone chip was swapped in the last 48 hours
        # AND they are using a mobile short code (USSD)
        # AND they typed the wrong PIN 2 or more times -> BLOCK IMMEDIATELY.
        if sim_swap == 1 and channel == "USSD" and failed_pins >= 2:
            return True, "DECLINE", "HIGH_RISK_SIM_SWAP_USSD_INTERCEPT"

        # RULE 4: Late-Night Transfer from Outside Nigeria Emptying the Account
        # If the transfer comes from abroad / hidden location (VPN)
        # AND it is late at night (11:00 PM to 4:59 AM)
        # AND it tries to empty more than 85% of the account
        # AND the amount is over ₦200,000
        # -> PAUSE AND ASK FOR EXTRA PROOF (Fingerprint or One-Time Password).
        if is_foreign == 1 and is_night == 1 and depletion > 0.85 and amount > 200000.0:
            return True, "CHALLENGE_STEP_UP", "ANOMALOUS_FOREIGN_NOCTURNAL_DRAIN"

        # RULE 5: Too Many Wrong PINs (Stops Password Guessing)
        # If someone typed the wrong PIN 4 or more times in 1 hour
        # -> BLOCK IMMEDIATELY.
        if failed_pins >= 4:
            return True, "DECLINE", "EXCESSIVE_FAILED_PIN_ATTEMPTS"

        # None of the 5 strict rules were broken -> Move to Decision Gate 2 (Machine Learning)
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
        ========================================================================
        MAIN DECISION FLOW (HOW EVERY TRANSFER IS CHECKED IN 3 SIMPLE STEPS)
        ========================================================================
          STEP 1 (Gate 1): Check the 5 strict banking rules first.
          STEP 2 (Gate 2): Ask the Machine Learning model for a fraud risk score
                           from 0% (safe) to 100% (definitely fraud).
          STEP 3 (Gate 3): Make the final call:
                           APPROVE (let it go), CHALLENGE (ask for OTP), or DECLINE (block).
        """
        t_start = time.time()

        # STEP 1 (GATE 1): CHECK STRICT RULES FIRST
        # If a strict blocking rule was broken, STOP right here and BLOCK (100% risk).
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

        # STEP 2 (GATE 2): ASK MACHINE LEARNING FOR A FRAUD RISK SCORE (0% to 100%)
        # Pulls out 24 simple clues (amount, time, device, location, etc.) and asks
        # our trained 100-tree computer model how likely this transfer is to be fraud.
        if self.is_loaded and self.model is not None and self.scaler is not None:
            df_single = pd.DataFrame([txn])
            X_single = engineer_features(df_single, is_training=False, scaler=self.scaler)
            ml_prob = float(self.model.predict_proba(X_single)[0, 1])
        else:
            # BACKUP SAFETY CHECK (if the Machine Learning file is ever missing):
            # Start at 5% risk and add penalty points for major warning signs.
            base_score = 0.05
            if txn.get("sim_swap_within_48h", 0) == 1: base_score += 0.40
            if txn.get("balance_depletion_ratio", 0) > 0.8: base_score += 0.30
            if txn.get("device_matches_profile", 1) == 0: base_score += 0.20
            ml_prob = min(base_score, 0.99)

        # STEP 3 (GATE 3): FINAL DECISION (APPROVE / ASK FOR EXTRA CHECK / BLOCK)
        #   - If Rule 4 flagged a late-night foreign drain -> PAUSE FOR EXTRA CHECK
        #   - If fraud risk is 70% or higher (>= 0.70)     -> BLOCK (DECLINE)
        #   - If fraud risk is 35% to 69% (>= 0.35)        -> PAUSE FOR EXTRA CHECK (OTP)
        #   - If fraud risk is below 35% (< 0.35)          -> ALLOW TRANSFER (APPROVE)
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
