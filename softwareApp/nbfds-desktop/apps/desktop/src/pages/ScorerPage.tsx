import React, { useState } from "react";
import {
  Cpu,
  Play,
  Radio,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Smartphone,
  Zap,
} from "lucide-react";
import {
  CHANNELS,
  FraudScoringResult,
  NIGERIAN_BANKS,
  NIGERIAN_STATES,
  SCENARIO_PRESETS,
  TransactionInput,
} from "@nbfds/shared";
import { Button, Card, FormField, StatusPill, inputBaseClass } from "../components/ui/Primitives";
import { AppSelect } from "../components/ui/AppSelect";
import {
  DecisionBadge,
  PipelineTraceStepper,
  RiskScoreGauge,
  ShapAttributionChart,
  StepUpAuthModalContent,
  formatNaira,
} from "../components/domain/NbfdsWidgets";
import { useModal } from "../context/ModalContext";
import type { LocalUser } from "../types/window";

const INITIAL_TXN: TransactionInput = {
  ...SCENARIO_PRESETS[0].payload,
  transaction_id: `TXN_${Date.now().toString(36).toUpperCase()}`,
};

export const ScorerPage: React.FC<{ user: LocalUser }> = ({ user }) => {
  const { showAlert, showCustom } = useModal();
  const [form, setForm] = useState<TransactionInput>(INITIAL_TXN);
  const [result, setResult] = useState<FraudScoringResult | null>(null);
  const [simulateMlFailure, setSimulateMlFailure] = useState(false);
  const [scoring, setScoring] = useState(false);

  const updateField = <K extends keyof TransactionInput>(key: K, value: TransactionInput[K]) => {
    setForm((prev) => {
      const next = { ...prev, [key]: value };
      if (key === "amount_ngn" || key === "account_balance_before") {
        const amt = Number(next.amount_ngn || 0);
        const bal = Math.max(Number(next.account_balance_before || 0), 0);
        next.balance_depletion_ratio = Number((amt / (bal + 1e-5)).toFixed(4));
        next.account_balance_after = Number(Math.max(bal - amt, 0).toFixed(2));
      }
      if (key === "hour_of_day") {
        const hr = Number(value);
        next.is_night_time = hr >= 23 || hr <= 4 ? 1 : 0;
      }
      return next;
    });
  };

  const applyPreset = (presetId: string) => {
    const preset = SCENARIO_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setForm({
      ...preset.payload,
      transaction_id: `TXN_${preset.id.toUpperCase().replace(/-/g, "_")}_${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
    });
    setResult(null);
  };

  const handleTelcoSimSwapWebhook = async () => {
    const res = await window.nbfds.triggerTelcoSimSwap(form.account_number, "MTN/Airtel Nigeria Webhook", user.username);
    updateField("sim_swap_within_48h", 1);
    showAlert({
      title: "Telco SIM-Swap Webhook Received",
      subtitle: `Tokenized Account: ${res.token}`,
      message:
        "A real-time telecommunications SIM replacement signal has been ingested into the NBFDS Contextual Feature Store. The 48-hour USSD vulnerability window is now active for this account.",
      severity: "warning",
      details: [`Window expires: ${new Date(res.expiresAt).toLocaleString()}`, "Channel USSD transfers will now trigger elevated risk / Rule 03 lock."],
    });
  };

  const handleScore = async () => {
    setScoring(true);
    try {
      const txnToScore: TransactionInput = {
        ...form,
        transaction_id: `TXN_${Date.now().toString(36).toUpperCase()}`,
      };
      const scored = await window.nbfds.scoreTransaction(txnToScore, user.username, user.role, simulateMlFailure);
      setResult(scored);

      if (scored.decision === "DECLINE") {
        showAlert({
          title: "FRAUD FLAG — Transaction Declined",
          subtitle: `${scored.transaction_id} • ${formatNaira(txnToScore.amount_ngn)} • ${scored.latency_ms} ms`,
          message: scored.primary_reason,
          severity: "danger",
          details: scored.explanations.slice(0, 4),
          buttonLabel: "Inspect Full SHAP Breakdown",
        });
      } else if (scored.decision === "STEP_UP_CHALLENGE") {
        showCustom({
          title: "Step-Up Authentication Required (0.35–0.70 Corridor)",
          subtitle: `${scored.transaction_id} • Risk Score ${(scored.risk_score * 100).toFixed(1)}%`,
          severity: "warning",
          maxWidth: "520px",
          content: (close) => (
            <StepUpAuthModalContent
              transactionId={scored.transaction_id}
              amountNgn={txnToScore.amount_ngn}
              channel={txnToScore.channel}
              onOutcome={(verified) => {
                close();
                showAlert({
                  title: verified ? "Step-Up Authentication Verified" : "Step-Up Challenge Failed — Account Blocked",
                  message: verified
                    ? "Customer identity verified via 2FA/Biometric. Transaction cleared for NIBSS NIP settlement."
                    : "Customer failed secondary authentication. Transaction permanently declined and logged for CBN audit.",
                  severity: verified ? "success" : "danger",
                });
              }}
            />
          ),
        });
      }
    } finally {
      setScoring(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white tracking-tight">Real-Time Transaction Scorer &amp; Typology Simulator</h1>
          <p className="text-xs text-slate-400">
            Test all 5 Nigerian fraud typologies, CBN Layer-1 rules, Telco SIM-Swap webhooks, and live SHAP explanations offline
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="warning" icon={<Radio className="w-3.5 h-3.5" />} onClick={handleTelcoSimSwapWebhook}>
            Simulate Telco SIM-Swap Webhook
          </Button>
        </div>
      </div>

      {/* Scenario Presets */}
      <Card title="One-Click Nigerian Banking Scenario Presets" subtitle="Aligned with Table 2.1, Table 4.2 & Defense Slides" icon={<Sparkles className="w-4 h-4" />}>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {SCENARIO_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => applyPreset(p.id)}
              className="text-left rounded-lg bg-slate-950/70 hover:bg-slate-800/80 border border-slate-800 hover:border-blue-500/50 p-3 transition-all"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-white">{p.name}</span>
                <StatusPill
                  label={p.badge}
                  tone={p.expectedDecision === "APPROVE" ? "green" : p.expectedDecision === "STEP_UP_CHALLENGE" ? "amber" : "red"}
                />
              </div>
              <p className="text-[11px] text-slate-400 mt-1 line-clamp-2">{p.description}</p>
            </button>
          ))}
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Input Form */}
        <Card
          title="Transaction Payload (FR-01 Schema)"
          subtitle="PII (BVN & NUBAN) is automatically SHA-256 HMAC tokenized per NDPA Sec. 39"
          icon={<Smartphone className="w-4 h-4" />}
          className="lg:col-span-7"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            <FormField label="Account Number (NUBAN)">
              <input
                className={inputBaseClass}
                value={form.account_number}
                onChange={(e) => updateField("account_number", e.target.value)}
              />
            </FormField>
            <FormField label="BVN Identifier" hint="Hashed on submit">
              <input
                className={inputBaseClass}
                value={form.bvn_hash}
                onChange={(e) => updateField("bvn_hash", e.target.value)}
              />
            </FormField>
            <FormField label="Payment Channel">
              <AppSelect
                options={CHANNELS.map((c) => ({ value: c, label: c }))}
                value={form.channel}
                onChange={(val) => updateField("channel", val as TransactionInput["channel"])}
                isSearchable={false}
              />
            </FormField>

            <FormField label="Amount (₦ NGN)">
              <input
                type="number"
                className={inputBaseClass}
                value={form.amount_ngn}
                onChange={(e) => updateField("amount_ngn", Number(e.target.value))}
              />
            </FormField>
            <FormField label="Balance Before (₦)">
              <input
                type="number"
                className={inputBaseClass}
                value={form.account_balance_before}
                onChange={(e) => updateField("account_balance_before", Number(e.target.value))}
              />
            </FormField>
            <FormField label="Depletion Ratio" hint="Auto-calculated">
              <input
                type="number"
                step="0.01"
                className={inputBaseClass}
                value={form.balance_depletion_ratio ?? 0}
                onChange={(e) => updateField("balance_depletion_ratio", Number(e.target.value))}
              />
            </FormField>

            <FormField label="KYC Tier">
              <AppSelect
                options={[
                  { value: 1, label: "Tier 1 (₦50k cap)" },
                  { value: 2, label: "Tier 2 (₦200k cap)" },
                  { value: 3, label: "Tier 3 (₦5M cap)" },
                ]}
                value={form.kyc_tier}
                onChange={(val) => updateField("kyc_tier", val)}
                isSearchable={false}
              />
            </FormField>
            <FormField label="Destination Bank">
              <AppSelect
                options={NIGERIAN_BANKS.map((b) => ({
                  value: b.code,
                  label: `${b.name}${b.isFintech ? " (Fintech)" : ""}`,
                }))}
                value={form.destination_bank_code}
                onChange={(code) => {
                  const bank = NIGERIAN_BANKS.find((b) => b.code === code);
                  if (bank) {
                    setForm((prev) => ({
                      ...prev,
                      destination_bank_code: bank.code,
                      destination_bank_name: bank.name,
                      is_fintech_destination: bank.isFintech ? 1 : 0,
                    }));
                  }
                }}
              />
            </FormField>
            <FormField label="Origin State">
              <AppSelect
                options={NIGERIAN_STATES.map((s) => ({ value: s, label: s }))}
                value={form.location_state}
                onChange={(val) => updateField("location_state", val)}
              />
            </FormField>

            <FormField label="Hour of Day (0–23)">
              <input
                type="number"
                min={0}
                max={23}
                className={inputBaseClass}
                value={form.hour_of_day}
                onChange={(e) => updateField("hour_of_day", Number(e.target.value))}
              />
            </FormField>
            <FormField label="Failed PINs (1h)">
              <input
                type="number"
                min={0}
                className={inputBaseClass}
                value={form.failed_pin_attempts_1h}
                onChange={(e) => updateField("failed_pin_attempts_1h", Number(e.target.value))}
              />
            </FormField>
            <FormField label="Velocity (1h / 24h)">
              <div className="flex gap-1.5">
                <input
                  type="number"
                  min={0}
                  className={inputBaseClass}
                  value={form.velocity_1h}
                  onChange={(e) => updateField("velocity_1h", Number(e.target.value))}
                />
                <input
                  type="number"
                  min={0}
                  className={inputBaseClass}
                  value={form.velocity_24h}
                  onChange={(e) => updateField("velocity_24h", Number(e.target.value))}
                />
              </div>
            </FormField>
          </div>

          {/* Behavioral Flags */}
          <div className="mt-4 pt-3 border-t border-slate-800 grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
            {[
              { key: "sim_swap_within_48h" as const, label: "SIM Swap (< 48h)" },
              { key: "is_foreign_ip" as const, label: "Foreign / VPN IP" },
              { key: "is_new_beneficiary" as const, label: "New Beneficiary" },
              { key: "is_night_time" as const, label: "Nocturnal Window" },
              { key: "device_matches_profile" as const, label: "Device Matches Profile" },
              { key: "state_matches_profile" as const, label: "State Matches Profile" },
            ].map((flag) => (
              <label
                key={flag.key}
                className="flex items-center gap-2 rounded-lg bg-slate-950/70 border border-slate-800 px-2.5 py-2 cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={Number(form[flag.key]) === 1}
                  onChange={(e) => updateField(flag.key, e.target.checked ? 1 : 0)}
                />
                <span className="text-slate-200">{flag.label}</span>
              </label>
            ))}
          </div>

          <div className="mt-4 pt-3 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-slate-400 cursor-pointer">
              <input
                type="checkbox"
                checked={simulateMlFailure}
                onChange={(e) => setSimulateMlFailure(e.target.checked)}
              />
              <span>Test Graceful Fallback (Simulate ML Failure → Layer 1 Safety Rules)</span>
            </label>
            <Button
              variant="primary"
              icon={<Play className="w-3.5 h-3.5" />}
              disabled={scoring}
              onClick={handleScore}
            >
              {scoring ? "Scoring..." : "Score Transaction Now"}
            </Button>
          </div>
        </Card>

        {/* Live Scoring Result & SHAP Panel */}
        <Card
          title="Live Decision & Explainability (XAI)"
          subtitle="NDPA 2023 Sec. 37 auditable rationale"
          icon={<Cpu className="w-4 h-4" />}
          className="lg:col-span-5"
        >
          {!result ? (
            <div className="py-16 text-center space-y-2 text-slate-500">
              <Zap className="w-8 h-8 mx-auto text-slate-600" />
              <p className="text-xs">Select a preset or edit fields, then click <strong>Score Transaction Now</strong>.</p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-950 border border-slate-800 p-3">
                <div>
                  <div className="text-[11px] text-slate-400 font-mono">{result.transaction_id}</div>
                  <div className="mt-1 flex items-center gap-2">
                    <DecisionBadge decision={result.decision} />
                    <StatusPill label={result.triggered_by} tone="purple" />
                  </div>
                </div>
                {result.decision === "APPROVE" ? (
                  <ShieldCheck className="w-8 h-8 text-emerald-400" />
                ) : (
                  <ShieldAlert className="w-8 h-8 text-red-400" />
                )}
              </div>

              <RiskScoreGauge score={result.risk_score} />

              <PipelineTraceStepper trace={result.pipeline_trace} totalLatencyMs={result.latency_ms} />

              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-300">Local SHAP / Feature Attribution Reasons</div>
                <ShapAttributionChart attributions={result.attributions} />
              </div>

              <div className="rounded-lg bg-slate-950/70 border border-slate-800 p-2.5 text-[11px] text-slate-400 font-mono space-y-1">
                <div>BVN Token (NDPA Sec. 39): {result.bvn_token}</div>
                <div>Account Token: {result.account_token}</div>
                <div>Recommended Action: {result.action_recommended}</div>
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
};
