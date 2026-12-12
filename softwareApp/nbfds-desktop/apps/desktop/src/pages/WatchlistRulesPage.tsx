import React, { useEffect, useState } from "react";
import { Plus, ShieldBan, Sliders, ToggleLeft, ToggleRight } from "lucide-react";
import type { RuleConfigRecord, WatchlistRecord } from "@nbfds/shared";
import { Button, Card, FormField, StatusPill, inputBaseClass } from "../components/ui/Primitives";
import { AppSelect } from "../components/ui/AppSelect";
import { DataTable, ColumnDef } from "../components/ui/DataTable";
import { useModal } from "../context/ModalContext";
import type { LocalUser } from "../types/window";

export const WatchlistRulesPage: React.FC<{ user: LocalUser }> = ({ user }) => {
  const { showAlert, showConfirm, showCustom } = useModal();
  const [watchlist, setWatchlist] = useState<WatchlistRecord[]>([]);
  const [rules, setRules] = useState<RuleConfigRecord[]>([]);
  const [challengeThr, setChallengeThr] = useState(0.35);
  const [declineThr, setDeclineThr] = useState(0.7);

  const loadAll = async () => {
    const [w, r] = await Promise.all([window.nbfds.listWatchlist(), window.nbfds.listRules()]);
    setWatchlist(w);
    setRules(r);
    const triage = r.find((x) => x.rule_key === "TRIAGE_THRESHOLDS");
    if (triage) {
      setChallengeThr(Number(triage.params.challenge_threshold ?? 0.35));
      setDeclineThr(Number(triage.params.decline_threshold ?? 0.7));
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const openAddWatchlistModal = () => {
    const AddWatchlistForm: React.FC<{ close: () => void }> = ({ close }) => {
      const [bvn, setBvn] = useState("");
      const [reason, setReason] = useState("Suspected SIM-swap / mule syndicate activity");
      const [duration, setDuration] = useState("24");
      return (
        <div className="space-y-3.5">
          <FormField label="Bank Verification Number (BVN)" hint="11-digit or BVN-prefixed ID">
            <input
              className={inputBaseClass}
              placeholder="e.g. BVN55544433322"
              value={bvn}
              onChange={(e) => setBvn(e.target.value)}
            />
          </FormField>
          <FormField label="Regulatory Reason">
            <input
              className={inputBaseClass}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </FormField>
          <FormField label="Watchlist Duration (CBN March 2026 Circular)">
            <AppSelect
              options={[
                { value: "24", label: "24-Hour Temporary Fraud Watchlist (CBN Default)" },
                { value: "72", label: "72-Hour Extended Investigation Hold" },
                { value: "PERM", label: "Permanent Watchlist" },
              ]}
              value={duration}
              onChange={setDuration}
              isSearchable={false}
            />
          </FormField>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
            <Button variant="secondary" onClick={close}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={async () => {
                if (bvn.trim().length < 6) {
                  showAlert({ title: "Invalid BVN", message: "Please enter a valid BVN identifier (at least 6 characters).", severity: "warning" });
                  return;
                }
                const expiryHours = duration === "PERM" ? null : Number(duration);
                await window.nbfds.addWatchlist(
                  bvn.trim(),
                  reason.trim(),
                  "RISK_COMPLIANCE_DESK",
                  user.username,
                  user.role,
                  expiryHours
                );
                close();
                await loadAll();
                showAlert({
                  title: "BVN Watchlist Updated",
                  message: "Tokenized BVN is now enforced immediately in Layer 1 (<1 ms instant decline).",
                  severity: "success",
                });
              }}
            >
              Enforce Watchlist Entry
            </Button>
          </div>
        </div>
      );
    };

    showCustom({
      title: "Add BVN to CBN Temporary Fraud Watchlist",
      subtitle: "NDPA Sec. 39: Plaintext BVN is SHA-256 HMAC tokenized before storage",
      severity: "warning",
      maxWidth: "500px",
      content: (close) => <AddWatchlistForm close={close} />,
    });
  };

  const toggleRule = (rule: RuleConfigRecord) => {
    showConfirm({
      title: `${rule.enabled ? "Disable" : "Enable"} ${rule.rule_key}?`,
      subtitle: rule.mandate,
      message: `Changing this deterministic policy rule immediately affects live transaction authorization and records a before/after diff in the immutable audit log.`,
      severity: "warning",
      confirmLabel: rule.enabled ? "Disable Rule" : "Enable Rule",
      onConfirm: async () => {
        await window.nbfds.updateRule(rule.rule_key, { enabled: !rule.enabled }, user.username, user.role);
        await loadAll();
      },
    });
  };

  const saveThresholds = () => {
    if (challengeThr >= declineThr) {
      showAlert({
        title: "Invalid Threshold Corridor",
        message: "Challenge threshold must be strictly lower than Decline threshold.",
        severity: "warning",
      });
      return;
    }
    showConfirm({
      title: "Update Layer 3 Tri-Band Triage Thresholds?",
      message: `New corridor: APPROVE < ${challengeThr.toFixed(2)}, STEP-UP ${challengeThr.toFixed(2)}–${declineThr.toFixed(2)}, DECLINE ≥ ${declineThr.toFixed(2)}.`,
      severity: "warning",
      confirmLabel: "Save Thresholds",
      onConfirm: async () => {
        await window.nbfds.updateRule(
          "TRIAGE_THRESHOLDS",
          { params: { challenge_threshold: challengeThr, decline_threshold: declineThr } },
          user.username,
          user.role
        );
        await loadAll();
        showAlert({
          title: "Thresholds Updated",
          message: "Layer 3 tri-band triage thresholds saved and logged to the compliance audit trail.",
          severity: "success",
        });
      },
    });
  };

  const watchColumns: ColumnDef<WatchlistRecord>[] = [
    { key: "masked", header: "Masked BVN", render: (w) => <span className="font-mono font-semibold text-white">{w.bvn_masked}</span> },
    { key: "token", header: "SHA-256 Token (NDPA)", render: (w) => <span className="font-mono text-[11px] text-slate-400">{w.bvn_token}</span> },
    { key: "reason", header: "Reason", render: (w) => <span className="text-slate-300">{w.reason}</span> },
    {
      key: "expires",
      header: "Expiry",
      render: (w) => (
        <span className="text-[11px] text-slate-400">
          {w.expires_at ? new Date(w.expires_at).toLocaleString() : "Permanent"}
        </span>
      ),
    },
    {
      key: "active",
      header: "Status",
      render: (w) => <StatusPill label={w.is_active ? "ACTIVE" : "INACTIVE"} tone={w.is_active ? "red" : "slate"} />,
    },
    {
      key: "toggle",
      header: "Action",
      render: (w) => (
        <Button
          size="sm"
          variant={w.is_active ? "secondary" : "danger"}
          onClick={() =>
            showConfirm({
              title: `${w.is_active ? "Deactivate" : "Reactivate"} Watchlist Entry?`,
              message: `Toggle enforcement for ${w.bvn_masked} (${w.bvn_token}).`,
              severity: "warning",
              onConfirm: async () => {
                await window.nbfds.toggleWatchlist(w.id, !w.is_active, user.username, user.role);
                await loadAll();
              },
            })
          }
        >
          {w.is_active ? "Deactivate" : "Activate"}
        </Button>
      ),
    },
  ];

  const layer1Rules = rules.filter((r) => r.rule_key !== "TRIAGE_THRESHOLDS");

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white tracking-tight">CBN Watchlist &amp; Policy Rule Governance</h1>
          <p className="text-xs text-slate-400">
            Risk &amp; Compliance Officer workspace: manage CBN March 2026 Temporary BVN Watchlist, Layer-1 rules, and Layer-3 thresholds
          </p>
        </div>
        <Button variant="danger" icon={<Plus className="w-3.5 h-3.5" />} onClick={openAddWatchlistModal}>
          Add BVN to Watchlist
        </Button>
      </div>

      {/* Layer 1 Rules */}
      <Card
        title="Layer 1 Deterministic Compliance Rules (Table 4.2)"
        subtitle="Executed in < 2 ms prior to ML scoring; every change writes an immutable before/after audit diff"
        icon={<ShieldBan className="w-4 h-4" />}
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {layer1Rules.map((rule) => (
            <div
              key={rule.rule_key}
              className="rounded-lg bg-slate-950/70 border border-slate-800 p-3.5 flex flex-col justify-between gap-2"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-blue-300">{rule.rule_key}</span>
                    <StatusPill label={rule.action} tone={rule.action === "DECLINE" ? "red" : "amber"} />
                  </div>
                  <div className="text-xs font-semibold text-white mt-1">{rule.name}</div>
                  <p className="text-[11px] text-slate-400 mt-0.5">{rule.description}</p>
                </div>
                <button
                  type="button"
                  onClick={() => toggleRule(rule)}
                  className="shrink-0 text-slate-300 hover:text-white"
                  title="Toggle rule"
                >
                  {rule.enabled ? (
                    <ToggleRight className="w-7 h-7 text-emerald-400" />
                  ) : (
                    <ToggleLeft className="w-7 h-7 text-slate-500" />
                  )}
                </button>
              </div>
              <div className="text-[10px] text-slate-500 pt-2 border-t border-slate-800/80 flex items-center justify-between">
                <span>{rule.mandate}</span>
                <span className="font-mono text-slate-400">{JSON.stringify(rule.params)}</span>
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* Layer 3 Tri-Band Thresholds */}
      <Card
        title="Layer 3 Tri-Band Decision Thresholds (FR-05)"
        subtitle="Adjust ML risk probability boundaries for APPROVE, STEP_UP_CHALLENGE, and DECLINE"
        icon={<Sliders className="w-4 h-4" />}
        action={
          <Button variant="primary" size="sm" onClick={saveThresholds}>
            Save Thresholds
          </Button>
        }
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="text-amber-300 font-semibold">Step-Up Challenge Threshold</span>
              <span className="font-mono font-bold text-white">{challengeThr.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={0.15}
              max={0.6}
              step={0.01}
              value={challengeThr}
              onChange={(e) => setChallengeThr(Number(e.target.value))}
              className="w-full accent-amber-500"
            />
            <p className="text-[11px] text-slate-400">Default: 0.35 (transactions below this score are auto-approved).</p>
          </div>
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="text-red-300 font-semibold">Auto-Decline Threshold</span>
              <span className="font-mono font-bold text-white">{declineThr.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={0.5}
              max={0.95}
              step={0.01}
              value={declineThr}
              onChange={(e) => setDeclineThr(Number(e.target.value))}
              className="w-full accent-red-500"
            />
            <p className="text-[11px] text-slate-400">Default: 0.70 (transactions at or above this score are declined + alerted).</p>
          </div>
        </div>
      </Card>

      {/* Watchlist Table */}
      <Card title={`CBN March 2026 Temporary BVN Watchlist (${watchlist.length})`}>
        <DataTable
          rows={watchlist}
          columns={watchColumns}
          rowKey={(w) => w.id}
          searchPlaceholder="Search BVN token or reason..."
          searchPredicate={(w, q) =>
            w.bvn_token.toLowerCase().includes(q) ||
            w.bvn_masked.toLowerCase().includes(q) ||
            w.reason.toLowerCase().includes(q)
          }
        />
      </Card>
    </div>
  );
};
