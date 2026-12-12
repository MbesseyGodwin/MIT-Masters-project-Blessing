import { z } from "zod";

export const CHANNELS = [
  "NIP_MOBILE",
  "NIP_WEB",
  "USSD",
  "POS",
  "ATM",
  "BRANCH",
] as const;

export type PaymentChannel = (typeof CHANNELS)[number];

export const CHANNEL_LABELS: Record<PaymentChannel, string> = {
  NIP_MOBILE: "NIP Mobile App",
  NIP_WEB: "NIP Web Banking",
  USSD: "USSD (*xxx#)",
  POS: "POS Terminal",
  ATM: "ATM Withdrawal",
  BRANCH: "Branch / Core",
};

export const DECISIONS = ["APPROVE", "STEP_UP_CHALLENGE", "DECLINE"] as const;
export type FraudDecision = (typeof DECISIONS)[number];

export const ALERT_STATUSES = [
  "OPEN",
  "CONFIRMED_FRAUD",
  "FALSE_POSITIVE",
  "STEP_UP_VERIFIED",
  "STEP_UP_FAILED",
] as const;
export type AlertStatus = (typeof ALERT_STATUSES)[number];

export const USER_ROLES = ["FRAUD_ANALYST", "RISK_COMPLIANCE"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const FRAUD_TYPOLOGIES = [
  "LEGITIMATE",
  "SIM_SWAP_USSD_DRAIN",
  "SOCIAL_ENGINEERING_PHISHING",
  "MULE_ACCOUNT_BURST",
  "POS_TERMINAL_TAMPER",
  "BRANCH_CORE_INSIDER_OVERRIDE",
  "NOCTURNAL_CREDENTIAL_STUFFING",
] as const;
export type FraudTypology = (typeof FRAUD_TYPOLOGIES)[number];

export const TYPOLOGY_METADATA: Record<
  Exclude<FraudTypology, "LEGITIMATE">,
  { label: string; channel: string; share: string; description: string }
> = {
  SIM_SWAP_USSD_DRAIN: {
    label: "SIM-Swap USSD Intercept",
    channel: "USSD (*xxx#), Mobile App",
    share: "24% of retail mobile losses",
    description:
      "Number ported via social/telco compromise, USSD PIN reset, micro-transfers draining balance between 12:00 AM and 4:30 AM.",
  },
  SOCIAL_ENGINEERING_PHISHING: {
    label: "Social Engineering & Vishing",
    channel: "NIP Mobile App, Web Banking",
    share: "32% of total fraud incidents",
    description:
      "Fake bank support or BVN/NIN agents obtain OTPs/PINs; immediate login from unfamiliar device and rapid layering to fintech wallets.",
  },
  MULE_ACCOUNT_BURST: {
    label: "Mule Account Burst Layering",
    channel: "NIP Switch, Digital Wallets",
    share: "20% of high-value fraud value",
    description:
      "Dormant Tier-1 accounts receive stolen lump sums and rapidly disperse across 15+ sub-accounts in under 3 minutes via NIBSS NIP.",
  },
  POS_TERMINAL_TAMPER: {
    label: "POS Cash-Out & Skimming",
    channel: "POS Agency Banking",
    share: "14% of localized fraud volume",
    description:
      "Cloned or stolen debit cards used at colluding POS agent terminals with repeated PIN tries and rapid maximum cash withdrawals.",
  },
  BRANCH_CORE_INSIDER_OVERRIDE: {
    label: "Branch Core Override & Insider Threat",
    channel: "Branch Core Banking, Clearing",
    share: "63.8% of 2024 loss value (Q2 ₦31.1B breach)",
    description:
      "Elevated internal credentials exploited to manually post unauthorized high-value debits or bypass secondary authorization on dormant/corporate accounts.",
  },
  NOCTURNAL_CREDENTIAL_STUFFING: {
    label: "Nocturnal Credential Stuffing",
    channel: "NIP Web Banking",
    share: "Automated night-time takeovers",
    description:
      "Automated login attempts from foreign/VPN IPs between 1:00 AM and 4:00 AM followed by near-total balance depletion.",
  },
};

export interface NigerianBank {
  code: string;
  name: string;
  isFintech: boolean;
}

export const NIGERIAN_BANKS: NigerianBank[] = [
  { code: "044", name: "Access Bank", isFintech: false },
  { code: "058", name: "Guaranty Trust Bank", isFintech: false },
  { code: "057", name: "Zenith Bank", isFintech: false },
  { code: "011", name: "First Bank of Nigeria", isFintech: false },
  { code: "033", name: "United Bank for Africa", isFintech: false },
  { code: "214", name: "First City Monument Bank", isFintech: false },
  { code: "070", name: "Fidelity Bank", isFintech: false },
  { code: "100004", name: "OPay Digital Services", isFintech: true },
  { code: "100033", name: "PalmPay Limited", isFintech: true },
  { code: "090405", name: "Moniepoint MFB", isFintech: true },
  { code: "090267", name: "Kuda Microfinance Bank", isFintech: true },
];

export const NIGERIAN_STATES = [
  "Lagos",
  "Abuja FCT",
  "Rivers",
  "Kano",
  "Oyo",
  "Enugu",
  "Edo",
  "Ogun",
  "Delta",
  "Kaduna",
  "Anambra",
  "Akwa Ibom",
  "Imo",
  "Kwara",
] as const;

export const FEATURE_COLUMNS = [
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
  "channel_BRANCH",
] as const;

export const TransactionInputSchema = z.object({
  transaction_id: z.string().min(1).default(() => `TXN_${Date.now().toString(36).toUpperCase()}`),
  account_number: z.string().min(6),
  bvn_hash: z.string().min(6),
  kyc_tier: z.number().int().min(1).max(3).default(2),
  customer_age: z.number().int().min(18).max(110).default(34),
  channel: z.enum(CHANNELS),
  amount_ngn: z.number().positive(),
  account_balance_before: z.number().nonnegative(),
  account_balance_after: z.number().optional(),
  balance_depletion_ratio: z.number().min(0).max(1.5).optional(),
  destination_bank_code: z.string().default("100004"),
  destination_bank_name: z.string().default("OPay Digital Services"),
  is_fintech_destination: z.number().int().min(0).max(1).default(0),
  timestamp: z.string().optional(),
  hour_of_day: z.number().int().min(0).max(23).default(14),
  is_weekend: z.number().int().min(0).max(1).default(0),
  is_night_time: z.number().int().min(0).max(1).default(0),
  location_state: z.string().default("Lagos"),
  state_matches_profile: z.number().int().min(0).max(1).default(1),
  is_foreign_ip: z.number().int().min(0).max(1).default(0),
  device_matches_profile: z.number().int().min(0).max(1).default(1),
  sim_swap_within_48h: z.number().int().min(0).max(1).default(0),
  failed_pin_attempts_1h: z.number().int().min(0).max(50).default(0),
  velocity_1h: z.number().int().min(0).max(500).default(1),
  velocity_24h: z.number().int().min(0).max(2000).default(2),
  amount_transacted_24h: z.number().nonnegative().default(15000),
  is_new_beneficiary: z.number().int().min(0).max(1).default(0),
  is_fraud: z.number().int().min(0).max(1).optional(),
  fraud_typology: z.string().optional(),
});

export type TransactionInput = z.infer<typeof TransactionInputSchema>;

export interface AttributionFactor {
  feature: string;
  label: string;
  impact: number; // positive increases fraud risk, negative decreases risk
  reason: string;
  valueDisplay: string;
}

export interface PipelineStepTrace {
  layer: string;
  status: "PASSED" | "TRIGGERED" | "SKIPPED" | "FALLBACK";
  latency_ms: number;
  summary: string;
}

export interface MlBreakdown {
  model_name: string;
  trees_evaluated: number;
  base_gbdt_probability: number;
  online_learning_delta: number;
  final_ml_probability: number;
  model_generation: number;
  learned_samples_count: number;
  top_tree_split_features: Array<{ feature: string; splits: number }>;
}

export interface FraudScoringResult {
  transaction_id: string;
  account_token: string;
  bvn_token: string;
  decision: FraudDecision;
  risk_score: number;
  confidence_level: string;
  triggered_by: "POLICY_RULE_ENGINE" | "HYBRID_ML_AND_BEHAVIORAL_ENGINE" | "FALLBACK_RULE_ENGINE";
  rule_triggered: string | null;
  primary_reason: string;
  explanations: string[];
  attributions: AttributionFactor[];
  features: Record<string, number>;
  ml_breakdown: MlBreakdown;
  pipeline_trace: PipelineStepTrace[];
  action_recommended: string;
  latency_ms: number;
  timestamp: string;
}

export interface OnlineLearningState {
  generation: number;
  samples_learned: number;
  confirmed_fraud_learned: number;
  false_positive_learned: number;
  learning_rate: number;
  bias: number;
  weights: number[];
  updated_at: string;
}

export interface MlFeedbackRecord {
  id: number;
  transaction_id: string;
  label: number;
  source: string;
  prior_probability: number;
  updated_probability: number;
  generation: number;
  actor: string;
  notes: string;
  created_at: string;
}

export interface RuleConfigRecord {
  rule_key: string;
  name: string;
  description: string;
  mandate: string;
  enabled: boolean;
  action: "DECLINE" | "STEP_UP_CHALLENGE" | "CONFIG";
  params: Record<string, number | string | boolean>;
  updated_by: string;
  updated_at: string;
}

export interface WatchlistRecord {
  id: number;
  bvn_token: string;
  bvn_masked: string;
  reason: string;
  source: string;
  added_by: string;
  created_at: string;
  expires_at: string | null;
  is_active: boolean;
}

export interface AlertRecord {
  id: number;
  transaction_id: string;
  account_token: string;
  bvn_token: string;
  channel: PaymentChannel;
  amount_ngn: number;
  risk_score: number;
  decision: FraudDecision;
  triggered_by: string;
  primary_reason: string;
  explanations: string[];
  attributions: AttributionFactor[];
  features: Record<string, number>;
  status: AlertStatus;
  assigned_to: string | null;
  notes: string | null;
  created_at: string;
  resolved_at: string | null;
}

export interface AuditLogRecord {
  id: number;
  event_type: string;
  actor: string;
  role: string;
  entity_type: string;
  entity_id: string;
  summary: string;
  before_json: string | null;
  after_json: string | null;
  details_json: string | null;
  created_at: string;
}

export interface ChangeLogEntry {
  id: number;
  version: string;
  release_date: string;
  category: "FEATURE" | "SECURITY" | "COMPLIANCE" | "ML_ENGINE" | "SCHEMA";
  title: string;
  description: string;
  applied_at: string;
}

export interface DashboardAnalytics {
  total_transactions: number;
  approved_count: number;
  challenge_count: number;
  declined_count: number;
  open_alerts: number;
  confirmed_fraud_count: number;
  false_positive_count: number;
  fraud_value_blocked_ngn: number;
  avg_latency_ms: number;
  p99_latency_ms: number;
  active_watchlist_count: number;
  channel_breakdown: Array<{
    channel: string;
    total: number;
    declined: number;
    challenged: number;
    amount_ngn: number;
  }>;
  recent_latency_samples: number[];
}

export const EMPIRICAL_MODEL_BENCHMARKS = [
  {
    model: "Logistic Regression (Baseline)",
    roc_auc: 0.8842,
    pr_auc: 0.7224,
    recall: 81.5,
    precision: 74.2,
    f1_score: 0.7767,
    fpr: 3.42,
    latency_ms: 0.001,
  },
  {
    model: "Random Forest (100 Trees)",
    roc_auc: 0.9621,
    pr_auc: 0.8935,
    recall: 91.8,
    precision: 88.6,
    f1_score: 0.9017,
    fpr: 0.65,
    latency_ms: 0.006,
  },
  {
    model: "HistGradientBoosting (Hybrid NBFDS)",
    roc_auc: 0.9874,
    pr_auc: 0.9412,
    recall: 95.5,
    precision: 91.4,
    f1_score: 0.934,
    fpr: 0.18,
    latency_ms: 0.007,
  },
];

export const TOP_FEATURE_IMPORTANCE = [
  { feature: "sim_swap_within_48h", weight: 0.224 },
  { feature: "balance_depletion_ratio", weight: 0.186 },
  { feature: "sim_swap_ussd_risk", weight: 0.142 },
  { feature: "failed_pin_attempts_1h", weight: 0.115 },
  { feature: "nocturnal_drain_risk", weight: 0.088 },
  { feature: "device_anomaly", weight: 0.064 },
  { feature: "amount_log", weight: 0.052 },
  { feature: "is_foreign_ip", weight: 0.041 },
  { feature: "velocity_1h", weight: 0.033 },
  { feature: "is_fintech_destination", weight: 0.024 },
  { feature: "amount_to_avg_ratio", weight: 0.018 },
  { feature: "is_new_beneficiary", weight: 0.013 },
];

export const HISTORICAL_NIGERIA_FRAUD_TREND = [
  { year: "2020", loss_billion_ngn: 5.33, cases: 146151 },
  { year: "2021", loss_billion_ngn: 12.72, cases: 123718 },
  { year: "2022", loss_billion_ngn: 14.32, cases: 101669 },
  { year: "2023", loss_billion_ngn: 17.67, cases: 95620 },
  { year: "2024", loss_billion_ngn: 52.26, cases: 70111 },
];

export interface ScenarioPreset {
  id: string;
  name: string;
  typology: FraudTypology;
  expectedDecision: FraudDecision;
  badge: string;
  description: string;
  payload: Omit<TransactionInput, "transaction_id">;
}

export const SCENARIO_PRESETS: ScenarioPreset[] = [
  {
    id: "legit-pos",
    name: "Legitimate Daytime POS Purchase",
    typology: "LEGITIMATE",
    expectedDecision: "APPROVE",
    badge: "Legitimate",
    description: "Verified Lagos customer, known device, low balance depletion (1.9%) at GTBank merchant.",
    payload: {
      account_number: "0123456789",
      bvn_hash: "BVN88877766655",
      kyc_tier: 3,
      customer_age: 42,
      channel: "POS",
      amount_ngn: 3500,
      account_balance_before: 180000,
      account_balance_after: 176500,
      balance_depletion_ratio: 0.019,
      destination_bank_code: "058",
      destination_bank_name: "Guaranty Trust Bank",
      is_fintech_destination: 0,
      hour_of_day: 14,
      is_weekend: 0,
      is_night_time: 0,
      location_state: "Lagos",
      state_matches_profile: 1,
      is_foreign_ip: 0,
      device_matches_profile: 1,
      sim_swap_within_48h: 0,
      failed_pin_attempts_1h: 0,
      velocity_1h: 1,
      velocity_24h: 3,
      amount_transacted_24h: 12000,
      is_new_beneficiary: 0,
    },
  },
  {
    id: "sim-swap-ussd",
    name: "SIM-Swap USSD Nocturnal Drain",
    typology: "SIM_SWAP_USSD_DRAIN",
    expectedDecision: "DECLINE",
    badge: "Layer 1 + ML",
    description: "Recent telco SIM swap (<48h), 2:00 AM USSD *737# transfer near ₦20k cap, 3 failed PINs, 95% balance drain to OPay.",
    payload: {
      account_number: "0198765432",
      bvn_hash: "BVN22233445566",
      kyc_tier: 2,
      customer_age: 34,
      channel: "USSD",
      amount_ngn: 19500,
      account_balance_before: 20500,
      account_balance_after: 1000,
      balance_depletion_ratio: 0.951,
      destination_bank_code: "100004",
      destination_bank_name: "OPay Digital Services",
      is_fintech_destination: 1,
      hour_of_day: 2,
      is_weekend: 0,
      is_night_time: 1,
      location_state: "Abuja FCT",
      state_matches_profile: 0,
      is_foreign_ip: 0,
      device_matches_profile: 0,
      sim_swap_within_48h: 1,
      failed_pin_attempts_1h: 3,
      velocity_1h: 5,
      velocity_24h: 9,
      amount_transacted_24h: 58000,
      is_new_beneficiary: 1,
    },
  },
  {
    id: "social-engineering",
    name: "Social Engineering / Vishing Takeover",
    typology: "SOCIAL_ENGINEERING_PHISHING",
    expectedDecision: "DECLINE",
    badge: "ML High Risk",
    description: "Unfamiliar device login after OTP vishing call; ₦650,000 drained (92% balance) to newly added PalmPay wallet.",
    payload: {
      account_number: "0145678912",
      bvn_hash: "BVN44455667788",
      kyc_tier: 3,
      customer_age: 51,
      channel: "NIP_MOBILE",
      amount_ngn: 650000,
      account_balance_before: 705000,
      account_balance_after: 55000,
      balance_depletion_ratio: 0.922,
      destination_bank_code: "100033",
      destination_bank_name: "PalmPay Limited",
      is_fintech_destination: 1,
      hour_of_day: 16,
      is_weekend: 0,
      is_night_time: 0,
      location_state: "Rivers",
      state_matches_profile: 0,
      is_foreign_ip: 0,
      device_matches_profile: 0,
      sim_swap_within_48h: 0,
      failed_pin_attempts_1h: 1,
      velocity_1h: 4,
      velocity_24h: 7,
      amount_transacted_24h: 920000,
      is_new_beneficiary: 1,
    },
  },
  {
    id: "mule-burst",
    name: "Mule Account Burst Layering",
    typology: "MULE_ACCOUNT_BURST",
    expectedDecision: "DECLINE",
    badge: "ML Velocity Burst",
    description: "Rapid dispersion of ₦2.4M across multiple new beneficiaries (8 txns in 1h, 97% balance depletion).",
    payload: {
      account_number: "0177665544",
      bvn_hash: "BVN55566778899",
      kyc_tier: 3,
      customer_age: 24,
      channel: "NIP_MOBILE",
      amount_ngn: 2400000,
      account_balance_before: 2475000,
      account_balance_after: 75000,
      balance_depletion_ratio: 0.97,
      destination_bank_code: "090405",
      destination_bank_name: "Moniepoint MFB",
      is_fintech_destination: 1,
      hour_of_day: 13,
      is_weekend: 0,
      is_night_time: 0,
      location_state: "Lagos",
      state_matches_profile: 1,
      is_foreign_ip: 0,
      device_matches_profile: 1,
      sim_swap_within_48h: 0,
      failed_pin_attempts_1h: 0,
      velocity_1h: 8,
      velocity_24h: 16,
      amount_transacted_24h: 4800000,
      is_new_beneficiary: 1,
    },
  },
  {
    id: "pos-skimming",
    name: "POS Agent Cash-Out & Skimming",
    typology: "POS_TERMINAL_TAMPER",
    expectedDecision: "DECLINE",
    badge: "POS Anomaly",
    description: "Late-evening cloned card attempt at remote Moniepoint POS agent with 3 failed PINs and 88% depletion.",
    payload: {
      account_number: "0166223344",
      bvn_hash: "BVN66677889900",
      kyc_tier: 2,
      customer_age: 39,
      channel: "POS",
      amount_ngn: 120000,
      account_balance_before: 136000,
      account_balance_after: 16000,
      balance_depletion_ratio: 0.882,
      destination_bank_code: "090405",
      destination_bank_name: "Moniepoint MFB",
      is_fintech_destination: 1,
      hour_of_day: 22,
      is_weekend: 1,
      is_night_time: 0,
      location_state: "Ogun",
      state_matches_profile: 0,
      is_foreign_ip: 0,
      device_matches_profile: 0,
      sim_swap_within_48h: 0,
      failed_pin_attempts_1h: 3,
      velocity_1h: 5,
      velocity_24h: 9,
      amount_transacted_24h: 240000,
      is_new_beneficiary: 1,
    },
  },
  {
    id: "branch-insider",
    name: "Branch Core Override / Insider Threat",
    typology: "BRANCH_CORE_INSIDER_OVERRIDE",
    expectedDecision: "DECLINE",
    badge: "High-Value Breach",
    description: "Anomalous ₦18.5M off-hours branch debit on dormant corporate account from mismatched terminal (96% depletion).",
    payload: {
      account_number: "0111998877",
      bvn_hash: "BVN77788990011",
      kyc_tier: 3,
      customer_age: 58,
      channel: "BRANCH",
      amount_ngn: 18500000,
      account_balance_before: 19200000,
      account_balance_after: 700000,
      balance_depletion_ratio: 0.964,
      destination_bank_code: "044",
      destination_bank_name: "Access Bank",
      is_fintech_destination: 0,
      hour_of_day: 23,
      is_weekend: 1,
      is_night_time: 1,
      location_state: "Kano",
      state_matches_profile: 0,
      is_foreign_ip: 0,
      device_matches_profile: 0,
      sim_swap_within_48h: 0,
      failed_pin_attempts_1h: 2,
      velocity_1h: 4,
      velocity_24h: 6,
      amount_transacted_24h: 22000000,
      is_new_beneficiary: 1,
    },
  },
  {
    id: "foreign-nocturnal-stepup",
    name: "Foreign IP Nocturnal Drain (Step-Up)",
    typology: "NOCTURNAL_CREDENTIAL_STUFFING",
    expectedDecision: "STEP_UP_CHALLENGE",
    badge: "Rule 04 Step-Up",
    description: "3:00 AM web transfer from foreign VPN IP draining 89% of balance — triggers CBN Step-Up Biometric/OTP Challenge.",
    payload: {
      account_number: "0133445566",
      bvn_hash: "BVN33344556677",
      kyc_tier: 3,
      customer_age: 31,
      channel: "NIP_WEB",
      amount_ngn: 320000,
      account_balance_before: 360000,
      account_balance_after: 40000,
      balance_depletion_ratio: 0.889,
      destination_bank_code: "057",
      destination_bank_name: "Zenith Bank",
      is_fintech_destination: 0,
      hour_of_day: 3,
      is_weekend: 0,
      is_night_time: 1,
      location_state: "Lagos",
      state_matches_profile: 1,
      is_foreign_ip: 1,
      device_matches_profile: 1,
      sim_swap_within_48h: 0,
      failed_pin_attempts_1h: 0,
      velocity_1h: 1,
      velocity_24h: 2,
      amount_transacted_24h: 350000,
      is_new_beneficiary: 0,
    },
  },
  {
    id: "bvn-watchlist-hit",
    name: "CBN BVN Watchlist Instant Block",
    typology: "MULE_ACCOUNT_BURST",
    expectedDecision: "DECLINE",
    badge: "Rule 01 Watchlist",
    description: "BVN99999999999 matches the active CBN March 2026 Temporary Fraud Watchlist — blocked in <1 ms bypassing ML.",
    payload: {
      account_number: "0100009999",
      bvn_hash: "BVN99999999999",
      kyc_tier: 3,
      customer_age: 29,
      channel: "NIP_MOBILE",
      amount_ngn: 15000,
      account_balance_before: 250000,
      account_balance_after: 235000,
      balance_depletion_ratio: 0.06,
      destination_bank_code: "011",
      destination_bank_name: "First Bank of Nigeria",
      is_fintech_destination: 0,
      hour_of_day: 11,
      is_weekend: 0,
      is_night_time: 0,
      location_state: "Lagos",
      state_matches_profile: 1,
      is_foreign_ip: 0,
      device_matches_profile: 1,
      sim_swap_within_48h: 0,
      failed_pin_attempts_1h: 0,
      velocity_1h: 1,
      velocity_24h: 1,
      amount_transacted_24h: 15000,
      is_new_beneficiary: 0,
    },
  },
  {
    id: "tier1-limit",
    name: "KYC Tier-1 Limit Breach (> ₦50,000)",
    typology: "MULE_ACCOUNT_BURST",
    expectedDecision: "DECLINE",
    badge: "Rule 02 Tier-1",
    description: "Tier-1 KYC account attempting ₦85,000 transfer — violates CBN Financial Inclusion ₦50,000 single-transaction ceiling.",
    payload: {
      account_number: "0155001122",
      bvn_hash: "BVN12345678901",
      kyc_tier: 1,
      customer_age: 22,
      channel: "NIP_MOBILE",
      amount_ngn: 85000,
      account_balance_before: 110000,
      account_balance_after: 25000,
      balance_depletion_ratio: 0.773,
      destination_bank_code: "100004",
      destination_bank_name: "OPay Digital Services",
      is_fintech_destination: 1,
      hour_of_day: 15,
      is_weekend: 0,
      is_night_time: 0,
      location_state: "Enugu",
      state_matches_profile: 1,
      is_foreign_ip: 0,
      device_matches_profile: 1,
      sim_swap_within_48h: 0,
      failed_pin_attempts_1h: 0,
      velocity_1h: 1,
      velocity_24h: 2,
      amount_transacted_24h: 85000,
      is_new_beneficiary: 0,
    },
  },
];
