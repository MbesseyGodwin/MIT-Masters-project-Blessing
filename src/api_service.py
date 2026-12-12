"""
FastAPI Microservice for Real-Time Banking Fraud Scoring
Exposes low-latency HTTP/JSON REST endpoints for Nigerian core banking integration.
"""

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field
from typing import Optional, List
import datetime
from src.hybrid_engine import HybridFraudEngine

app = FastAPI(
    title="Nigerian Banking Fraud Detection System (NBFDS) API",
    description="Real-Time Hybrid ML and Rule-Based Fraud Scoring Engine for Nigerian Interbank Transactions",
    version="1.0.0"
)

# Initialize engine
engine = HybridFraudEngine()

class TransactionRequest(BaseModel):
    transaction_id: str = Field(..., example="TXN_7B893EF01")
    account_number: str = Field(..., example="0123456789")
    bvn_hash: str = Field(..., example="BVN22233445566")
    kyc_tier: int = Field(default=2, ge=1, le=3, example=2)
    customer_age: int = Field(default=35, ge=18, le=100, example=35)
    channel: str = Field(..., example="USSD")
    amount_ngn: float = Field(..., gt=0.0, example=20000.0)
    account_balance_before: float = Field(..., ge=0.0, example=21500.0)
    account_balance_after: Optional[float] = Field(default=1500.0, example=1500.0)
    balance_depletion_ratio: Optional[float] = Field(default=0.93, example=0.93)
    destination_bank_code: str = Field(..., example="100004")
    destination_bank_name: str = Field(default="OPay Digital Services", example="OPay Digital Services")
    is_fintech_destination: int = Field(default=1, example=1)
    timestamp: Optional[datetime.datetime] = None
    hour_of_day: int = Field(default=2, ge=0, le=23, example=2)
    is_weekend: int = Field(default=0, example=0)
    is_night_time: int = Field(default=1, example=1)
    location_state: str = Field(default="Lagos", example="Lagos")
    state_matches_profile: int = Field(default=1, example=1)
    is_foreign_ip: int = Field(default=0, example=0)
    device_matches_profile: int = Field(default=0, example=0)
    sim_swap_within_48h: int = Field(default=1, example=1)
    failed_pin_attempts_1h: int = Field(default=2, example=2)
    velocity_1h: int = Field(default=4, example=4)
    velocity_24h: int = Field(default=8, example=8)
    amount_transacted_24h: float = Field(default=40000.0, example=40000.0)
    is_new_beneficiary: int = Field(default=1, example=1)

class FraudResponse(BaseModel):
    transaction_id: str
    decision: str
    risk_score: float
    confidence_level: str
    triggered_by: str
    primary_reason: str
    explanations: List[str]
    action_recommended: str
    latency_ms: float

@app.get("/health")
def health_check():
    return {
        "status": "HEALTHY",
        "service": "Nigerian Banking Fraud Detection Engine",
        "engine_ready": engine.is_loaded,
        "timestamp": datetime.datetime.now().isoformat()
    }

@app.post("/api/v1/score_transaction", response_model=FraudResponse)
def score_transaction(payload: TransactionRequest):
    try:
        txn_dict = payload.model_dump()
        result = engine.process_transaction(txn_dict)
        return result
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
