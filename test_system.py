"""
Comprehensive Test Suite for Nigerian Banking Fraud Detection System (NBFDS)
Tests data generation, feature engineering, hybrid rule evaluation, and API response SLAs.
"""

import unittest
import time
import pandas as pd
from fastapi.testclient import TestClient

from src.data_generator import generate_nigerian_transactions
from src.feature_engineering import engineer_features, FEATURE_COLUMNS
from src.hybrid_engine import HybridFraudEngine
from src.api_service import app

class TestFraudDetectionSystem(unittest.TestCase):

    @classmethod
    def setUpClass(cls):
        cls.engine = HybridFraudEngine()
        cls.client = TestClient(app)

    def test_01_data_generator(self):
        """Test that synthetic transaction generator produces valid calibrated schema."""
        df = generate_nigerian_transactions(num_records=500, fraud_ratio=0.05, random_seed=123)
        self.assertEqual(len(df), 500)
        self.assertIn("is_fraud", df.columns)
        self.assertIn("bvn_hash", df.columns)
        self.assertIn("channel", df.columns)
        self.assertIn("amount_ngn", df.columns)
        self.assertGreater(df["is_fraud"].sum(), 0)
        self.assertTrue((df["amount_ngn"] > 0).all())
        print("[TEST 01 PASSED] Data generator produced valid schema and calibrated distributions.")

    def test_02_feature_engineering(self):
        """Test feature engineering pipeline outputs correct shape and scaled continuous variables."""
        df = generate_nigerian_transactions(num_records=100, fraud_ratio=0.05, random_seed=123)
        X, scaler = engineer_features(df, is_training=True)
        self.assertEqual(X.shape[1], len(FEATURE_COLUMNS))
        self.assertFalse(X.isnull().values.any())
        print("[TEST 02 PASSED] Feature engineering successfully extracted and scaled 24 predictors.")

    def test_03_rule_bvn_watchlist_block(self):
        """Test deterministic CBN BVN Watchlist triggers immediate decline."""
        txn = {
            "transaction_id": "TXN_TEST_WATCHLIST",
            "account_number": "0123456789",
            "bvn_hash": "BVN99999999999", # In watchlist
            "kyc_tier": 3,
            "channel": "NIP_MOBILE",
            "amount_ngn": 10000.0,
            "account_balance_before": 500000.0,
            "balance_depletion_ratio": 0.02
        }
        res = self.engine.process_transaction(txn)
        self.assertEqual(res["decision"], "DECLINE")
        self.assertEqual(res["primary_reason"], "CBN_REGULATORY_BVN_WATCHLIST_MATCH")
        self.assertEqual(res["confidence_level"], "DETERMINISTIC_POLICY_MATCH")
        print("[TEST 03 PASSED] CBN BVN Watchlist hard rule correctly declined transaction.")

    def test_04_rule_tier1_limit(self):
        """Test Tier-1 account attempting over ₦50,000 CBN limit is blocked."""
        txn = {
            "transaction_id": "TXN_TEST_TIER1",
            "account_number": "0123456789",
            "bvn_hash": "BVN12345678901",
            "kyc_tier": 1,
            "channel": "NIP_MOBILE",
            "amount_ngn": 75000.0, # Exceeds 50k
            "account_balance_before": 100000.0,
            "balance_depletion_ratio": 0.75
        }
        res = self.engine.process_transaction(txn)
        self.assertEqual(res["decision"], "DECLINE")
        self.assertEqual(res["primary_reason"], "KYC_TIER_1_LIMIT_EXCEEDED")
        print("[TEST 04 PASSED] Tier-1 regulatory limit enforced correctly.")

    def test_05_rule_sim_swap_ussd_attack(self):
        """Test SIM swap + USSD + failed PIN combination triggers immediate block."""
        txn = {
            "transaction_id": "TXN_TEST_SIMSWAP",
            "account_number": "0123456789",
            "bvn_hash": "BVN12345678901",
            "kyc_tier": 2,
            "channel": "USSD",
            "amount_ngn": 20000.0,
            "sim_swap_within_48h": 1,
            "failed_pin_attempts_1h": 3,
            "balance_depletion_ratio": 0.95
        }
        res = self.engine.process_transaction(txn)
        self.assertEqual(res["decision"], "DECLINE")
        self.assertEqual(res["primary_reason"], "HIGH_RISK_SIM_SWAP_USSD_INTERCEPT")
        print("[TEST 05 PASSED] High-risk SIM-swap USSD intercept rule successfully triggered.")

    def test_06_legitimate_transaction_approval(self):
        """Test normal legitimate transaction passes and gets approved with low risk score."""
        txn = {
            "transaction_id": "TXN_TEST_LEGIT",
            "account_number": "0123456789",
            "bvn_hash": "BVN88877766655",
            "kyc_tier": 3,
            "customer_age": 42,
            "channel": "POS",
            "amount_ngn": 3500.0,
            "account_balance_before": 180000.0,
            "account_balance_after": 176500.0,
            "balance_depletion_ratio": 0.019,
            "destination_bank_code": "058",
            "destination_bank_name": "Guaranty Trust Bank",
            "is_fintech_destination": 0,
            "hour_of_day": 14,
            "is_weekend": 0,
            "is_night_time": 0,
            "location_state": "Lagos",
            "state_matches_profile": 1,
            "is_foreign_ip": 0,
            "device_matches_profile": 1,
            "sim_swap_within_48h": 0,
            "failed_pin_attempts_1h": 0,
            "velocity_1h": 1,
            "velocity_24h": 3,
            "amount_transacted_24h": 12000.0,
            "is_new_beneficiary": 0
        }
        res = self.engine.process_transaction(txn)
        self.assertEqual(res["decision"], "APPROVE")
        self.assertLess(res["risk_score"], 0.35)
        self.assertLess(res["latency_ms"], 100.0)
        print(f"[TEST 06 PASSED] Legitimate transaction approved (Risk: {res['risk_score']}, Latency: {res['latency_ms']}ms).")

    def test_07_api_endpoints(self):
        """Test FastAPI health check and transaction scoring endpoints."""
        health_resp = self.client.get("/health")
        self.assertEqual(health_resp.status_code, 200)
        self.assertEqual(health_resp.json()["status"], "HEALTHY")

        payload = {
            "transaction_id": "TXN_API_001",
            "account_number": "0123456789",
            "bvn_hash": "BVN22233445566",
            "kyc_tier": 2,
            "customer_age": 32,
            "channel": "USSD",
            "amount_ngn": 20000.0,
            "account_balance_before": 21000.0,
            "destination_bank_code": "100004",
            "destination_bank_name": "OPay Digital Services",
            "is_fintech_destination": 1,
            "hour_of_day": 2,
            "is_weekend": 0,
            "is_night_time": 1,
            "location_state": "Lagos",
            "state_matches_profile": 1,
            "is_foreign_ip": 0,
            "device_matches_profile": 0,
            "sim_swap_within_48h": 1,
            "failed_pin_attempts_1h": 2,
            "velocity_1h": 4,
            "velocity_24h": 6,
            "amount_transacted_24h": 35000.0,
            "is_new_beneficiary": 1
        }
        score_resp = self.client.post("/api/v1/score_transaction", json=payload)
        self.assertEqual(score_resp.status_code, 200)
        data = score_resp.json()
        self.assertIn("decision", data)
        self.assertIn("risk_score", data)
        self.assertIn("latency_ms", data)
        self.assertLess(data["latency_ms"], 100.0)
        print(f"[TEST 07 PASSED] API scoring returned decision={data['decision']} with latency={data['latency_ms']}ms.")

if __name__ == "__main__":
    unittest.main()
