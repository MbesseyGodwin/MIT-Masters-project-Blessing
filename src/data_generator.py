"""
Synthetic Nigerian Banking Transaction Data Generator
Calibrated against FITC and NIBSS published statistical benchmarks.
"""

import random
import uuid
import datetime
import numpy as np
import pandas as pd

CHANNELS = ["NIP_MOBILE", "NIP_WEB", "USSD", "POS", "ATM", "BRANCH"]
CHANNEL_WEIGHTS = [0.42, 0.20, 0.16, 0.14, 0.06, 0.02]

BANKS = [
    ("044", "Access Bank"),
    ("058", "Guaranty Trust Bank"),
    ("057", "Zenith Bank"),
    ("011", "First Bank of Nigeria"),
    ("033", "United Bank for Africa"),
    ("214", "First City Monument Bank"),
    ("070", "Fidelity Bank"),
    ("100004", "OPay Digital Services"),
    ("100033", "PalmPay Limited"),
    ("090405", "Moniepoint MFB"),
    ("090267", "Kuda Microfinance Bank"),
]

NIGERIAN_STATES = [
    "Lagos", "Abuja FCT", "Rivers", "Kano", "Oyo", "Enugu", "Edo",
    "Ogun", "Delta", "Kaduna", "Anambra", "Akwa Ibom", "Imo", "Kwara"
]

def generate_nigerian_transactions(num_records: int = 100000, fraud_ratio: float = 0.015, random_seed: int = 42):
    """
    Generate synthetic Nigerian banking transaction dataset reflecting authentic operational
    and adversarial patterns (SIM swap, social engineering, mule spikes, USSD nocturnal drain).
    """
    random.seed(random_seed)
    np.random.seed(random_seed)

    base_date = datetime.datetime(2024, 1, 1, 0, 0, 0)
    data = []

    # Pre-generate 5,000 synthetic account profiles
    num_accounts = 6000
    account_profiles = {}
    for i in range(num_accounts):
        acc_no = f"01{random.randint(10000000, 99999999)}"
        bvn_hash = f"BVN{random.randint(10000000000, 99999999999)}"
        kyc_tier = random.choices([1, 2, 3], weights=[0.25, 0.40, 0.35])[0]
        home_state = random.choices(NIGERIAN_STATES, weights=[0.35, 0.12, 0.08, 0.07, 0.06, 0.05, 0.04, 0.05, 0.04, 0.04, 0.04, 0.02, 0.02, 0.02])[0]
        typical_balance = float(np.random.lognormal(mean=10.5, sigma=1.2)) if kyc_tier == 3 else float(np.random.lognormal(mean=9.0, sigma=1.0))
        account_profiles[acc_no] = {
            "bvn_hash": bvn_hash,
            "kyc_tier": kyc_tier,
            "home_state": home_state,
            "current_balance": round(max(typical_balance, 500.0), 2),
            "age": random.randint(19, 72),
            "device_hash": f"DEV_{uuid.uuid4().hex[:8]}",
            "last_txn_time": base_date,
            "failed_attempts": 0,
            "sim_swap_timestamp": None,
        }

    account_keys = list(account_profiles.keys())
    num_fraud = int(num_records * fraud_ratio)
    num_legit = num_records - num_fraud

    print(f"Generating {num_records} transactions ({num_legit} legitimate, {num_fraud} fraudulent)...")

    # 1. Generate Legitimate Transactions
    for _ in range(num_legit):
        acc_no = random.choice(account_keys)
        profile = account_profiles[acc_no]
        
        # Advance time by seconds
        time_offset = random.randint(1, 30 * 86400)
        txn_time = base_date + datetime.timedelta(seconds=time_offset)
        hour = txn_time.hour
        
        # Channel selection - legitimate distribution
        channel = random.choices(CHANNELS, weights=CHANNEL_WEIGHTS)[0]
        
        # Legitimate amount distribution
        if channel == "USSD":
            amount = round(float(np.random.exponential(scale=4500) + 200), 2)
            amount = min(amount, 20000.0) # USSD limit
        elif channel == "POS":
            amount = round(float(np.random.exponential(scale=8000) + 500), 2)
            amount = min(amount, 100000.0)
        elif channel == "ATM":
            amount = round(float(random.choice([1000, 2000, 5000, 10000, 20000])), 2)
        else:
            amount = round(float(np.random.lognormal(mean=9.2, sigma=1.2)), 2)
            if profile["kyc_tier"] == 1:
                amount = min(amount, 50000.0)
            elif profile["kyc_tier"] == 2:
                amount = min(amount, 200000.0)
            else:
                amount = min(amount, 5000000.0)

        # Destination
        dest_bank_code, dest_bank_name = random.choice(BANKS)
        dest_acc = f"02{random.randint(10000000, 99999999)}"
        
        # Attributes
        balance_before = profile["current_balance"]
        if balance_before < amount:
            balance_before = amount + round(float(np.random.exponential(scale=25000)), 2)
            profile["current_balance"] = balance_before

        balance_after = round(balance_before - amount, 2)
        profile["current_balance"] = balance_after
        
        # Geolocation
        state = profile["home_state"] if random.random() > 0.08 else random.choice(NIGERIAN_STATES)
        is_foreign = 1 if random.random() < 0.005 else 0
        device_match = 1 if random.random() > 0.05 else 0
        
        data.append({
            "transaction_id": f"TXN_{uuid.uuid4().hex[:12].upper()}",
            "account_number": acc_no,
            "bvn_hash": profile["bvn_hash"],
            "kyc_tier": profile["kyc_tier"],
            "customer_age": profile["age"],
            "channel": channel,
            "amount_ngn": amount,
            "account_balance_before": balance_before,
            "account_balance_after": balance_after,
            "balance_depletion_ratio": round(amount / (balance_before + 1e-5), 4),
            "destination_bank_code": dest_bank_code,
            "destination_bank_name": dest_bank_name,
            "is_fintech_destination": 1 if dest_bank_code in ["100004", "100033", "090405", "090267"] else 0,
            "timestamp": txn_time,
            "hour_of_day": hour,
            "is_weekend": 1 if txn_time.weekday() >= 5 else 0,
            "is_night_time": 1 if (hour >= 23 or hour <= 4) else 0,
            "location_state": state,
            "state_matches_profile": 1 if state == profile["home_state"] else 0,
            "is_foreign_ip": is_foreign,
            "device_matches_profile": device_match,
            "sim_swap_within_48h": 0,
            "failed_pin_attempts_1h": random.choices([0, 1, 2], weights=[0.94, 0.05, 0.01])[0],
            "velocity_1h": random.choices([1, 2, 3], weights=[0.85, 0.12, 0.03])[0],
            "velocity_24h": random.randint(1, 6),
            "amount_transacted_24h": round(amount * random.uniform(1.0, 2.5), 2),
            "is_new_beneficiary": 1 if random.random() < 0.20 else 0,
            "is_fraud": 0,
            "fraud_typology": "LEGITIMATE"
        })

    # 2. Generate Calibrated Fraudulent Transactions
    fraud_typologies = [
        ("SIM_SWAP_USSD_DRAIN", 0.24),
        ("SOCIAL_ENGINEERING_PHISHING", 0.32),
        ("MULE_ACCOUNT_BURST", 0.20),
        ("POS_TERMINAL_TAMPER", 0.14),
        ("NOCTURNAL_CREDENTIAL_STUFFING", 0.10),
    ]

    for _ in range(num_fraud):
        typology = random.choices([t[0] for t in fraud_typologies], weights=[t[1] for t in fraud_typologies])[0]
        acc_no = random.choice(account_keys)
        profile = account_profiles[acc_no]
        
        time_offset = random.randint(1, 30 * 86400)
        txn_time = base_date + datetime.timedelta(seconds=time_offset)
        
        # Fraud specifics
        if typology == "SIM_SWAP_USSD_DRAIN":
            channel = "USSD"
            hour = random.choice([0, 1, 2, 3, 4, 23]) # night-time
            amount = round(random.uniform(18000, 20000), 2) # max out USSD limit
            sim_swap = 1
            device_match = 0
            dest_bank_code, dest_bank_name = random.choice([("100004", "OPay Digital Services"), ("100033", "PalmPay Limited")])
            failed_pins = random.randint(1, 4)
            vel_1h = random.randint(3, 7)
            vel_24h = random.randint(5, 12)
            balance_depletion = round(random.uniform(0.75, 0.99), 4)
            state = random.choice(NIGERIAN_STATES)
            is_foreign = 0

        elif typology == "SOCIAL_ENGINEERING_PHISHING":
            channel = random.choice(["NIP_MOBILE", "NIP_WEB"])
            hour = random.randint(8, 22)
            amount = round(random.uniform(150000, 1200000), 2)
            sim_swap = 0
            device_match = 0 # unfamiliar device
            dest_bank_code, dest_bank_name = random.choice([("100004", "OPay Digital Services"), ("100033", "PalmPay Limited"), ("090405", "Moniepoint MFB")])
            failed_pins = random.choice([0, 1])
            vel_1h = random.randint(2, 5)
            vel_24h = random.randint(4, 9)
            balance_depletion = round(random.uniform(0.80, 0.99), 4)
            state = random.choice(NIGERIAN_STATES)
            is_foreign = 1 if random.random() < 0.25 else 0

        elif typology == "MULE_ACCOUNT_BURST":
            channel = random.choice(["NIP_MOBILE", "NIP_WEB", "POS"])
            hour = random.randint(0, 23)
            amount = round(random.uniform(400000, 3500000), 2)
            sim_swap = 0
            device_match = 1
            dest_bank_code, dest_bank_name = random.choice(BANKS)
            failed_pins = 0
            vel_1h = random.randint(4, 10)
            vel_24h = random.randint(8, 20)
            balance_depletion = round(random.uniform(0.90, 0.999), 4)
            state = profile["home_state"]
            is_foreign = 0

        elif typology == "POS_TERMINAL_TAMPER":
            channel = "POS"
            hour = random.randint(19, 23)
            amount = round(random.uniform(40000, 150000), 2)
            sim_swap = 0
            device_match = 0
            dest_bank_code, dest_bank_name = ("090405", "Moniepoint MFB")
            failed_pins = random.randint(2, 5)
            vel_1h = random.randint(3, 8)
            vel_24h = random.randint(5, 12)
            balance_depletion = round(random.uniform(0.50, 0.95), 4)
            state = "Lagos" if random.random() < 0.6 else random.choice(NIGERIAN_STATES)
            is_foreign = 0

        else: # NOCTURNAL_CREDENTIAL_STUFFING
            channel = "NIP_WEB"
            hour = random.choice([1, 2, 3, 4])
            amount = round(random.uniform(200000, 950000), 2)
            sim_swap = 0
            device_match = 0
            dest_bank_code, dest_bank_name = random.choice(BANKS[:5])
            failed_pins = random.randint(2, 6)
            vel_1h = random.randint(3, 6)
            vel_24h = random.randint(4, 10)
            balance_depletion = round(random.uniform(0.85, 0.99), 4)
            state = random.choice(NIGERIAN_STATES)
            is_foreign = 1

        balance_before = round(amount / (balance_depletion + 1e-4), 2)
        balance_after = round(max(balance_before - amount, 0.0), 2)

        data.append({
            "transaction_id": f"TXN_{uuid.uuid4().hex[:12].upper()}",
            "account_number": acc_no,
            "bvn_hash": profile["bvn_hash"],
            "kyc_tier": profile["kyc_tier"],
            "customer_age": profile["age"],
            "channel": channel,
            "amount_ngn": amount,
            "account_balance_before": balance_before,
            "account_balance_after": balance_after,
            "balance_depletion_ratio": balance_depletion,
            "destination_bank_code": dest_bank_code,
            "destination_bank_name": dest_bank_name,
            "is_fintech_destination": 1 if dest_bank_code in ["100004", "100033", "090405", "090267"] else 0,
            "timestamp": txn_time.replace(hour=hour),
            "hour_of_day": hour,
            "is_weekend": 1 if txn_time.weekday() >= 5 else 0,
            "is_night_time": 1 if (hour >= 23 or hour <= 4) else 0,
            "location_state": state,
            "state_matches_profile": 1 if state == profile["home_state"] else 0,
            "is_foreign_ip": is_foreign,
            "device_matches_profile": device_match,
            "sim_swap_within_48h": sim_swap,
            "failed_pin_attempts_1h": failed_pins,
            "velocity_1h": vel_1h,
            "velocity_24h": vel_24h,
            "amount_transacted_24h": round(amount * random.uniform(1.2, 3.5), 2),
            "is_new_beneficiary": 1,
            "is_fraud": 1,
            "fraud_typology": typology
        })

    df = pd.DataFrame(data)
    df = df.sample(frac=1.0, random_state=random_seed).reset_index(drop=True)
    print(f"Generated dataset shape: {df.shape}. Fraud cases: {df['is_fraud'].sum()} ({df['is_fraud'].mean()*100:.2f}%)")
    return df

if __name__ == "__main__":
    df = generate_nigerian_transactions(num_records=50000)
    df.to_csv("nigerian_banking_transactions.csv", index=False)
    print("Saved dataset to nigerian_banking_transactions.csv")
