import { performance } from "perf_hooks";
import {
  AttributionFactor,
  FEATURE_COLUMNS,
  FraudDecision,
  FraudScoringResult,
  MlBreakdown,
  OnlineLearningState,
  PipelineStepTrace,
  RuleConfigRecord,
  TransactionInput,
  TransactionInputSchema,
} from "@nbfds/shared";
import { tokenizeIdentifier } from "./crypto";
import { OfflineGBDTModel } from "./gbdtModel";
import { OnlineSelfLearner } from "./onlineLearner";

export interface EngineRuntimeConfig {
  rules: Record<string, RuleConfigRecord>;
  activeWatchlistTokens: Set<string>;
  challengeThreshold: number;
  declineThreshold: number;
  simulateMlFailure?: boolean;
}

export const DEFAULT_BVN_WATCHLIST_RAW = [
  "BVN10000000001",
  "BVN20000000002",
  "BVN30000000003",
  "BVN99999999999",
];

export const DEFAULT_RULE_CONFIGS: RuleConfigRecord[] = [
  {
    rule_key: "RULE_01_BVN_WATCHLIST",
    name: "CBN 24-Hr Temporary BVN Watchlist",
    description: "Instantly declines transactions whose tokenized BVN matches the active CBN March 2026 Temporary Fraud Watchlist.",
    mandate: "CBN Circular (March 2026): Mandatory 24-hr Temporary Watchlist enforcement.",
    enabled: true,
    action: "DECLINE",
    params: { expiry_hours: 24 },
    updated_by: "SYSTEM_SEED",
    updated_at: new Date().toISOString(),
  },
  {
    rule_key: "RULE_02_TIER1_LIMIT",
    name: "KYC Tier-1 Single-Transaction Ceiling",
    description: "Declines KYC Tier-1 accounts attempting single transfers exceeding the ₦50,000 regulatory limit.",
    mandate: "CBN Financial Inclusion Guidelines: Tier-1 daily/single transaction ceiling.",
    enabled: true,
    action: "DECLINE",
    params: { max_amount_ngn: 50000 },
    updated_by: "SYSTEM_SEED",
    updated_at: new Date().toISOString(),
  },
  {
    rule_key: "RULE_03_SIM_SWAP_USSD",
    name: "SIM-Swap + USSD Intercept Lock",
    description: "Blocks USSD transactions initiated within 48h of a telco SIM swap with 2 or more failed PIN attempts.",
    mandate: "NCC / CBN Joint Working Group on Telecom-Banking Fraud Security.",
    enabled: true,
    action: "DECLINE",
    params: { min_failed_pins: 2 },
    updated_by: "SYSTEM_SEED",
    updated_at: new Date().toISOString(),
  },
  {
    rule_key: "RULE_04_FOREIGN_NOCTURNAL",
    name: "Foreign IP Nocturnal Drain Step-Up",
    description: "Triggers biometric/OTP step-up challenge for nocturnal foreign IP transfers draining >85% of balance.",
    mandate: "CBN Risk-Based Cybersecurity Framework: Step-up biometric authentication trigger.",
    enabled: true,
    action: "STEP_UP_CHALLENGE",
    params: { min_depletion: 0.85, min_amount_ngn: 200000 },
    updated_by: "SYSTEM_SEED",
    updated_at: new Date().toISOString(),
  },
  {
    rule_key: "RULE_05_FAILED_PINS",
    name: "Excessive Failed PIN / OTP Lockout",
    description: "Instantly declines accounts exhibiting brute-force credential attempts (>= 4 failed PINs within 1 hour).",
    mandate: "Anti-brute-force credential lockout policy across electronic payment switches.",
    enabled: true,
    action: "DECLINE",
    params: { max_failed_pins_1h: 4 },
    updated_by: "SYSTEM_SEED",
    updated_at: new Date().toISOString(),
  },
  {
    rule_key: "TRIAGE_THRESHOLDS",
    name: "Layer 3 Tri-Band Risk Thresholds",
    description: "Maps continuous ML probability [0.0, 1.0] into APPROVE (<0.35), STEP_UP_CHALLENGE (0.35–0.70), and DECLINE (>=0.70).",
    mandate: "NBFDS FR-05 Tri-Band Decision Triage & NDPA Sec. 37 Explainability.",
    enabled: true,
    action: "CONFIG",
    params: { challenge_threshold: 0.35, decline_threshold: 0.70 },
    updated_by: "SYSTEM_SEED",
    updated_at: new Date().toISOString(),
  },
  {
    rule_key: "BEHAVIORAL_CRITERIA",
    name: "Layer 2 Behavioral & Contextual Risk Parameters",
    description: "Controls balance depletion alert floor, 1h velocity burst threshold, nocturnal window hours, and high-value branch override floor.",
    mandate: "NBFDS Table 4.1 Feature Store & Nigerian Multi-Channel Behavioral Profiling.",
    enabled: true,
    action: "CONFIG",
    params: {
      depletion_alert_ratio: 0.70,
      velocity_1h_spike: 4,
      nocturnal_start_hour: 23,
      nocturnal_end_hour: 4,
      branch_override_floor_ngn: 5000000,
    },
    updated_by: "SYSTEM_SEED",
    updated_at: new Date().toISOString(),
  },
];

export class HybridFraudEngine {
  private model: OfflineGBDTModel;
  private learner: OnlineSelfLearner;
  private defaultWatchlistTokens: Set<string>;
  private simSwapRegistry: Map<string, number> = new Map(); // account/bvn token -> epoch ms

  constructor(artifactPath?: string) {
    this.model = new OfflineGBDTModel(artifactPath);
    this.learner = new OnlineSelfLearner();
    this.defaultWatchlistTokens = new Set(
      DEFAULT_BVN_WATCHLIST_RAW.map((bvn) => tokenizeIdentifier(bvn))
    );
  }

  public isLoaded(): boolean {
    return this.model.isLoaded();
  }

  public getModelMetadata() {
    return this.model.getMetadata();
  }

  public getOnlineLearningState(): OnlineLearningState {
    return this.learner.getState();
  }

  public loadOnlineLearningState(state: OnlineLearningState): void {
    this.learner.loadState(state);
  }

  public resetOnlineLearning(): OnlineLearningState {
    return this.learner.reset();
  }

  public scaleRawFeatureMap(rawFeatures: Record<string, number>): number[] {
    const fakeTxn = {
      transaction_id: "SCALE",
      account_number: "0100000000",
      bvn_hash: "BVN00000000000",
      channel: "NIP_MOBILE" as const,
      amount_ngn: 1000,
      account_balance_before: 10000,
      destination_bank_code: "058",
      destination_bank_name: "Guaranty Trust Bank",
      hour_of_day: 14,
      location_state: "Lagos",
      amount_transacted_24h: 10000,
    };
    const meta = this.model.getMetadata();
    if (!meta) return FEATURE_COLUMNS.map((c) => rawFeatures[c] ?? 0);
    // Compute scaled vector using model artifact scaler via helper
    const dummy = this.model.extractFeatures({
      ...fakeTxn,
      amount_ngn: Math.expm1(rawFeatures.amount_log ?? 0) || 1,
      balance_depletion_ratio: rawFeatures.balance_depletion_ratio ?? 0,
      velocity_1h: rawFeatures.velocity_1h ?? 1,
      velocity_24h: rawFeatures.velocity_24h ?? 1,
      failed_pin_attempts_1h: rawFeatures.failed_pin_attempts_1h ?? 0,
      customer_age: rawFeatures.customer_age ?? 34,
      sim_swap_within_48h: rawFeatures.sim_swap_within_48h ?? 0,
      is_night_time: rawFeatures.is_night_time ?? 0,
      is_weekend: rawFeatures.is_weekend ?? 0,
      device_matches_profile: 1 - (rawFeatures.device_anomaly ?? 0),
      state_matches_profile: 1 - (rawFeatures.location_anomaly ?? 0),
      is_foreign_ip: rawFeatures.is_foreign_ip ?? 0,
      is_fintech_destination: rawFeatures.is_fintech_destination ?? 0,
      is_new_beneficiary: rawFeatures.is_new_beneficiary ?? 0,
      kyc_tier: rawFeatures.kyc_tier ?? 2,
      channel:
        rawFeatures.channel_USSD === 1
          ? "USSD"
          : rawFeatures.channel_POS === 1
          ? "POS"
          : rawFeatures.channel_NIP_WEB === 1
          ? "NIP_WEB"
          : rawFeatures.channel_ATM === 1
          ? "ATM"
          : rawFeatures.channel_BRANCH === 1
          ? "BRANCH"
          : "NIP_MOBILE",
    });
    return dummy.scaledVector;
  }

  public learnFromTransactionFeatures(
    rawFeatures: Record<string, number>,
    trueLabel: 0 | 1
  ): { priorProbability: number; updatedProbability: number; state: OnlineLearningState } {
    const scaled = this.scaleRawFeatureMap(rawFeatures);
    const baseRaw = this.model.isLoaded() ? this.model.predictProbability(scaled).rawLogOdds : 0;
    return this.learner.learnFromFeedback(scaled, baseRaw, trueLabel);
  }

  /**
   * Simulates receiving a real-time Telco SIM-Swap Webhook (MTN, Airtel, Glo, 9mobile)
   */
  public registerTelcoSimSwap(identifier: string): { token: string; expiresAt: string } {
    const token = tokenizeIdentifier(identifier);
    const expiresEpoch = Date.now() + 48 * 3600 * 1000;
    this.simSwapRegistry.set(token, expiresEpoch);
    return { token, expiresAt: new Date(expiresEpoch).toISOString() };
  }

  public hasRecentTelcoSimSwap(accountToken: string, bvnToken: string): boolean {
    const now = Date.now();
    const accExp = this.simSwapRegistry.get(accountToken);
    if (accExp && accExp > now) return true;
    const bvnExp = this.simSwapRegistry.get(bvnToken);
    if (bvnExp && bvnExp > now) return true;
    return false;
  }

  private getDefaultRuntimeConfig(): EngineRuntimeConfig {
    const rulesMap: Record<string, RuleConfigRecord> = {};
    for (const r of DEFAULT_RULE_CONFIGS) {
      rulesMap[r.rule_key] = r;
    }
    return {
      rules: rulesMap,
      activeWatchlistTokens: this.defaultWatchlistTokens,
      challengeThreshold: 0.35,
      declineThreshold: 0.70,
    };
  }

  public buildAttributions(
    txn: TransactionInput,
    rawFeatures: Record<string, number>,
    mlProb: number
  ): AttributionFactor[] {
    const factors: AttributionFactor[] = [];

    if (rawFeatures.sim_swap_within_48h === 1) {
      factors.push({
        feature: "sim_swap_within_48h",
        label: "Recent Telecom SIM Replacement (< 48 Hours)",
        impact: 0.34,
        valueDisplay: "Active (48h Window)",
        reason:
          "This customer's mobile line was recently swapped on the telecom network within the last 48 hours. Fraudsters routinely hijack SIMs to intercept bank OTPs and reset USSD PINs.",
      });
    }
    if (rawFeatures.sim_swap_ussd_risk === 1) {
      factors.push({
        feature: "sim_swap_ussd_risk",
        label: "SIM-Swap + USSD Channel Attack Pattern",
        impact: 0.24,
        valueDisplay: "High-Risk Combination",
        reason:
          "A USSD (*xxx#) transfer is being attempted immediately after a recent SIM swap — the primary signature of Nigerian SIM-swap account-draining attacks.",
      });
    }
    if (rawFeatures.balance_depletion_ratio > 0.7) {
      const pct = (rawFeatures.balance_depletion_ratio * 100).toFixed(1);
      factors.push({
        feature: "balance_depletion_ratio",
        label: "Severe Account Balance Depletion",
        impact: Number((0.15 + (rawFeatures.balance_depletion_ratio - 0.7) * 0.5).toFixed(2)),
        valueDisplay: `${pct}% of Balance`,
        reason: `This single transfer attempts to move ${pct}% of the customer's available funds (₦${txn.amount_ngn.toLocaleString()} out of ₦${txn.account_balance_before.toLocaleString()}), which strongly indicates an account-emptying attempt.`,
      });
    } else if (rawFeatures.balance_depletion_ratio < 0.2) {
      factors.push({
        feature: "balance_depletion_ratio",
        label: "Healthy Balance Proportion",
        impact: -0.14,
        valueDisplay: `${(rawFeatures.balance_depletion_ratio * 100).toFixed(1)}% of Balance`,
        reason: `Only ${(rawFeatures.balance_depletion_ratio * 100).toFixed(1)}% of the account balance is being spent, which matches normal everyday customer spending.`,
      });
    }

    if (rawFeatures.failed_pin_attempts_1h >= 2) {
      factors.push({
        feature: "failed_pin_attempts_1h",
        label: "Multiple Failed PIN / OTP Attempts",
        impact: Number(Math.min(0.12 * rawFeatures.failed_pin_attempts_1h, 0.36).toFixed(2)),
        valueDisplay: `${rawFeatures.failed_pin_attempts_1h} Failed Tries`,
        reason: `${rawFeatures.failed_pin_attempts_1h} consecutive incorrect PIN or OTP entries were recorded in the last hour, suggesting someone is guessing or brute-forcing the customer's credentials.`,
      });
    }

    if (rawFeatures.nocturnal_drain_risk === 1) {
      factors.push({
        feature: "nocturnal_drain_risk",
        label: "Late-Night Account Drain Window",
        impact: 0.21,
        valueDisplay: `${txn.hour_of_day}:00 hrs`,
        reason: `High-depletion transfer initiated at ${txn.hour_of_day}:00 hrs (nocturnal hours between 11 PM and 4 AM), when victims are asleep and unable to notice debit alerts.`,
      });
    } else if (rawFeatures.is_night_time === 1) {
      factors.push({
        feature: "is_night_time",
        label: "Unusual Nocturnal Timing",
        impact: 0.12,
        valueDisplay: `${txn.hour_of_day}:00 hrs`,
        reason: `Transaction initiated during off-peak night hours (${txn.hour_of_day}:00 hrs), which carries elevated fraud risk compared to daytime activity.`,
      });
    }

    if (rawFeatures.device_anomaly === 1) {
      factors.push({
        feature: "device_anomaly",
        label: "Unrecognized Device / Phone",
        impact: 0.19,
        valueDisplay: "Unknown Device",
        reason:
          "The transfer is coming from a phone, browser, or terminal that does not match the customer's registered device fingerprint — a key sign of phishing or account takeover.",
      });
    } else {
      factors.push({
        feature: "device_anomaly",
        label: "Recognized Customer Device",
        impact: -0.12,
        valueDisplay: "Verified Device",
        reason: "Transaction originated from the customer's known, previously verified hardware device.",
      });
    }

    if (rawFeatures.is_foreign_ip === 1) {
      factors.push({
        feature: "is_foreign_ip",
        label: "Foreign Country / VPN IP Address",
        impact: 0.23,
        valueDisplay: "Foreign / VPN",
        reason:
          "The request originated from an IP address outside Nigeria or behind a VPN proxy, which is unusual for this domestic retail account.",
      });
    }

    if (rawFeatures.location_anomaly === 1) {
      factors.push({
        feature: "location_anomaly",
        label: "Unusual Location / State Mismatch",
        impact: 0.11,
        valueDisplay: txn.location_state,
        reason: `Transaction originated from ${txn.location_state}, which does not match the customer's registered home state.`,
      });
    }

    if (rawFeatures.velocity_1h >= 4) {
      factors.push({
        feature: "velocity_1h",
        label: "Rapid Transfer Burst (1-Hour Velocity)",
        impact: 0.18,
        valueDisplay: `${rawFeatures.velocity_1h} transfers/hr`,
        reason: `${rawFeatures.velocity_1h} outgoing transfers were attempted within 1 hour — a high-speed burst pattern typical of mule accounts rapidly dispersing stolen funds.`,
      });
    }

    if (rawFeatures.is_fintech_destination === 1 && rawFeatures.is_new_beneficiary === 1) {
      factors.push({
        feature: "is_fintech_destination",
        label: "First-Time Transfer to Digital Wallet",
        impact: 0.16,
        valueDisplay: txn.destination_bank_name,
        reason: `Funds are being pushed to a brand-new beneficiary wallet at ${txn.destination_bank_name} with no prior relationship — a common cash-out rail for fraud syndicates.`,
      });
    }

    if (txn.channel === "BRANCH" && txn.amount_ngn >= 5000000 && rawFeatures.balance_depletion_ratio > 0.8) {
      factors.push({
        feature: "channel_BRANCH",
        label: "High-Value Branch Core Override Risk",
        impact: 0.31,
        valueDisplay: `₦${txn.amount_ngn.toLocaleString()}`,
        reason: `Anomalous ₦${txn.amount_ngn.toLocaleString()} branch debit depleting ${(rawFeatures.balance_depletion_ratio * 100).toFixed(1)}% of the account from an unrecognized terminal — requires immediate executive dual-authorization.`,
      });
    }

    // Sort by absolute impact descending
    factors.sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact));

    if (factors.length === 0 || (mlProb < 0.35 && factors.every((f) => f.impact <= 0))) {
      factors.unshift({
        feature: "behavioral_baseline",
        label: "Behavioral Baseline Alignment",
        impact: -0.25,
        valueDisplay: "Normal",
        reason: "Transaction behavioral pattern aligns with legitimate Nigerian customer baseline.",
      });
    }

    return factors.slice(0, 6);
  }

  public processTransaction(
    rawInput: TransactionInput,
    runtimeConfig?: Partial<EngineRuntimeConfig>
  ): FraudScoringResult {
    const tTotalStart = performance.now();
    const parsed = TransactionInputSchema.parse(rawInput);

    const defaults = this.getDefaultRuntimeConfig();
    const config: EngineRuntimeConfig = {
      rules: runtimeConfig?.rules ?? defaults.rules,
      activeWatchlistTokens: runtimeConfig?.activeWatchlistTokens ?? defaults.activeWatchlistTokens,
      challengeThreshold: runtimeConfig?.challengeThreshold ?? defaults.challengeThreshold,
      declineThreshold: runtimeConfig?.declineThreshold ?? defaults.declineThreshold,
      simulateMlFailure: runtimeConfig?.simulateMlFailure ?? false,
    };

    // NDPA Section 39: Tokenize PII identifiers immediately
    const accountToken = tokenizeIdentifier(parsed.account_number);
    const bvnToken = tokenizeIdentifier(parsed.bvn_hash);

    // Enrich with active Telco SIM-Swap Webhook state if present
    const effectiveSimSwap =
      parsed.sim_swap_within_48h === 1 || this.hasRecentTelcoSimSwap(accountToken, bvnToken) ? 1 : 0;

    const effectiveTxn: TransactionInput = {
      ...parsed,
      sim_swap_within_48h: effectiveSimSwap,
      balance_depletion_ratio:
        parsed.balance_depletion_ratio ??
        Number((parsed.amount_ngn / (Math.max(parsed.account_balance_before, 0) + 1e-5)).toFixed(4)),
    };

    const trace: PipelineStepTrace[] = [];

    // =========================================================================
    // DECISION GATE 1 (LAYER 1): HARD CENTRAL BANK OF NIGERIA & SECURITY RULES
    // =========================================================================
    // Every transfer is checked against these 5 strict yes/no rules FIRST,
    // before Machine Learning runs. Each rule can also be toggled or tuned live
    // from the "Fraud Criteria & Parameters" screen (stored in SQLite).
    // =========================================================================
    const tL1Start = performance.now();
    let ruleTriggeredKey: string | null = null;
    let ruleAction: "PASS" | "DECLINE" | "STEP_UP_CHALLENGE" = "PASS";
    let ruleReason = "All statutory CBN rules passed.";

    const r1 = config.rules["RULE_01_BVN_WATCHLIST"];
    const r2 = config.rules["RULE_02_TIER1_LIMIT"];
    const r3 = config.rules["RULE_03_SIM_SWAP_USSD"];
    const r4 = config.rules["RULE_04_FOREIGN_NOCTURNAL"];
    const r5 = config.rules["RULE_05_FAILED_PINS"];

    const isWatchlisted =
      config.activeWatchlistTokens.has(bvnToken) || config.activeWatchlistTokens.has(parsed.bvn_hash);

    // -------------------------------------------------------------------------
    // CONDITION 1.1 — Central Bank of Nigeria (CBN) 24-Hr BVN Watchlist Check
    // IF Rule 1 is enabled AND the sender's Bank Verification Number (BVN)
    // matches an active entry on the Fraud Watchlist -> INSTANT DECLINE.
    // -------------------------------------------------------------------------
    if ((!r1 || r1.enabled) && isWatchlisted) {
      ruleTriggeredKey = "RULE_01_BVN_WATCHLIST";
      ruleAction = "DECLINE";
      ruleReason =
        "Blocked by CBN March 2026 BVN Watchlist: The sender's BVN is currently listed on the active 24-hour Temporary Fraud Watchlist. All outgoing transfers are automatically halted pending compliance clearance.";

    // -------------------------------------------------------------------------
    // CONDITION 1.2 — Know Your Customer (KYC) Tier-1 Transfer Limit
    // IF Rule 2 is enabled AND customer is KYC Tier 1 AND transfer amount is
    // greater than ₦50,000 (or configured cap) -> INSTANT DECLINE.
    // -------------------------------------------------------------------------
    } else if (
      (!r2 || r2.enabled) &&
      effectiveTxn.kyc_tier === 1 &&
      effectiveTxn.amount_ngn > Number(r2?.params?.max_amount_ngn ?? 50000)
    ) {
      const cap = Number(r2?.params?.max_amount_ngn ?? 50000);
      ruleTriggeredKey = "RULE_02_TIER1_LIMIT";
      ruleAction = "DECLINE";
      ruleReason = `Blocked by CBN KYC Tier-1 Limit: This Tier-1 account attempted to send ₦${effectiveTxn.amount_ngn.toLocaleString()}, which exceeds the statutory single-transaction limit of ₦${cap.toLocaleString()}.`;

    // -------------------------------------------------------------------------
    // CONDITION 1.3 — Phone-Chip Swap (SIM Swap) + Mobile Short Code (USSD)
    // IF Rule 3 is enabled AND a SIM swap happened within 48 hours
    // AND channel is USSD (*xxx#) AND wrong PIN tries >= 2 -> INSTANT DECLINE.
    // -------------------------------------------------------------------------
    } else if (
      (!r3 || r3.enabled) &&
      effectiveTxn.sim_swap_within_48h === 1 &&
      effectiveTxn.channel === "USSD" &&
      effectiveTxn.failed_pin_attempts_1h >= Number(r3?.params?.min_failed_pins ?? 2)
    ) {
      ruleTriggeredKey = "RULE_03_SIM_SWAP_USSD";
      ruleAction = "DECLINE";
      ruleReason = `Blocked by SIM-Swap USSD Protection: A recent telecom SIM replacement (< 48h) combined with a USSD transfer and ${effectiveTxn.failed_pin_attempts_1h} failed PIN attempts matches an active SIM-swap account-takeover attack.`;

    // -------------------------------------------------------------------------
    // CONDITION 1.4 — Anti-Brute-Force Wrong PIN / OTP Lockout
    // IF Rule 5 is enabled AND wrong PIN/OTP attempts in the last 1 hour
    // are 4 or more -> INSTANT DECLINE (Stops password-guessing attacks).
    // -------------------------------------------------------------------------
    } else if (
      (!r5 || r5.enabled) &&
      effectiveTxn.failed_pin_attempts_1h >= Number(r5?.params?.max_failed_pins_1h ?? 4)
    ) {
      ruleTriggeredKey = "RULE_05_FAILED_PINS";
      ruleAction = "DECLINE";
      ruleReason = `Blocked by Anti-Brute-Force Lockout: ${effectiveTxn.failed_pin_attempts_1h} consecutive failed PIN/OTP attempts were detected within 1 hour, exceeding the safety cap of ${Number(r5?.params?.max_failed_pins_1h ?? 4)}.`;

    // -------------------------------------------------------------------------
    // CONDITION 1.5 — Late-Night Foreign IP / VPN Account Drain
    // IF Rule 4 is enabled AND foreign/VPN IP == 1 AND night time (11PM–4AM)
    // AND balance emptied > 85% AND amount > ₦200,000 -> STEP_UP_CHALLENGE
    // (Transfer is paused until customer passes Biometrics or One-Time Password).
    // -------------------------------------------------------------------------
    } else if (
      (!r4 || r4.enabled) &&
      effectiveTxn.is_foreign_ip === 1 &&
      effectiveTxn.is_night_time === 1 &&
      (effectiveTxn.balance_depletion_ratio ?? 0) > Number(r4?.params?.min_depletion ?? 0.85) &&
      effectiveTxn.amount_ngn > Number(r4?.params?.min_amount_ngn ?? 200000)
    ) {
      ruleTriggeredKey = "RULE_04_FOREIGN_NOCTURNAL";
      ruleAction = "STEP_UP_CHALLENGE";
      ruleReason = `Paused for Step-Up Authentication: A high-value transfer (₦${effectiveTxn.amount_ngn.toLocaleString()}) was initiated from a foreign/VPN IP during late-night hours, depleting ${((effectiveTxn.balance_depletion_ratio ?? 0) * 100).toFixed(1)}% of the account balance. Biometric or hardware OTP verification is required.`;
    }

    const l1Latency = Number((performance.now() - tL1Start).toFixed(3));
    trace.push({
      layer: "Layer 1: Deterministic CBN Rules",
      status: ruleTriggeredKey ? "TRIGGERED" : "PASSED",
      latency_ms: l1Latency,
      summary: ruleTriggeredKey ? `${ruleTriggeredKey} → ${ruleAction}` : "All 5 statutory rules passed",
    });

    // Extract 24 features for audit & inspection even if Layer 1 declines
    const tFeatStart = performance.now();
    const { rawMap, scaledVector } = this.model.extractFeatures(effectiveTxn);
    const featLatency = Number((performance.now() - tFeatStart).toFixed(3));

    // =========================================================================
    // FAST-PATH EXIT GATE:
    // If Layer 1 returned "DECLINE", STOP immediately! We bypass Machine Learning
    // to guarantee sub-millisecond blocking and return risk_score = 1.0 (100%).
    // =========================================================================
    if (ruleAction === "DECLINE") {
      trace.push({
        layer: "Layer 2: ML Scoring Engine",
        status: "SKIPPED",
        latency_ms: 0,
        summary: "Bypassed due to Layer 1 instant regulatory decline (<1 ms fast path)",
      });
      trace.push({
        layer: "Layer 3: Decision & Explainability",
        status: "TRIGGERED",
        latency_ms: 0.05,
        summary: `Instant DECLINE (${ruleReason}) + CBN audit log`,
      });

      const totalLatency = Number((performance.now() - tTotalStart).toFixed(2));
      const attributions: AttributionFactor[] = [
        {
          feature: ruleTriggeredKey ?? "POLICY_RULE",
          label: `Deterministic Rule (${ruleTriggeredKey})`,
          impact: 1.0,
          valueDisplay: "BREACHED",
          reason: `Deterministic Policy Triggered: ${ruleReason}`,
        },
        ...this.buildAttributions(effectiveTxn, rawMap, 1.0).slice(0, 3),
      ];

      const learnState = this.learner.getState();
      const mlBreakdown: MlBreakdown = {
        model_name: "HistGradientBoostingClassifier (Bypassed by L1 Rule)",
        trees_evaluated: 0,
        base_gbdt_probability: 1.0,
        online_learning_delta: 0,
        final_ml_probability: 1.0,
        model_generation: learnState.generation,
        learned_samples_count: learnState.samples_learned,
        top_tree_split_features: [],
      };

      return {
        transaction_id: effectiveTxn.transaction_id,
        account_token: accountToken,
        bvn_token: bvnToken,
        decision: "DECLINE",
        risk_score: 1.0,
        confidence_level: "DETERMINISTIC_POLICY_MATCH",
        triggered_by: "POLICY_RULE_ENGINE",
        rule_triggered: ruleTriggeredKey,
        primary_reason: ruleReason,
        explanations: [
          `Deterministic Rule Triggered (${ruleTriggeredKey}): ${ruleReason}`,
          ...attributions.slice(1).map((a) => a.reason),
        ],
        attributions,
        features: rawMap,
        ml_breakdown: mlBreakdown,
        pipeline_trace: trace,
        action_recommended: "BLOCK_TRANSACTION_AND_FLAG_BVN",
        latency_ms: totalLatency,
        timestamp: effectiveTxn.timestamp ?? new Date().toISOString(),
      };
    }

    trace.push({
      layer: "Feature & Context Store (24 Predictors)",
      status: "PASSED",
      latency_ms: featLatency,
      summary: "Computed & scaled 24 behavioral and contextual features in memory",
    });

    // =========================================================================
    // DECISION GATE 2 (LAYER 2): MACHINE LEARNING + SELF-LEARNING ENGINE
    // =========================================================================
    // Step 2A: Run the 100-Tree Gradient Boosted Decision Tree (GBDT) model
    //          (see gbdtModel.ts -> predictProbability) on the 24 scaled clues.
    // Step 2B: Add the Online Self-Learning adjustment (see onlineLearner.ts)
    //          learned from past Fraud Analyst confirmations/corrections.
    // Step 2C: Check the Branch Insider Override condition (for large ₦5M+
    //          branch debits draining >80% of balance on an unknown terminal).
    // Step 2D: If the ML model is ever offline, fall back safely to penalty rules.
    // =========================================================================
    const tL2Start = performance.now();
    let mlProb = 0.05;
    let baseGbdtProb = 0.05;
    let onlineDeltaProb = 0;
    let treesEvaluated = 0;
    let topSplits: Array<{ feature: string; splits: number }> = [];
    let triggeredBy: FraudScoringResult["triggered_by"] = "HYBRID_ML_AND_BEHAVIORAL_ENGINE";
    const learnState = this.learner.getState();

    if (this.model.isLoaded() && !config.simulateMlFailure) {
      // Step 2A: Get base fraud score from the 100 exported decision trees
      const pred = this.model.predictProbability(scaledVector);
      baseGbdtProb = pred.probability;
      treesEvaluated = this.model.getMetadata()?.tree_count ?? 100;

      // Step 2B: Add self-learning adjustment (log-odds delta) from analyst feedback
      // and convert the combined score into a final 0% to 100% probability (sigmoid)
      const onlineLogOddsDelta = this.learner.computeLogOddsDelta(scaledVector);
      const combinedRaw = Math.max(Math.min(pred.rawLogOdds + onlineLogOddsDelta, 500), -500);
      mlProb = 1.0 / (1.0 + Math.exp(-combinedRaw));
      onlineDeltaProb = Number((mlProb - baseGbdtProb).toFixed(4));

      topSplits = Object.entries(pred.splitFeatureCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([feature, splits]) => ({ feature, splits }));

      const branchFloor = Number(config.rules["BEHAVIORAL_CRITERIA"]?.params?.branch_override_floor_ngn ?? 5000000);
      const depAlert = Number(config.rules["BEHAVIORAL_CRITERIA"]?.params?.depletion_alert_ratio ?? 0.7);
      // Step 2C — CONDITION 2.1 (Branch Insider Override Safeguard):
      // IF channel is BRANCH AND amount >= ₦5,000,000 AND balance drained > 80%
      // AND terminal/device is unrecognized -> force risk score to at least 91% (DECLINE).
      if (
        effectiveTxn.channel === "BRANCH" &&
        effectiveTxn.amount_ngn >= branchFloor &&
        rawMap.balance_depletion_ratio > Math.max(depAlert, 0.8) &&
        rawMap.device_anomaly === 1
      ) {
        mlProb = Math.max(mlProb, 0.91);
      }
      const l2Latency = Number((performance.now() - tL2Start).toFixed(3));
      trace.push({
        layer: "Layer 2: HistGradientBoosting ML + Self-Learning",
        status: "PASSED",
        latency_ms: l2Latency,
        summary: `Evaluated ${treesEvaluated} boosted trees (base ${(baseGbdtProb * 100).toFixed(1)}%) + Online Gen #${learnState.generation} (${onlineDeltaProb >= 0 ? "+" : ""}${(onlineDeltaProb * 100).toFixed(1)}%) → ${(mlProb * 100).toFixed(1)}%`,
      });
    } else {
      // Step 2D — GRACEFUL FALLBACK CONDITIONS (If ML model is unavailable):
      // Start at 5% base risk and add fixed risk weights for major fraud signals
      // so transfers are still screened even without the ML model file.
      triggeredBy = "FALLBACK_RULE_ENGINE";
      let score = 0.05;
      if (rawMap.sim_swap_within_48h === 1) score += 0.4;
      if (rawMap.balance_depletion_ratio > 0.8) score += 0.3;
      if (rawMap.device_anomaly === 1) score += 0.2;
      if (rawMap.is_foreign_ip === 1) score += 0.2;
      mlProb = Math.min(score, 0.99);
      baseGbdtProb = mlProb;
      const l2Latency = Number((performance.now() - tL2Start).toFixed(3));
      trace.push({
        layer: "Layer 2: Graceful Fallback Heuristic",
        status: "FALLBACK",
        latency_ms: l2Latency,
        summary: `ML unavailable — graceful fallback risk score ${mlProb.toFixed(4)}`,
      });
    }

    const mlBreakdown: MlBreakdown = {
      model_name: triggeredBy === "FALLBACK_RULE_ENGINE" ? "Fallback Heuristic" : "HistGradientBoostingClassifier + Online SGD",
      trees_evaluated: treesEvaluated,
      base_gbdt_probability: Number(baseGbdtProb.toFixed(4)),
      online_learning_delta: onlineDeltaProb,
      final_ml_probability: Number(mlProb.toFixed(4)),
      model_generation: learnState.generation,
      learned_samples_count: learnState.samples_learned,
      top_tree_split_features: topSplits,
    };

    // =========================================================================
    // DECISION GATE 3 (LAYER 3): FINAL TRI-BAND DECISION GATE
    // =========================================================================
    // This is the final gate that decides whether the money goes through or not,
    // using the two configurable risk thresholds (default: 0.35 and 0.70):
    //   1. IF Layer 1 flagged STEP_UP_CHALLENGE (Foreign Nocturnal Drain)
    //        -> STEP_UP_CHALLENGE (Require Biometric or Hardware OTP)
    //   2. ELSE IF Final ML Risk Score >= 0.70 (70% or higher)
    //        -> DECLINE (Block transfer & alert Compliance Officer)
    //   3. ELSE IF Final ML Risk Score >= 0.35 (Between 35% and 69.9%)
    //        -> STEP_UP_CHALLENGE (Request Second-Factor / OTP confirmation)
    //   4. ELSE (Final ML Risk Score < 0.35 / Below 35%)
    //        -> APPROVE (Allow instant bank settlement)
    // =========================================================================
    const tL3Start = performance.now();
    let decision: FraudDecision;
    let actionRecommended: string;

    if (ruleAction === "STEP_UP_CHALLENGE") {
      decision = "STEP_UP_CHALLENGE";
      actionRecommended = "TRIGGER_BIOMETRIC_OR_OTP_VERIFICATION";
    } else if (mlProb >= config.declineThreshold) {
      decision = "DECLINE";
      actionRecommended = "BLOCK_TRANSACTION_AND_NOTIFY_COMPLIANCE";
    } else if (mlProb >= config.challengeThreshold) {
      decision = "STEP_UP_CHALLENGE";
      actionRecommended = "REQUEST_SECOND_FACTOR_AUTHENTICATION";
    } else {
      decision = "APPROVE";
      actionRecommended = "ALLOW_IMMEDIATE_SETTLEMENT";
    }

    const attributions = this.buildAttributions(effectiveTxn, rawMap, mlProb);
    const explanations = attributions.map((a) => a.reason);
    const l3Latency = Number((performance.now() - tL3Start).toFixed(3));

    trace.push({
      layer: "Layer 3: Tri-Band Triage & SHAP XAI",
      status: decision === "APPROVE" ? "PASSED" : "TRIGGERED",
      latency_ms: l3Latency,
      summary: `${decision} (thresholds: ${config.challengeThreshold}/${config.declineThreshold}) with ${attributions.length} explanations`,
    });

    const totalLatency = Number((performance.now() - tTotalStart).toFixed(2));

    return {
      transaction_id: effectiveTxn.transaction_id,
      account_token: accountToken,
      bvn_token: bvnToken,
      decision,
      risk_score: Number(mlProb.toFixed(4)),
      confidence_level: mlProb > 0.85 || mlProb < 0.15 ? "VERY_HIGH" : "MODERATE",
      triggered_by: triggeredBy,
      rule_triggered: ruleTriggeredKey,
      primary_reason: ruleTriggeredKey ? `${ruleReason}: ${explanations[0]}` : explanations[0],
      explanations,
      attributions,
      features: rawMap,
      ml_breakdown: mlBreakdown,
      pipeline_trace: trace,
      action_recommended: actionRecommended,
      latency_ms: totalLatency,
      timestamp: effectiveTxn.timestamp ?? new Date().toISOString(),
    };
  }
}
