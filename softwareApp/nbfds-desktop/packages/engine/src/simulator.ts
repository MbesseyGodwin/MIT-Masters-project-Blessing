import {
  CHANNELS,
  FraudTypology,
  NIGERIAN_BANKS,
  NIGERIAN_STATES,
  PaymentChannel,
  TransactionInput,
} from "@nbfds/shared";

const CHANNEL_WEIGHTS = [0.42, 0.2, 0.16, 0.14, 0.06, 0.02];

function pickWeighted<T>(items: readonly T[], weights: number[]): T {
  const total = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * total;
  for (let i = 0; i < items.length; i++) {
    r -= weights[i];
    if (r <= 0) return items[i];
  }
  return items[items.length - 1];
}

function randInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function randFloat(min: number, max: number): number {
  return Number((Math.random() * (max - min) + min).toFixed(2));
}

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function generateSyntheticTransaction(fraudProbability = 0.15): TransactionInput {
  const isFraud = Math.random() < fraudProbability;
  const txnId = `TXN_${Date.now().toString(36).toUpperCase()}_${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const accNo = `01${randInt(10000000, 99999999)}`;
  const bvn = `BVN${randInt(10000000000, 99999999999)}`;
  const kycTier = pickWeighted([1, 2, 3], [0.25, 0.4, 0.35]);
  const homeState = pick(NIGERIAN_STATES);

  if (!isFraud) {
    const channel: PaymentChannel = pickWeighted(CHANNELS, CHANNEL_WEIGHTS);
    let amount = randFloat(1500, 45000);
    if (channel === "USSD") amount = randFloat(500, 18000);
    else if (channel === "ATM") amount = pick([2000, 5000, 10000, 20000]);
    else if (channel === "POS") amount = randFloat(1000, 45000);
    else if (kycTier === 1) amount = Math.min(amount, 45000);
    else if (kycTier === 3) amount = randFloat(5000, 250000);

    const balanceBefore = Number((amount + randFloat(25000, 350000)).toFixed(2));
    const bank = pick(NIGERIAN_BANKS);
    const hour = randInt(7, 21);

    return {
      transaction_id: txnId,
      account_number: accNo,
      bvn_hash: bvn,
      kyc_tier: kycTier,
      customer_age: randInt(20, 68),
      channel,
      amount_ngn: amount,
      account_balance_before: balanceBefore,
      account_balance_after: Number((balanceBefore - amount).toFixed(2)),
      balance_depletion_ratio: Number((amount / (balanceBefore + 1e-5)).toFixed(4)),
      destination_bank_code: bank.code,
      destination_bank_name: bank.name,
      is_fintech_destination: bank.isFintech ? 1 : 0,
      timestamp: new Date().toISOString(),
      hour_of_day: hour,
      is_weekend: Math.random() < 0.25 ? 1 : 0,
      is_night_time: 0,
      location_state: homeState,
      state_matches_profile: Math.random() > 0.06 ? 1 : 0,
      is_foreign_ip: 0,
      device_matches_profile: Math.random() > 0.04 ? 1 : 0,
      sim_swap_within_48h: 0,
      failed_pin_attempts_1h: Math.random() < 0.94 ? 0 : 1,
      velocity_1h: randInt(1, 2),
      velocity_24h: randInt(1, 5),
      amount_transacted_24h: Number((amount * randFloat(1.0, 2.2)).toFixed(2)),
      is_new_beneficiary: Math.random() < 0.2 ? 1 : 0,
      is_fraud: 0,
      fraud_typology: "LEGITIMATE",
    };
  }

  const typology = pickWeighted<Exclude<FraudTypology, "LEGITIMATE">>(
    [
      "SIM_SWAP_USSD_DRAIN",
      "SOCIAL_ENGINEERING_PHISHING",
      "MULE_ACCOUNT_BURST",
      "POS_TERMINAL_TAMPER",
      "BRANCH_CORE_INSIDER_OVERRIDE",
      "NOCTURNAL_CREDENTIAL_STUFFING",
    ],
    [0.24, 0.28, 0.18, 0.12, 0.08, 0.1]
  );

  const fintechBanks = NIGERIAN_BANKS.filter((b) => b.isFintech);
  const bank = pick(fintechBanks);

  if (typology === "SIM_SWAP_USSD_DRAIN") {
    const amount = randFloat(18000, 20000);
    const dep = randFloat(0.8, 0.98);
    const bal = Number((amount / dep).toFixed(2));
    return {
      transaction_id: txnId,
      account_number: accNo,
      bvn_hash: bvn,
      kyc_tier: 2,
      customer_age: randInt(24, 62),
      channel: "USSD",
      amount_ngn: amount,
      account_balance_before: bal,
      account_balance_after: Number(Math.max(bal - amount, 0).toFixed(2)),
      balance_depletion_ratio: dep,
      destination_bank_code: bank.code,
      destination_bank_name: bank.name,
      is_fintech_destination: 1,
      timestamp: new Date().toISOString(),
      hour_of_day: pick([0, 1, 2, 3, 4, 23]),
      is_weekend: 0,
      is_night_time: 1,
      location_state: pick(NIGERIAN_STATES),
      state_matches_profile: 0,
      is_foreign_ip: 0,
      device_matches_profile: 0,
      sim_swap_within_48h: 1,
      failed_pin_attempts_1h: randInt(2, 4),
      velocity_1h: randInt(4, 7),
      velocity_24h: randInt(6, 12),
      amount_transacted_24h: Number((amount * 3).toFixed(2)),
      is_new_beneficiary: 1,
      is_fraud: 1,
      fraud_typology: typology,
    };
  }

  if (typology === "BRANCH_CORE_INSIDER_OVERRIDE") {
    const amount = randFloat(8000000, 25000000);
    const dep = randFloat(0.88, 0.98);
    const bal = Number((amount / dep).toFixed(2));
    return {
      transaction_id: txnId,
      account_number: accNo,
      bvn_hash: bvn,
      kyc_tier: 3,
      customer_age: randInt(40, 65),
      channel: "BRANCH",
      amount_ngn: amount,
      account_balance_before: bal,
      account_balance_after: Number(Math.max(bal - amount, 0).toFixed(2)),
      balance_depletion_ratio: dep,
      destination_bank_code: "044",
      destination_bank_name: "Access Bank",
      is_fintech_destination: 0,
      timestamp: new Date().toISOString(),
      hour_of_day: pick([22, 23, 0, 1]),
      is_weekend: 1,
      is_night_time: 1,
      location_state: pick(NIGERIAN_STATES),
      state_matches_profile: 0,
      is_foreign_ip: 0,
      device_matches_profile: 0,
      sim_swap_within_48h: 0,
      failed_pin_attempts_1h: randInt(1, 3),
      velocity_1h: randInt(3, 6),
      velocity_24h: randInt(4, 8),
      amount_transacted_24h: Number((amount * 1.4).toFixed(2)),
      is_new_beneficiary: 1,
      is_fraud: 1,
      fraud_typology: typology,
    };
  }

  const amount =
    typology === "POS_TERMINAL_TAMPER"
      ? randFloat(45000, 145000)
      : typology === "MULE_ACCOUNT_BURST"
      ? randFloat(500000, 3200000)
      : randFloat(180000, 950000);
  const dep = randFloat(0.82, 0.98);
  const bal = Number((amount / dep).toFixed(2));
  const isNight = typology === "NOCTURNAL_CREDENTIAL_STUFFING" ? 1 : 0;

  return {
    transaction_id: txnId,
    account_number: accNo,
    bvn_hash: bvn,
    kyc_tier: pick([2, 3]),
    customer_age: randInt(21, 58),
    channel:
      typology === "POS_TERMINAL_TAMPER"
        ? "POS"
        : typology === "NOCTURNAL_CREDENTIAL_STUFFING"
        ? "NIP_WEB"
        : "NIP_MOBILE",
    amount_ngn: amount,
    account_balance_before: bal,
    account_balance_after: Number(Math.max(bal - amount, 0).toFixed(2)),
    balance_depletion_ratio: dep,
    destination_bank_code: bank.code,
    destination_bank_name: bank.name,
    is_fintech_destination: 1,
    timestamp: new Date().toISOString(),
    hour_of_day: isNight ? randInt(1, 4) : randInt(9, 22),
    is_weekend: Math.random() < 0.4 ? 1 : 0,
    is_night_time: isNight,
    location_state: pick(NIGERIAN_STATES),
    state_matches_profile: typology === "MULE_ACCOUNT_BURST" ? 1 : 0,
    is_foreign_ip: typology === "NOCTURNAL_CREDENTIAL_STUFFING" ? 1 : 0,
    device_matches_profile: typology === "MULE_ACCOUNT_BURST" ? 1 : 0,
    sim_swap_within_48h: 0,
    failed_pin_attempts_1h:
      typology === "POS_TERMINAL_TAMPER" || typology === "NOCTURNAL_CREDENTIAL_STUFFING"
        ? randInt(2, 4)
        : randInt(0, 1),
    velocity_1h: randInt(4, 9),
    velocity_24h: randInt(7, 18),
    amount_transacted_24h: Number((amount * randFloat(1.5, 3.0)).toFixed(2)),
    is_new_beneficiary: 1,
    is_fraud: 1,
    fraud_typology: typology,
  };
}
