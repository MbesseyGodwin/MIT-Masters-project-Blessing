import React, { useState } from "react";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  CreditCard,
  Fingerprint,
  Globe,
  Hash,
  Landmark,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Timer,
} from "lucide-react";
import type {
  AttributionFactor,
  FraudDecision,
  PaymentChannel,
  PipelineStepTrace,
} from "@nbfds/shared";
import { CHANNEL_LABELS } from "@nbfds/shared";
import { Button, StatusPill } from "../ui/Primitives";

export function formatNaira(amount: number): string {
  return `₦${Number(amount || 0).toLocaleString("en-NG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export const DecisionBadge: React.FC<{ decision: FraudDecision }> = ({ decision }) => {
  if (decision === "APPROVE") return <StatusPill label="APPROVE" tone="green" />;
  if (decision === "STEP_UP_CHALLENGE") return <StatusPill label="STEP-UP CHALLENGE" tone="amber" />;
  return <StatusPill label="DECLINE" tone="red" />;
};

export const ChannelBadge: React.FC<{ channel: PaymentChannel }> = ({ channel }) => (
  <span className="inline-flex items-center text-xs font-medium text-slate-200">
    {CHANNEL_LABELS[channel] ?? channel}
  </span>
);

export const RiskScoreGauge: React.FC<{
  score: number;
  challengeThreshold?: number;
  declineThreshold?: number;
}> = ({ score, challengeThreshold = 0.35, declineThreshold = 0.7 }) => {
  const pct = Math.min(Math.max(score * 100, 0), 100);
  const color = score >= declineThreshold ? "#ef4444" : score >= challengeThreshold ? "#f59e0b" : "#10b981";

  return (
    <div className="space-y-2">
      <div className="flex items-end justify-between">
        <span className="text-xs font-medium text-slate-400">Calibrated Fraud Probability</span>
        <span className="text-xl font-bold tabular-nums" style={{ color }}>
          {(score * 100).toFixed(2)}%
        </span>
      </div>
      <div className="relative h-3 w-full rounded-full bg-slate-800 overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-300"
          style={{
            width: `${pct}%`,
            background: `linear-gradient(90deg, #10b981 0%, #f59e0b 50%, #ef4444 100%)`,
          }}
        />
        <div
          className="absolute top-0 bottom-0 w-0.5 bg-amber-300"
          style={{ left: `${challengeThreshold * 100}%` }}
          title={`Challenge threshold (${challengeThreshold})`}
        />
        <div
          className="absolute top-0 bottom-0 w-0.5 bg-red-300"
          style={{ left: `${declineThreshold * 100}%` }}
          title={`Decline threshold (${declineThreshold})`}
        />
      </div>
      <div className="flex justify-between text-[10px] text-slate-400">
        <span>APPROVE (&lt;{challengeThreshold})</span>
        <span>CHALLENGE ({challengeThreshold}–{declineThreshold})</span>
        <span>DECLINE (≥{declineThreshold})</span>
      </div>
    </div>
  );
};

export const ShapAttributionChart: React.FC<{ attributions: AttributionFactor[] }> = ({ attributions }) => {
  const maxAbs = Math.max(...attributions.map((a) => Math.abs(a.impact)), 0.4);
  return (
    <div className="space-y-2.5">
      {attributions.map((a, idx) => {
        const positive = a.impact >= 0;
        const barPct = Math.min((Math.abs(a.impact) / maxAbs) * 100, 100);
        return (
          <div key={`${a.feature}-${idx}`} className="rounded-lg bg-slate-950/70 border border-slate-800/80 p-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-200">{a.label}</span>
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-400">{a.valueDisplay}</span>
                <span
                  className="font-mono font-bold text-[11px]"
                  style={{ color: positive ? "#f87171" : "#34d399" }}
                >
                  {positive ? "+" : ""}
                  {a.impact.toFixed(2)}
                </span>
              </div>
            </div>
            <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full"
                style={{
                  width: `${barPct}%`,
                  backgroundColor: positive ? "#ef4444" : "#10b981",
                }}
              />
            </div>
            <p className="mt-1 text-[11px] text-slate-400">{a.reason}</p>
          </div>
        );
      })}
    </div>
  );
};

export const PipelineTraceStepper: React.FC<{ trace: PipelineStepTrace[]; totalLatencyMs: number }> = ({
  trace,
  totalLatencyMs,
}) => (
  <div className="space-y-2">
    <div className="flex items-center justify-between text-xs pb-1 border-b border-slate-800">
      <span className="font-semibold text-slate-300">Multi-Tier Execution Trace</span>
      <span className="inline-flex items-center gap-1 text-emerald-400 font-mono font-semibold">
        <Timer className="w-3.5 h-3.5" />
        {totalLatencyMs.toFixed(2)} ms / 100 ms CBN SLA
      </span>
    </div>
    {trace.map((step, i) => {
      const statusTone =
        step.status === "TRIGGERED"
          ? "red"
          : step.status === "FALLBACK"
          ? "amber"
          : step.status === "SKIPPED"
          ? "slate"
          : "green";
      return (
        <div
          key={i}
          className="flex items-start justify-between gap-3 rounded-lg bg-slate-950/60 border border-slate-800/80 px-3 py-2"
        >
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-200">{step.layer}</span>
              <StatusPill label={step.status} tone={statusTone} />
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">{step.summary}</p>
          </div>
          <span className="text-[11px] font-mono text-slate-400 shrink-0">{step.latency_ms} ms</span>
        </div>
      );
    })}
  </div>
);

export const AuditDiffViewer: React.FC<{ beforeJson: string | null; afterJson: string | null }> = ({
  beforeJson,
  afterJson,
}) => (
  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
    <div className="rounded-lg bg-slate-950 border border-red-900/40 p-3">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-red-400 mb-1.5">Before State</div>
      <pre className="text-[11px] font-mono text-slate-300 whitespace-pre-wrap break-all">
        {beforeJson ? JSON.stringify(JSON.parse(beforeJson), null, 2) : "— (New Record)"}
      </pre>
    </div>
    <div className="rounded-lg bg-slate-950 border border-emerald-900/40 p-3">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400 mb-1.5">After State</div>
      <pre className="text-[11px] font-mono text-slate-300 whitespace-pre-wrap break-all">
        {afterJson ? JSON.stringify(JSON.parse(afterJson), null, 2) : "—"}
      </pre>
    </div>
  </div>
);

export const StepUpAuthModalContent: React.FC<{
  transactionId: string;
  amountNgn: number;
  channel: string;
  onOutcome: (verified: boolean) => void;
}> = ({ transactionId, amountNgn, channel, onOutcome }) => {
  const [otp, setOtp] = useState("482910");
  return (
    <div className="space-y-4">
      <div className="rounded-lg bg-amber-950/30 border border-amber-500/30 p-3 flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
        <div className="text-xs text-amber-200 leading-relaxed">
          <strong>Bank Customer Step-Up Challenge (UML &laquo;extend&raquo;):</strong> Transaction{" "}
          <span className="font-mono">{transactionId}</span> ({channel}, {formatNaira(amountNgn)}) scored in the{" "}
          <strong>0.35–0.70</strong> risk corridor. Confirm customer identity via hardware OTP or biometric verification.
        </div>
      </div>

      <div className="space-y-2">
        <label className="text-xs font-medium text-slate-300">Simulated 6-Digit Hardware Token / SMS OTP</label>
        <input
          type="text"
          value={otp}
          onChange={(e) => setOtp(e.target.value)}
          className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm font-mono tracking-widest text-white"
        />
        <p className="text-[11px] text-slate-400">
          Demo valid OTP: <code className="text-emerald-400">482910</code> (or click Biometric Match).
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-800">
        <Button variant="danger" icon={<ShieldAlert className="w-3.5 h-3.5" />} onClick={() => onOutcome(false)}>
          Fail Challenge &amp; Block
        </Button>
        <Button variant="secondary" icon={<Fingerprint className="w-3.5 h-3.5" />} onClick={() => onOutcome(true)}>
          Biometric Face Match
        </Button>
        <Button
          variant="success"
          icon={<ShieldCheck className="w-3.5 h-3.5" />}
          onClick={() => onOutcome(otp.trim() === "482910")}
        >
          Verify OTP
        </Button>
      </div>
    </div>
  );
};

export const CheckBadgeIcon = CheckCircle2;
