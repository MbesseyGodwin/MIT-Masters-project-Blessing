import React from "react";
import { AlertTriangle, CheckCircle2, XCircle } from "lucide-react";
import type {
  AttributionFactor,
  FraudDecision,
  MlBreakdown,
  PaymentChannel,
  PipelineStepTrace,
} from "@nbfds/shared";
import { BaseModal } from "../ui/BaseModal";
import { Button, StatusPill } from "../ui/Primitives";
import {
  PipelineTraceStepper,
  RiskScoreGauge,
  ShapAttributionChart,
  formatNaira,
} from "./NbfdsWidgets";

export interface StoredTransaction {
  id: number;
  transaction_id: string;
  account_token: string;
  bvn_token: string;
  kyc_tier: number;
  channel: PaymentChannel;
  amount_ngn: number;
  balance_depletion_ratio: number;
  destination_bank_name: string;
  location_state: string;
  decision: FraudDecision;
  risk_score: number;
  confidence_level: string;
  triggered_by: string;
  rule_triggered: string | null;
  primary_reason: string;
  explanations: string[];
  attributions: AttributionFactor[];
  features: Record<string, number>;
  ml_breakdown?: MlBreakdown | null;
  pipeline_trace: PipelineStepTrace[];
  action_recommended: string;
  latency_ms: number;
  created_at: string;
}

const LEGACY_REASON_MAP: Record<string, string> = {
  CBN_REGULATORY_BVN_WATCHLIST_MATCH:
    "Blocked by CBN March 2026 BVN Watchlist: The sender's BVN matched an active entry on the 24-hour Temporary Fraud Watchlist, halting settlement immediately.",
  KYC_TIER_1_LIMIT_EXCEEDED:
    "Blocked by CBN KYC Tier-1 Limit: A Tier-1 account attempted a single transfer exceeding the ₦50,000 regulatory ceiling.",
  HIGH_RISK_SIM_SWAP_USSD_INTERCEPT:
    "Blocked by SIM-Swap USSD Protection: A recent telecom SIM replacement (< 48h) combined with a USSD transfer and consecutive failed PIN attempts matched a SIM-swap takeover pattern.",
  ANOMALOUS_FOREIGN_NOCTURNAL_DRAIN:
    "Paused for Step-Up Authentication: A high-value late-night transfer from a foreign/VPN IP attempted to drain >85% of the account balance.",
  EXCESSIVE_FAILED_PIN_ATTEMPTS:
    "Blocked by Anti-Brute-Force Lockout: 4 or more consecutive failed PIN/OTP attempts were recorded within 1 hour.",
};

export function formatReadableReason(reason: string): string {
  return LEGACY_REASON_MAP[reason.trim()] ?? reason;
}

export const TransactionDetailModal: React.FC<{
  transaction: StoredTransaction | null;
  onClose: () => void;
  onDelete?: (txn: StoredTransaction) => void;
  onWatchlistBvn?: (txn: StoredTransaction) => void;
  onTeachModel?: (txn: StoredTransaction, label: 0 | 1) => void;
}> = ({ transaction, onClose, onDelete, onWatchlistBvn, onTeachModel }) => {
  if (!transaction) return null;

  const isPass = transaction.decision === "APPROVE";
  const isStepUp = transaction.decision === "STEP_UP_CHALLENGE";
  const readableReason = formatReadableReason(transaction.primary_reason);

  return (
    <BaseModal
      open={Boolean(transaction)}
      onClose={onClose}
      title={`Transaction Verdict — ${transaction.transaction_id}`}
      subtitle={`${transaction.channel} • ${formatNaira(transaction.amount_ngn)} • ${new Date(
        transaction.created_at
      ).toLocaleString()}`}
      severity={isPass ? "success" : isStepUp ? "warning" : "danger"}
      maxWidth="880px"
      icon={
        isPass ? (
          <CheckCircle2 className="w-5 h-5 text-emerald-400" />
        ) : isStepUp ? (
          <AlertTriangle className="w-5 h-5 text-amber-400" />
        ) : (
          <XCircle className="w-5 h-5 text-red-400" />
        )
      }
      footer={
        <div className="w-full flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {onTeachModel && (
              <>
                <Button variant="success" size="sm" onClick={() => onTeachModel(transaction, 0)}>
                  Teach ML: Legitimate
                </Button>
                <Button variant="danger" size="sm" onClick={() => onTeachModel(transaction, 1)}>
                  Teach ML: Fraud
                </Button>
              </>
            )}
            {!isPass && onWatchlistBvn && (
              <Button variant="warning" size="sm" onClick={() => onWatchlistBvn(transaction)}>
                Watchlist BVN (24h)
              </Button>
            )}
            {onDelete && (
              <Button variant="ghost" size="sm" onClick={() => onDelete(transaction)}>
                Delete
              </Button>
            )}
          </div>
          <Button variant="secondary" size="sm" onClick={onClose}>
            Close
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Clear Plain-Language Verdict Card */}
        <div
          className="rounded-xl p-4 space-y-2"
          style={{
            backgroundColor: isPass
              ? "rgba(6, 78, 59, 0.25)"
              : isStepUp
              ? "rgba(120, 53, 15, 0.25)"
              : "rgba(127, 29, 29, 0.28)",
            border: `1px solid ${isPass ? "#10b981" : isStepUp ? "#f59e0b" : "#ef4444"}`,
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-white">
              {isPass
                ? "Why This Transaction Passed"
                : isStepUp
                ? "Why Step-Up Verification Was Required"
                : "Why This Transaction Failed (Blocked)"}
            </span>
            <div className="flex items-center gap-2">
              <StatusPill label={transaction.triggered_by} tone="purple" />
              <span className="text-xs font-mono text-emerald-300">{transaction.latency_ms} ms</span>
            </div>
          </div>
          <p className="text-sm text-slate-100 leading-relaxed">{readableReason}</p>
        </div>

        {/* Explicit Machine Learning Decision Proof */}
        <div className="rounded-xl bg-slate-950 border border-blue-900/50 p-3.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-blue-300">
              Machine Learning Inference &amp; Self-Learning Evidence
            </span>
            <StatusPill
              label={
                transaction.ml_breakdown && transaction.ml_breakdown.trees_evaluated > 0
                  ? `ML Scored • ${transaction.ml_breakdown.trees_evaluated} Boosted Trees • Gen #${transaction.ml_breakdown.model_generation}`
                  : transaction.triggered_by === "POLICY_RULE_ENGINE"
                  ? "Layer 1 CBN Policy Rule (Fast Path)"
                  : "ML Hybrid Engine"
              }
              tone={transaction.triggered_by === "POLICY_RULE_ENGINE" ? "amber" : "blue"}
            />
          </div>
          {transaction.ml_breakdown ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div className="rounded-lg bg-slate-900 border border-slate-800 p-2">
                <div className="text-[10px] text-slate-400">Base 100-Tree GBDT</div>
                <div className="font-mono font-bold text-white">
                  {(transaction.ml_breakdown.base_gbdt_probability * 100).toFixed(2)}%
                </div>
              </div>
              <div className="rounded-lg bg-slate-900 border border-slate-800 p-2">
                <div className="text-[10px] text-slate-400">Self-Learning Shift</div>
                <div
                  className="font-mono font-bold"
                  style={{
                    color:
                      transaction.ml_breakdown.online_learning_delta > 0
                        ? "#f87171"
                        : transaction.ml_breakdown.online_learning_delta < 0
                        ? "#34d399"
                        : "#94a3b8",
                  }}
                >
                  {transaction.ml_breakdown.online_learning_delta >= 0 ? "+" : ""}
                  {(transaction.ml_breakdown.online_learning_delta * 100).toFixed(2)}%
                </div>
              </div>
              <div className="rounded-lg bg-slate-900 border border-slate-800 p-2">
                <div className="text-[10px] text-slate-400">Model Generation</div>
                <div className="font-mono font-bold text-blue-300">
                  Gen #{transaction.ml_breakdown.model_generation} ({transaction.ml_breakdown.learned_samples_count} learned)
                </div>
              </div>
              <div className="rounded-lg bg-slate-900 border border-slate-800 p-2">
                <div className="text-[10px] text-slate-400">Top Tree Splits</div>
                <div className="font-mono text-[10px] text-slate-200 truncate">
                  {transaction.ml_breakdown.top_tree_split_features.length > 0
                    ? transaction.ml_breakdown.top_tree_split_features
                        .slice(0, 2)
                        .map((s) => `${s.feature} (${s.splits})`)
                        .join(", ")
                    : "Bypassed by L1"}
                </div>
              </div>
            </div>
          ) : (
            <p className="text-[11px] text-slate-400">
              Scored by HistGradientBoostingClassifier (100 trees, 24 features).
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Left: Score & Metadata */}
          <div className="rounded-xl bg-slate-950 border border-slate-800 p-4 space-y-3">
            <RiskScoreGauge score={transaction.risk_score} />
            <div className="grid grid-cols-2 gap-2 pt-3 border-t border-slate-800 text-xs">
              <div>
                <div className="text-[10px] uppercase text-slate-500">Amount</div>
                <div className="font-semibold text-white">{formatNaira(transaction.amount_ngn)}</div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-slate-500">Balance Depletion</div>
                <div className="font-semibold text-white">
                  {(transaction.balance_depletion_ratio * 100).toFixed(1)}%
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-slate-500">Destination</div>
                <div className="text-slate-200">{transaction.destination_bank_name}</div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-slate-500">Location / Tier</div>
                <div className="text-slate-200">
                  {transaction.location_state} • KYC Tier {transaction.kyc_tier}
                </div>
              </div>
              <div className="col-span-2 pt-1 font-mono text-[11px] text-slate-400 space-y-0.5">
                <div>BVN Token (NDPA Sec. 39): {transaction.bvn_token}</div>
                <div>Account Token: {transaction.account_token}</div>
                {transaction.rule_triggered && (
                  <div className="text-red-400">Triggered Policy Rule: {transaction.rule_triggered}</div>
                )}
              </div>
            </div>
          </div>

          {/* Right: SHAP Attributions */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-200">
              Contributing Factors (NDPA Sec. 37 Explainability)
            </div>
            <ShapAttributionChart attributions={transaction.attributions ?? []} />
          </div>
        </div>

        {/* Multi-Tier Pipeline Trace */}
        {transaction.pipeline_trace && transaction.pipeline_trace.length > 0 && (
          <PipelineTraceStepper
            trace={transaction.pipeline_trace}
            totalLatencyMs={transaction.latency_ms}
          />
        )}
      </div>
    </BaseModal>
  );
};
