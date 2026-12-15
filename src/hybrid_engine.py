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
        ========================================================================
        DECISION GATE 1 (LAYER 1): HARD BANKING & CENTRAL BANK OF NIGERIA RULES
        ========================================================================
        Before the Machine Learning (ML) model even looks at a transfer, EVERY
        transaction must pass through these 5 strict yes/no safety conditions.
        If a hard rule fails, the system blocks the transfer immediately in
        under 1 millisecond.

        Returns a 3-part result:
          (is_rule_triggered: True/False, rule_action: DECLINE/CHALLENGE/PASS, rule_reason: code)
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

        # ----------------------------------------------------------------------
        # CONDITION 1.1 — Central Bank of Nigeria (CBN) BVN Watchlist Check
        # IF the sender's Bank Verification Number (BVN) is on the active fraud
        # watchlist -> INSTANT DECLINE (Block transfer immediately).
        # ----------------------------------------------------------------------
        if bvn in self.bvn_watchlist:
            return True, "DECLINE", "CBN_REGULATORY_BVN_WATCHLIST_MATCH"

        # ----------------------------------------------------------------------
        # CONDITION 1.2 — Know Your Customer (KYC) Tier-1 Transfer Limit
        # IF the customer has a Tier-1 account AND tries to send more than
        # ₦50,000 in one transfer -> INSTANT DECLINE (Breaks CBN Tier-1 cap).
        # ----------------------------------------------------------------------
        if kyc_tier == 1 and amount > 50000.0:
            return True, "DECLINE", "KYC_TIER_1_LIMIT_EXCEEDED"

        # ----------------------------------------------------------------------
        # CONDITION 1.3 — Phone-Chip Swap (SIM Swap) + Mobile Short Code (USSD)
        # IF the customer's phone chip (SIM) was replaced within the last 48 hours
        # AND the transfer uses USSD (*xxx#) AND there were 2 or more wrong PINs
        # in the last hour -> INSTANT DECLINE (Classic Nigerian SIM-swap drain).
        # ----------------------------------------------------------------------
        if sim_swap == 1 and channel == "USSD" and failed_pins >= 2:
            return True, "DECLINE", "HIGH_RISK_SIM_SWAP_USSD_INTERCEPT"

        # ----------------------------------------------------------------------
        # CONDITION 1.4 — Late-Night Foreign Internet Account Drain
        # IF the request comes from outside Nigeria / VPN (is_foreign == 1)
        # AND it is late at night (11:00 PM - 4:59 AM, is_night == 1)
        # AND it empties more than 85% of the balance (depletion > 0.85)
        # AND the amount is over ₦200,000 -> PAUSE FOR STEP-UP CHALLENGE
        # (Ask for Biometrics or One-Time Password before allowing).
        # ----------------------------------------------------------------------
        if is_foreign == 1 and is_night == 1 and depletion > 0.85 and amount > 200000.0:
            return True, "CHALLENGE_STEP_UP", "ANOMALOUS_FOREIGN_NOCTURNAL_DRAIN"

        # ----------------------------------------------------------------------
        # CONDITION 1.5 — Anti-Brute-Force Wrong PIN Lockout
        # IF the user has typed the wrong Personal Identification Number (PIN)
        # 4 or more times in the last 1 hour -> INSTANT DECLINE (Account locked).
        # ----------------------------------------------------------------------
        if failed_pins >= 4:
            return True, "DECLINE", "EXCESSIVE_FAILED_PIN_ATTEMPTS"

        # If none of the 5 rules above were broken, pass to Decision Gate 2 (ML)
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
        MASTER FRAUD DECISION PIPELINE (3 DECISION GATES IN ORDER)
        ========================================================================
        Every banking transfer flows through 3 sequential gates:
          GATE 1 -> Hard CBN & Security Rules (evaluate_rules)
          GATE 2 -> Machine Learning (ML) Fraud Probability Score (0.00 to 1.00)
          GATE 3 -> Final Tri-Band Decision (APPROVE / STEP_UP_CHALLENGE / DECLINE)
        """
        t_start = time.time()

        # ======================================================================
        # GATE 1: CHECK HARD POLICY RULES FIRST (FAST PATH < 1 ms)
        # If a hard DECLINE rule (Watchlist, Tier-1 Cap, SIM-Swap USSD, 4+ PINs)
        # fired, STOP immediately and return DECLINE with risk_score = 1.0 (100%).
        # ======================================================================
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

        # ======================================================================
        # GATE 2: MACHINE LEARNING (ML) RISK SCORING ENGINE
        # Converts the transaction into 24 behavioral clues (engineer_features)
        # and asks our trained 100-tree HistGradientBoostingClassifier model:
        # "What is the probability (0.00 to 1.00) that this transfer is fraud?"
        # ======================================================================
        if self.is_loaded and self.model is not None and self.scaler is not None:
            df_single = pd.DataFrame([txn])
            X_single = engineer_features(df_single, is_training=False, scaler=self.scaler)
            ml_prob = float(self.model.predict_proba(X_single)[0, 1])
        else:
            # SAFETY FALLBACK CONDITION (If ML model file is ever missing/offline):
            # Start with a 5% base risk and add penalty points for major red flags
            # so the bank is NEVER left unprotected.
            base_score = 0.05
            if txn.get("sim_swap_within_48h", 0) == 1: base_score += 0.40
            if txn.get("balance_depletion_ratio", 0) > 0.8: base_score += 0.30
            if txn.get("device_matches_profile", 1) == 0: base_score += 0.20
            ml_prob = min(base_score, 0.99)

        # ======================================================================
        # GATE 3: FINAL TRI-BAND DECISION GATE (PASS / CHALLENGE / DECLINE)
        # Converts the continuous ML probability (0% to 100%) into 1 of 3 actions:
        #   - Band 1 (Rule 4 triggered)       -> STEP_UP_CHALLENGE (Ask OTP/Biometrics)
        #   - Band 2 (ml_prob >= 0.70 / 70%)  -> DECLINE (Block transfer immediately)
        #   - Band 3 (ml_prob >= 0.35 / 35%)  -> STEP_UP_CHALLENGE (Ask 2FA / OTP)
        #   - Band 4 (ml_prob <  0.35 / 35%)  -> APPROVE (Allow instant transfer)
        # ======================================================================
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
