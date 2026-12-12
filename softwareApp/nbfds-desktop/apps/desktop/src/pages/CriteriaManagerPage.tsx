import React, { useEffect, useState } from "react";
import { Cpu, RotateCcw, Save, ShieldCheck, SlidersHorizontal, ToggleLeft, ToggleRight } from "lucide-react";
import { FEATURE_COLUMNS, RuleConfigRecord, TOP_FEATURE_IMPORTANCE } from "@nbfds/shared";
import { Button, Card, FormField, StatusPill, inputBaseClass } from "../components/ui/Primitives";
import { AppSelect, SelectOption } from "../components/ui/AppSelect";
import { DataTable, ColumnDef } from "../components/ui/DataTable";
import { useModal } from "../context/ModalContext";
import type { LocalUser } from "../types/window";

const PARAM_LABELS: Record<string, { label: string; unit?: string; step?: string }> = {
  expiry_hours: { label: "Temporary Watchlist Expiry", unit: "hours", step: "1" },
  max_amount_ngn: { label: "KYC Tier-1 Max Single Transfer", unit: "₦ NGN", step: "1000" },
  min_failed_pins: { label: "Min Failed PINs (with SIM Swap + USSD)", unit: "attempts", step: "1" },
  min_depletion: { label: "Min Balance Depletion Ratio", unit: "0.0–1.0", step: "0.01" },
  min_amount_ngn: { label: "Min Nocturnal Foreign Amount", unit: "₦ NGN", step: "10000" },
  max_failed_pins_1h: { label: "Brute-Force PIN Lockout Cap (1h)", unit: "attempts", step: "1" },
  challenge_threshold: { label: "Step-Up Challenge Threshold", unit: "0.0–1.0", step: "0.01" },
  decline_threshold: { label: "Auto-Decline Threshold", unit: "0.0–1.0", step: "0.01" },
  depletion_alert_ratio: { label: "Balance Depletion Alert Floor", unit: "0.0–1.0", step: "0.01" },
  velocity_1h_spike: { label: "1-Hour Velocity Spike Threshold", unit: "txns/hr", step: "1" },
  nocturnal_start_hour: { label: "Nocturnal Window Start Hour", unit: "24h clock", step: "1" },
  nocturnal_end_hour: { label: "Nocturnal Window End Hour", unit: "24h clock", step: "1" },
  branch_override_floor_ngn: { label: "Branch Insider Override Floor", unit: "₦ NGN", step: "100000" },
};

const FEATURE_META: Record<string, { category: string; rationale: string }> = {
  amount_log: { category: "Monetary", rationale: "Log1p(amount_ngn) compresses heavy-tailed Naira transfer values." },
  balance_depletion_ratio: { category: "Monetary", rationale: "Amount / balance_before — catches catastrophic account draining." },
  velocity_1h: { category: "Velocity", rationale: "1-hour transaction burst count identifying automated mule syndicates." },
  velocity_24h: { category: "Velocity", rationale: "Rolling 24-hour transaction count against customer baseline." },
  amount_to_avg_ratio: { category: "Monetary", rationale: "Ratio of current transfer to 24-hour average spend (clipped 0–50)." },
  failed_pin_attempts_1h: { category: "Identity", rationale: "Consecutive failed PIN/OTP tries prior to authorization." },
  sim_swap_within_48h: { category: "Telecom", rationale: "Telco SIM replacement flag within 48h vulnerability window." },
  is_night_time: { category: "Temporal", rationale: "Flags nocturnal transfers (23:00–04:59) linked to USSD drains." },
  is_weekend: { category: "Temporal", rationale: "Weekend off-branch operating window indicator." },
  device_anomaly: { category: "Device & Geo", rationale: "Unfamiliar hardware fingerprint or spoofed browser agent." },
  location_anomaly: { category: "Device & Geo", rationale: "Origin state deviates from registered Nigerian home state." },
  is_foreign_ip: { category: "Device & Geo", rationale: "Foreign geographic IP / VPN tunnel detection." },
  is_fintech_destination: { category: "Identity", rationale: "Transfer pushed to digital wallet (OPay, PalmPay, Moniepoint, Kuda)." },
  is_new_beneficiary: { category: "Identity", rationale: "First-time recipient account with zero prior transfer history." },
  kyc_tier: { category: "Identity", rationale: "CBN KYC Tier (1, 2, or 3) governing statutory ceilings." },
  customer_age: { category: "Identity", rationale: "Account holder age (CBN 18+ BVN eligibility baseline)." },
  sim_swap_ussd_risk: { category: "Telecom", rationale: "Interaction term: SIM Swap == 1 AND Channel == USSD." },
  nocturnal_drain_risk: { category: "Monetary", rationale: "Interaction term: Night == 1 AND Balance Depletion > 70%." },
  channel_NIP_MOBILE: { category: "Channel", rationale: "One-hot flag for NIBSS Instant Payment Mobile App." },
  channel_NIP_WEB: { category: "Channel", rationale: "One-hot flag for Internet / Web Banking transfers." },
  channel_USSD: { category: "Channel", rationale: "One-hot flag for USSD (*xxx#) quick banking." },
  channel_POS: { category: "Channel", rationale: "One-hot flag for POS agency/merchant terminals." },
  channel_ATM: { category: "Channel", rationale: "One-hot flag for ATM cash withdrawals." },
  channel_BRANCH: { category: "Channel", rationale: "One-hot flag for Over-the-Counter / Core Banking debits." },
};

const CATEGORY_OPTIONS: SelectOption<string>[] = [
  { value: "ALL", label: "All 24 Predictors" },
  { value: "Monetary", label: "Monetary & Depletion" },
  { value: "Telecom", label: "Telecom & SIM-Swap" },
  { value: "Velocity", label: "Velocity & Bursts" },
  { value: "Device & Geo", label: "Device & Geolocation" },
  { value: "Identity", label: "Identity & KYC" },
  { value: "Temporal", label: "Temporal / Nocturnal" },
  { value: "Channel", label: "Payment Channels" },
];

export const CriteriaManagerPage: React.FC<{ user: LocalUser }> = ({ user }) => {
  const { showAlert, showConfirm } = useModal();
  const [rules, setRules] = useState<RuleConfigRecord[]>([]);
  const [drafts, setDrafts] = useState<Record<string, Record<string, number | string | boolean>>>({});
  const [categoryFilter, setCategoryFilter] = useState("ALL");

  const loadRules = async () => {
    const list = await window.nbfds.listRules();
    setRules(list);
    const nextDrafts: Record<string, Record<string, number | string | boolean>> = {};
    for (const r of list) {
      nextDrafts[r.rule_key] = { ...r.params };
    }
    setDrafts(nextDrafts);
  };

  useEffect(() => {
    loadRules();
  }, []);

  const updateDraftParam = (ruleKey: string, paramKey: string, val: number) => {
    setDrafts((prev) => ({
      ...prev,
      [ruleKey]: { ...(prev[ruleKey] ?? {}), [paramKey]: val },
    }));
  };

  const saveRuleParams = (rule: RuleConfigRecord) => {
    const params = drafts[rule.rule_key] ?? rule.params;
    showConfirm({
      title: `Save Fraud Criteria for ${rule.rule_key}?`,
      subtitle: rule.name,
      message: `These parameter values take effect immediately on every live and simulated transaction, and a before/after diff will be written to the compliance audit log.`,
      severity: "warning",
      confirmLabel: "Apply Criteria Now",
      onConfirm: async () => {
        await window.nbfds.updateRule(rule.rule_key, { params }, user.username, user.role);
        await loadRules();
        showAlert({
          title: "Fraud Criteria Updated",
          message: `Updated ${rule.name} parameters in SQLite. Test a transfer in the Live Transfer Demo to see the new criteria in action.`,
          severity: "success",
        });
      },
    });
  };

  const toggleRule = (rule: RuleConfigRecord) => {
    showConfirm({
      title: `${rule.enabled ? "Disable" : "Enable"} Criterion ${rule.rule_key}?`,
      message: `Toggling ${rule.name} immediately changes whether transactions are flagged or passed by this criterion.`,
      severity: "warning",
      confirmLabel: rule.enabled ? "Disable" : "Enable",
      onConfirm: async () => {
        await window.nbfds.updateRule(rule.rule_key, { enabled: !rule.enabled }, user.username, user.role);
        await loadRules();
      },
    });
  };

  const weightMap = new Map(TOP_FEATURE_IMPORTANCE.map((f) => [f.feature, f.weight]));
  const visibleFeatures = FEATURE_COLUMNS.filter((col) => {
    if (categoryFilter === "ALL") return true;
    return FEATURE_META[col]?.category === categoryFilter;
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white tracking-tight">Fraud Criteria &amp; Decision Parameters</h1>
          <p className="text-xs text-slate-400">
            Central control panel for every parameter that determines whether a Nigerian banking transaction passes, challenges, or fails
          </p>
        </div>
        <Button variant="secondary" icon={<RotateCcw className="w-3.5 h-3.5" />} onClick={loadRules}>
          Reload Active Criteria
        </Button>
      </div>

      {/* Editable Policy, Behavioral & Triage Criteria */}
      <Card
        title="Active Pass / Flag Criteria Parameters (Live SQLite Configuration)"
        subtitle="Edit any numeric threshold or toggle any criterion on/off — changes apply immediately to the scoring engine"
        icon={<SlidersHorizontal className="w-4 h-4" />}
      >
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {rules.map((rule) => {
            const paramEntries = Object.entries(drafts[rule.rule_key] ?? rule.params);
            return (
              <div
                key={rule.rule_key}
                className="rounded-xl bg-slate-950/80 border border-slate-800 p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-blue-300">{rule.rule_key}</span>
                        <StatusPill
                          label={rule.action}
                          tone={rule.action === "DECLINE" ? "red" : rule.action === "STEP_UP_CHALLENGE" ? "amber" : "purple"}
                        />
                      </div>
                      <h4 className="text-xs font-semibold text-white mt-1">{rule.name}</h4>
                      <p className="text-[11px] text-slate-400 mt-0.5">{rule.description}</p>
                    </div>
                    {rule.action !== "CONFIG" && (
                      <button
                        type="button"
                        onClick={() => toggleRule(rule)}
                        className="shrink-0"
                        title={rule.enabled ? "Disable criterion" : "Enable criterion"}
                      >
                        {rule.enabled ? (
                          <ToggleRight className="w-7 h-7 text-emerald-400" />
                        ) : (
                          <ToggleLeft className="w-7 h-7 text-slate-500" />
                        )}
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-slate-800/80">
                    {paramEntries.map(([k, v]) => {
                      const meta = PARAM_LABELS[k] ?? { label: k, step: "1" };
                      return (
                        <FormField key={k} label={meta.label} hint={meta.unit}>
                          <input
                            type="number"
                            step={meta.step ?? "1"}
                            value={Number(v)}
                            onChange={(e) => updateDraftParam(rule.rule_key, k, Number(e.target.value))}
                            className={inputBaseClass}
                          />
                        </FormField>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
                  <span className="text-[10px] text-slate-500 truncate">{rule.mandate}</span>
                  <Button size="sm" variant="primary" icon={<Save className="w-3 h-3" />} onClick={() => saveRuleParams(rule)}>
                    Save
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Complete 24 Engineered Predictors Catalog */}
      <Card
        title={`ML Model 24 Predictive Criteria Catalog (${visibleFeatures.length})`}
        subtitle="Features evaluated by the 100-tree HistGradientBoostingClassifier for every transaction"
        icon={<Cpu className="w-4 h-4" />}
        action={
          <div className="w-52">
            <AppSelect
              options={CATEGORY_OPTIONS}
              value={categoryFilter}
              onChange={setCategoryFilter}
              isSearchable={false}
            />
          </div>
        }
      >
        <DataTable
          rows={visibleFeatures.map((col, idx) => ({
            idx: idx + 1,
            feature: col,
            category: FEATURE_META[col]?.category ?? "Feature",
            rationale: FEATURE_META[col]?.rationale ?? "Engineered predictor.",
            weight: weightMap.get(col) ?? null,
          }))}
          columns={
            [
              { key: "idx", header: "#", render: (r) => <span className="font-mono text-slate-500">{r.idx}</span> },
              { key: "feature", header: "Feature Predictor", render: (r) => <span className="font-mono font-semibold text-blue-300">{r.feature}</span> },
              { key: "category", header: "Category", render: (r) => <StatusPill label={r.category} tone="slate" /> },
              {
                key: "weight",
                header: "ML Importance",
                render: (r) =>
                  r.weight !== null ? (
                    <span className="font-mono text-emerald-400 font-semibold">{(r.weight * 100).toFixed(1)}%</span>
                  ) : (
                    <span className="text-slate-500">Contextual</span>
                  ),
              },
              { key: "rationale", header: "Role in Flagging / Passing Transactions", render: (r) => <span className="text-slate-300">{r.rationale}</span> },
            ] as ColumnDef<{ idx: number; feature: string; category: string; rationale: string; weight: number | null }>[]
          }
          rowKey={(r) => r.feature}
          searchPlaceholder="Search 24 ML features or rationale..."
          searchPredicate={(r, q) =>
            r.feature.toLowerCase().includes(q) ||
            r.category.toLowerCase().includes(q) ||
            r.rationale.toLowerCase().includes(q)
          }
        />
      </Card>
    </div>
  );
};
