import React, { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, XCircle } from "lucide-react";
import {
  CHANNELS,
  FraudScoringResult,
  NIGERIAN_BANKS,
  NIGERIAN_STATES,
  PaymentChannel,
  SCENARIO_PRESETS,
  TransactionInput,
} from "@nbfds/shared";
import { BaseModal } from "../ui/BaseModal";
import { Button, FormField, StatusPill, inputBaseClass } from "../ui/Primitives";
import { AppSelect } from "../ui/AppSelect";
import { DecisionBadge, RiskScoreGauge, formatNaira } from "./NbfdsWidgets";
import type { LocalUser } from "../../types/window";

interface DemoAttempt {
  id: string;
  channel: PaymentChannel;
  recipient: string;
  amount: number;
  balanceBefore: number;
  result: FraudScoringResult;
  stepUpOverride?: "VERIFIED" | "FAILED";
}

function humanActionText(actionCode: string): string {
  switch (actionCode) {
    case "BLOCK_TRANSACTION_AND_FLAG_BVN":
      return "Block transfer immediately, log CBN regulatory breach, and flag BVN for compliance review.";
    case "BLOCK_TRANSACTION_AND_NOTIFY_COMPLIANCE":
      return "Block transfer before NIBSS settlement and escalate alert to Fraud Analyst queue.";
    case "TRIGGER_BIOMETRIC_OR_OTP_VERIFICATION":
    case "REQUEST_SECOND_FACTOR_AUTHENTICATION":
      return "Pause transfer and require customer hardware OTP or biometric face verification.";
    default:
      return "Clear transfer for immediate NIBSS NIP interbank settlement.";
  }
}

export const LiveTransferDemoModal: React.FC<{
  open: boolean;
  onClose: () => void;
  user: LocalUser;
  onTransferCompleted?: () => void;
}> = ({ open, onClose, user, onTransferCompleted }) => {
  const [channel, setChannel] = useState<PaymentChannel>("NIP_MOBILE");
  const [accountNumber, setAccountNumber] = useState("0123456789");
  const [bvn, setBvn] = useState("BVN88877766655");
  const [kycTier, setKycTier] = useState(3);
  const [balance, setBalance] = useState(450000);
  const [amount, setAmount] = useState(15000);
  const [bankCode, setBankCode] = useState("058");
  const [state, setState] = useState("Lagos");
  const [simSwap, setSimSwap] = useState(false);
  const [foreignIp, setForeignIp] = useState(false);
  const [nocturnal, setNocturnal] = useState(false);
  const [unfamiliarDevice, setUnfamiliarDevice] = useState(false);
  const [newBeneficiary, setNewBeneficiary] = useState(false);
  const [failedPins, setFailedPins] = useState(0);
  const [velocity1h, setVelocity1h] = useState(1);
  const [autoTrackVelocity, setAutoTrackVelocity] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [selectedAttempt, setSelectedAttempt] = useState<DemoAttempt | null>(null);
  const [history, setHistory] = useState<DemoAttempt[]>([]);
  const [otpInput, setOtpInput] = useState("482910");
  const [teachNotice, setTeachNotice] = useState<string | null>(null);

  const handleTeachAttempt = async (attempt: DemoAttempt, label: 0 | 1) => {
    const res = await window.nbfds.teachModel(
      attempt.id,
      label,
      "LIVE_DEMO_FEEDBACK",
      user.username,
      user.role,
      `Live Demo operator taught model this transfer is ${label === 1 ? "FRAUD" : "LEGITIMATE"}`
    );
    if (res) {
      setTeachNotice(
        `Model learned (Gen #${res.state.generation}): probability for this pattern shifted ${(
          res.priorProbability * 100
        ).toFixed(1)}% → ${(res.updatedProbability * 100).toFixed(1)}%. Re-send to test live!`
      );
      onTransferCompleted?.();
    }
  };

  const insufficientFunds = amount > balance;
  const depletionPct = balance > 0 ? Math.min((amount / balance) * 100, 999) : 100;

  // Smart pre-flight criteria preview
  const preflightSignals = useMemo(() => {
    const signals: Array<{ text: string; tone: "red" | "amber" | "green" }> = [];
    if (insufficientFunds) {
      signals.push({
        text: `Insufficient funds: Transfer (${formatNaira(amount)}) exceeds balance (${formatNaira(balance)})`,
        tone: "red",
      });
    }
    if (kycTier === 1 && amount > 50000) {
      signals.push({ text: "Tier-1 Limit Breach: Amount exceeds ₦50,000 CBN ceiling", tone: "red" });
    }
    if (simSwap && channel === "USSD" && failedPins >= 2) {
      signals.push({ text: "Rule 03 Trigger: SIM-Swap + USSD + ≥2 Failed PINs", tone: "red" });
    }
    if (failedPins >= 4) {
      signals.push({ text: "Rule 05 Trigger: ≥4 Failed PIN attempts lockout", tone: "red" });
    }
    if (foreignIp && nocturnal && depletionPct > 85 && amount > 200000) {
      signals.push({ text: "Rule 04 Trigger: Foreign Nocturnal Drain → Step-Up 2FA", tone: "amber" });
    }
    if (!insufficientFunds && depletionPct >= 75) {
      signals.push({ text: `High Depletion (${depletionPct.toFixed(1)}% of balance)`, tone: "amber" });
    }
    if (signals.length === 0) {
      signals.push({
        text: `Pre-flight clear • Depletion ${depletionPct.toFixed(1)}% • Velocity ${velocity1h}/hr`,
        tone: "green",
      });
    }
    return signals;
  }, [insufficientFunds, amount, balance, kycTier, simSwap, channel, failedPins, foreignIp, nocturnal, depletionPct, velocity1h]);

  const loadQuickPreset = (presetId: string) => {
    const p = SCENARIO_PRESETS.find((x) => x.id === presetId);
    if (!p) return;
    setChannel(p.payload.channel);
    setAccountNumber(p.payload.account_number);
    setBvn(p.payload.bvn_hash);
    setKycTier(p.payload.kyc_tier);
    setBalance(p.payload.account_balance_before);
    setAmount(p.payload.amount_ngn);
    setBankCode(p.payload.destination_bank_code);
    setState(p.payload.location_state);
    setSimSwap(p.payload.sim_swap_within_48h === 1);
    setForeignIp(p.payload.is_foreign_ip === 1);
    setNocturnal(p.payload.is_night_time === 1);
    setUnfamiliarDevice(p.payload.device_matches_profile === 0);
    setNewBeneficiary(p.payload.is_new_beneficiary === 1);
    setFailedPins(p.payload.failed_pin_attempts_1h);
    setVelocity1h(p.payload.velocity_1h);
  };

  const executeTransfer = async () => {
    if (insufficientFunds || amount <= 0) return;
    setSubmitting(true);
    try {
      const bank = NIGERIAN_BANKS.find((b) => b.code === bankCode) ?? NIGERIAN_BANKS[0];
      const depletion = Number((amount / (Math.max(balance, 1) + 1e-5)).toFixed(4));
      const payload: TransactionInput = {
        transaction_id: `DEMO_${Date.now().toString(36).toUpperCase()}`,
        account_number: accountNumber,
        bvn_hash: bvn,
        kyc_tier: kycTier,
        customer_age: 34,
        channel,
        amount_ngn: amount,
        account_balance_before: balance,
        account_balance_after: Math.max(balance - amount, 0),
        balance_depletion_ratio: depletion,
        destination_bank_code: bank.code,
        destination_bank_name: bank.name,
        is_fintech_destination: bank.isFintech ? 1 : 0,
        hour_of_day: nocturnal ? 2 : 14,
        is_weekend: 0,
        is_night_time: nocturnal ? 1 : 0,
        location_state: state,
        state_matches_profile: unfamiliarDevice ? 0 : 1,
        is_foreign_ip: foreignIp ? 1 : 0,
        device_matches_profile: unfamiliarDevice ? 0 : 1,
        sim_swap_within_48h: simSwap ? 1 : 0,
        failed_pin_attempts_1h: failedPins,
        velocity_1h: velocity1h,
        velocity_24h: Math.max(velocity1h + 2, 2),
        amount_transacted_24h: amount * 1.4,
        is_new_beneficiary: newBeneficiary ? 1 : 0,
      };

      const res = await window.nbfds.scoreTransaction(payload, `DEMO(${user.username})`, user.role);
      const attempt: DemoAttempt = {
        id: res.transaction_id,
        channel,
        recipient: bank.name,
        amount,
        balanceBefore: balance,
        result: res,
      };
      setSelectedAttempt(attempt);
      setHistory((prev) => [attempt, ...prev].slice(0, 15));
      if (res.decision === "APPROVE") {
        setBalance((b) => Math.max(b - amount, 0));
      }
      if (autoTrackVelocity) {
        setVelocity1h((v) => v + 1);
      }
      onTransferCompleted?.();
    } finally {
      setSubmitting(false);
    }
  };

  const resolveStepUp = (verified: boolean) => {
    if (!selectedAttempt) return;
    const updated: DemoAttempt = {
      ...selectedAttempt,
      stepUpOverride: verified ? "VERIFIED" : "FAILED",
    };
    setSelectedAttempt(updated);
    setHistory((prev) => prev.map((h) => (h.id === updated.id ? updated : h)));
    if (verified) {
      setBalance((b) => Math.max(b - updated.amount, 0));
    }
  };

  const passedCount = history.filter(
    (h) => h.result.decision === "APPROVE" || h.stepUpOverride === "VERIFIED"
  ).length;
  const blockedCount = history.filter(
    (h) => h.result.decision === "DECLINE" || h.stepUpOverride === "FAILED"
  ).length;

  return (
    <BaseModal
      open={open}
      onClose={onClose}
      title="Live Banking Transfer Demo Simulator"
      subtitle="Smart real-time transfer simulator with pre-flight balance/criteria checks and plain-language fraud explanations"
      severity="info"
      maxWidth="1080px"
    >
      <div className="space-y-4">
        {/* Quick Demo Scenarios */}
        <div className="flex flex-wrap items-center gap-1.5 pb-3 border-b border-slate-800">
          <span className="text-[11px] font-semibold text-slate-400 mr-1">Quick Test Cases:</span>
          {[
            { id: "legit-pos", label: "Legitimate Transfer", cls: "bg-emerald-950/60 border-emerald-700/50 text-emerald-300" },
            { id: "sim-swap-ussd", label: "SIM-Swap USSD Drain", cls: "bg-red-950/60 border-red-700/50 text-red-300" },
            { id: "tier1-limit", label: "Tier-1 > ₦50k Breach", cls: "bg-red-950/60 border-red-700/50 text-red-300" },
            { id: "bvn-watchlist-hit", label: "Watchlisted BVN", cls: "bg-red-950/60 border-red-700/50 text-red-300" },
            { id: "foreign-nocturnal-stepup", label: "Foreign 3AM Step-Up", cls: "bg-amber-950/60 border-amber-700/50 text-amber-300" },
            { id: "mule-burst", label: "Mule Burst (₦2.4M)", cls: "bg-red-950/60 border-red-700/50 text-red-300" },
          ].map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => loadQuickPreset(b.id)}
              className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold hover:brightness-125 transition ${b.cls}`}
            >
              {b.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left: Smart Transfer Simulator */}
          <div className="lg:col-span-6 rounded-xl bg-slate-950 border border-slate-800 p-4 space-y-3.5">
            <div
              className="rounded-xl p-3.5 text-white flex items-center justify-between gap-2"
              style={{
                background: "linear-gradient(135deg, #1e3a8a 0%, #0f172a 100%)",
                border: "1px solid rgba(59,130,246,0.3)",
              }}
            >
              <div>
                <div className="text-[10px] uppercase tracking-wider text-blue-200">Available Account Balance</div>
                <div className="text-xl font-bold tracking-tight mt-0.5">{formatNaira(balance)}</div>
                <div className="text-[10px] font-mono text-blue-200/80 mt-0.5">
                  NUBAN: {accountNumber} • Tier {kycTier} • Depletion: {depletionPct.toFixed(1)}%
                </div>
              </div>
              <div className="flex flex-col items-end gap-1.5">
                <StatusPill label={channel} tone="blue" />
                <button
                  type="button"
                  onClick={() => setBalance((b) => b + 500000)}
                  className="text-[10px] font-semibold px-2 py-0.5 rounded bg-blue-600/30 hover:bg-blue-600/50 border border-blue-400/40 text-blue-100"
                >
                  + Top Up ₦500k
                </button>
              </div>
            </div>

            {/* Smart Pre-Flight Criteria Monitor */}
            <div className="space-y-1">
              {preflightSignals.map((sig, i) => (
                <div
                  key={i}
                  className="rounded-lg px-2.5 py-1.5 text-[11px] font-medium"
                  style={{
                    backgroundColor:
                      sig.tone === "red"
                        ? "rgba(127, 29, 29, 0.35)"
                        : sig.tone === "amber"
                        ? "rgba(120, 53, 15, 0.35)"
                        : "rgba(6, 78, 59, 0.25)",
                    border: `1px solid ${
                      sig.tone === "red" ? "#ef4444" : sig.tone === "amber" ? "#f59e0b" : "#10b981"
                    }`,
                    color: sig.tone === "red" ? "#fca5a5" : sig.tone === "amber" ? "#fcd34d" : "#6ee7b7",
                  }}
                >
                  {sig.text}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <FormField label="Transfer Channel">
                <AppSelect
                  options={CHANNELS.map((c) => ({ value: c, label: c }))}
                  value={channel}
                  onChange={(v) => setChannel(v as PaymentChannel)}
                  isSearchable={false}
                />
              </FormField>
              <FormField label="Recipient Bank / Wallet">
                <AppSelect
                  options={NIGERIAN_BANKS.map((b) => ({ value: b.code, label: b.name }))}
                  value={bankCode}
                  onChange={setBankCode}
                />
              </FormField>

              <FormField label="Transfer Amount (₦)">
                <input
                  type="number"
                  className={inputBaseClass}
                  value={amount}
                  onChange={(e) => setAmount(Number(e.target.value))}
                />
              </FormField>
              <FormField label="Account Balance (₦)">
                <input
                  type="number"
                  className={inputBaseClass}
                  value={balance}
                  onChange={(e) => setBalance(Number(e.target.value))}
                />
              </FormField>

              <FormField label="Sender BVN">
                <input className={inputBaseClass} value={bvn} onChange={(e) => setBvn(e.target.value)} />
              </FormField>
              <FormField label="KYC Tier">
                <AppSelect
                  options={[
                    { value: 1, label: "KYC Tier 1 (₦50k)" },
                    { value: 2, label: "KYC Tier 2 (₦200k)" },
                    { value: 3, label: "KYC Tier 3 (₦5M)" },
                  ]}
                  value={kycTier}
                  onChange={setKycTier}
                  isSearchable={false}
                />
              </FormField>

              <FormField label="Location State">
                <AppSelect
                  options={NIGERIAN_STATES.map((s) => ({ value: s, label: s }))}
                  value={state}
                  onChange={setState}
                />
              </FormField>
              <FormField label="Failed PINs / 1h Velocity">
                <div className="flex gap-1.5">
                  <input
                    type="number"
                    min={0}
                    className={inputBaseClass}
                    value={failedPins}
                    onChange={(e) => setFailedPins(Number(e.target.value))}
                    title="Failed PIN attempts"
                  />
                  <input
                    type="number"
                    min={1}
                    className={inputBaseClass}
                    value={velocity1h}
                    onChange={(e) => setVelocity1h(Number(e.target.value))}
                    title="1h transaction velocity"
                  />
                </div>
              </FormField>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px] pt-1">
              {[
                { label: "SIM Swap (<48h)", checked: simSwap, set: setSimSwap },
                { label: "Foreign VPN IP", checked: foreignIp, set: setForeignIp },
                { label: "Nocturnal (2 AM)", checked: nocturnal, set: setNocturnal },
                { label: "Unfamiliar Device", checked: unfamiliarDevice, set: setUnfamiliarDevice },
                { label: "New Beneficiary", checked: newBeneficiary, set: setNewBeneficiary },
                { label: "Auto-Track Velocity", checked: autoTrackVelocity, set: setAutoTrackVelocity },
              ].map((t) => (
                <label
                  key={t.label}
                  className="flex items-center gap-1.5 rounded-lg bg-slate-900 border border-slate-800 px-2 py-1.5 cursor-pointer"
                >
                  <input type="checkbox" checked={t.checked} onChange={(e) => t.set(e.target.checked)} />
                  <span className="text-slate-200">{t.label}</span>
                </label>
              ))}
            </div>

            <Button
              variant="primary"
              className="w-full py-2.5 text-xs"
              disabled={submitting || insufficientFunds || amount <= 0}
              onClick={executeTransfer}
            >
              {insufficientFunds
                ? "Insufficient Funds — Top Up Balance First"
                : submitting
                ? "Evaluating via NBFDS Engine..."
                : `Send ${formatNaira(amount)} Transfer Now`}
            </Button>
          </div>

          {/* Right: Detailed Plain-Language Verdict & Session Pass/Fail Log */}
          <div className="lg:col-span-6 space-y-3.5 flex flex-col justify-between">
            {!selectedAttempt ? (
              <div className="rounded-xl bg-slate-950 border border-slate-800 p-8 text-center space-y-2 text-slate-400">
                <p className="text-sm font-semibold text-slate-200">Ready to Test Live Transfers</p>
                <p className="text-xs leading-relaxed">
                  Choose a quick test case or customize the transfer fields on the left, then click{" "}
                  <strong>Send Transfer Now</strong>. The engine will evaluate all active SQLite criteria and show a
                  plain-language breakdown of why the transfer passed, paused for 2FA, or was blocked.
                </p>
              </div>
            ) : (
              <div
                className="rounded-xl p-4 space-y-3"
                style={{
                  backgroundColor:
                    selectedAttempt.result.decision === "APPROVE" || selectedAttempt.stepUpOverride === "VERIFIED"
                      ? "rgba(6, 78, 59, 0.25)"
                      : selectedAttempt.result.decision === "STEP_UP_CHALLENGE" && !selectedAttempt.stepUpOverride
                      ? "rgba(120, 53, 15, 0.28)"
                      : "rgba(127, 29, 29, 0.28)",
                  border: `1px solid ${
                    selectedAttempt.result.decision === "APPROVE" || selectedAttempt.stepUpOverride === "VERIFIED"
                      ? "#10b981"
                      : selectedAttempt.result.decision === "STEP_UP_CHALLENGE" && !selectedAttempt.stepUpOverride
                      ? "#f59e0b"
                      : "#ef4444"
                  }`,
                }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5">
                    {selectedAttempt.result.decision === "APPROVE" || selectedAttempt.stepUpOverride === "VERIFIED" ? (
                      <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0 mt-0.5" />
                    ) : selectedAttempt.result.decision === "STEP_UP_CHALLENGE" && !selectedAttempt.stepUpOverride ? (
                      <AlertTriangle className="w-6 h-6 text-amber-400 shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="w-6 h-6 text-red-400 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <div className="text-sm font-bold text-white">
                        {selectedAttempt.result.decision === "APPROVE" || selectedAttempt.stepUpOverride === "VERIFIED"
                          ? "TRANSFER PASSED — Settled via NIBSS NIP"
                          : selectedAttempt.result.decision === "STEP_UP_CHALLENGE" && !selectedAttempt.stepUpOverride
                          ? "TRANSFER PAUSED — Step-Up Verification Required"
                          : "TRANSFER BLOCKED — Flagged by NBFDS Fraud Shield"}
                      </div>
                      <div className="text-[11px] text-slate-300 font-mono">
                        {selectedAttempt.id} • {formatNaira(selectedAttempt.amount)} → {selectedAttempt.recipient}
                      </div>
                    </div>
                  </div>
                  <span className="text-[11px] font-mono text-emerald-300 shrink-0">
                    {selectedAttempt.result.latency_ms} ms
                  </span>
                </div>

                <RiskScoreGauge score={selectedAttempt.result.risk_score} />

                {/* Detailed Easy-to-Understand Flag Explanation */}
                <div className="rounded-lg bg-slate-950/85 border border-slate-800 p-3 space-y-2 text-xs">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Why This Decision Was Made
                  </div>
                  <p className="text-slate-100 leading-relaxed">{selectedAttempt.result.primary_reason}</p>

                  {selectedAttempt.result.attributions.length > 0 && (
                    <div className="pt-2 border-t border-slate-800/90 space-y-1.5">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Key Contributing Factors
                      </div>
                      {selectedAttempt.result.attributions.slice(0, 3).map((attr, idx) => (
                        <div key={idx} className="text-[11px] text-slate-300 leading-snug flex items-start justify-between gap-2">
                          <span>
                            <strong className="text-white">{attr.label}:</strong> {attr.reason}
                          </span>
                          <span
                            className="font-mono font-bold shrink-0"
                            style={{ color: attr.impact >= 0 ? "#f87171" : "#34d399" }}
                          >
                            {attr.impact >= 0 ? "+" : ""}
                            {attr.impact.toFixed(2)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="pt-2 border-t border-slate-800/90 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="text-blue-300">
                      <strong>ML Engine:</strong>{" "}
                      {selectedAttempt.result.ml_breakdown.trees_evaluated > 0
                        ? `100-Tree GBDT (${(selectedAttempt.result.ml_breakdown.base_gbdt_probability * 100).toFixed(1)}%) + Online Gen #${selectedAttempt.result.ml_breakdown.model_generation} (${selectedAttempt.result.ml_breakdown.online_learning_delta >= 0 ? "+" : ""}${(selectedAttempt.result.ml_breakdown.online_learning_delta * 100).toFixed(1)}%)`
                        : `Layer 1 Policy Rule (${selectedAttempt.result.rule_triggered})`}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Button size="sm" variant="success" onClick={() => handleTeachAttempt(selectedAttempt, 0)}>
                        Teach ML: Legit
                      </Button>
                      <Button size="sm" variant="danger" onClick={() => handleTeachAttempt(selectedAttempt, 1)}>
                        Teach ML: Fraud
                      </Button>
                    </div>
                  </div>
                  {teachNotice && (
                    <div className="rounded bg-blue-950/60 border border-blue-500/40 px-2.5 py-1.5 text-[11px] text-blue-200">
                      {teachNotice}
                    </div>
                  )}
                  <div className="text-[11px] text-slate-300">
                    <strong>Next Step:</strong> {humanActionText(selectedAttempt.result.action_recommended)}
                  </div>
                </div>

                {selectedAttempt.result.decision === "STEP_UP_CHALLENGE" && !selectedAttempt.stepUpOverride && (
                  <div className="rounded-lg bg-slate-950/90 border border-amber-500/40 p-3 space-y-2">
                    <div className="text-[11px] font-semibold text-amber-300">
                      Customer Step-Up Challenge (Valid Demo OTP: 482910)
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        value={otpInput}
                        onChange={(e) => setOtpInput(e.target.value)}
                        className="w-28 rounded bg-slate-900 border border-slate-700 px-2 py-1 text-xs font-mono text-white"
                      />
                      <Button size="sm" variant="success" onClick={() => resolveStepUp(otpInput.trim() === "482910")}>
                        Verify OTP
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => resolveStepUp(true)}>
                        Biometric Match
                      </Button>
                      <Button size="sm" variant="danger" onClick={() => resolveStepUp(false)}>
                        Reject Transfer
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Live Pass/Fail Session Feed (clickable to inspect) */}
            <div className="rounded-xl bg-slate-950 border border-slate-800 p-3 space-y-2 flex-1">
              <div className="flex items-center justify-between text-xs pb-1.5 border-b border-slate-800">
                <span className="font-semibold text-slate-200">
                  Live Session Test Results ({history.length}) — click any row to inspect
                </span>
                <div className="flex items-center gap-2">
                  <StatusPill label={`${passedCount} Passed`} tone="green" />
                  <StatusPill label={`${blockedCount} Failed`} tone="red" />
                </div>
              </div>
              {history.length === 0 ? (
                <p className="text-[11px] text-slate-500 py-4 text-center">
                  No demo transfers executed in this session yet.
                </p>
              ) : (
                <div className="space-y-1.5 max-h-44 overflow-y-auto">
                  {history.map((h) => (
                    <button
                      type="button"
                      key={h.id}
                      onClick={() => setSelectedAttempt(h)}
                      className={`w-full text-left flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] transition-colors ${
                        selectedAttempt?.id === h.id
                          ? "bg-slate-800 border-blue-500/60"
                          : "bg-slate-900/90 border-slate-800 hover:bg-slate-800/70"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-white truncate">
                          {formatNaira(h.amount)} <span className="text-slate-400 font-normal">({h.channel})</span>
                        </div>
                        <div className="text-[10px] text-slate-400 truncate">{h.result.primary_reason}</div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono text-slate-400">{h.result.latency_ms}ms</span>
                        {h.stepUpOverride === "VERIFIED" ? (
                          <StatusPill label="PASSED (2FA)" tone="green" />
                        ) : h.stepUpOverride === "FAILED" ? (
                          <StatusPill label="FAILED (2FA)" tone="red" />
                        ) : (
                          <DecisionBadge decision={h.result.decision} />
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </BaseModal>
  );
};
