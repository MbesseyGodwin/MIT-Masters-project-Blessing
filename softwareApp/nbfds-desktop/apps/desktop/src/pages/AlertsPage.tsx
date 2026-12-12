import React, { useEffect, useState } from "react";
import { CheckCircle2, Eye, Flag, RefreshCw, ShieldAlert, ShieldCheck, UserCheck } from "lucide-react";
import type { AlertRecord, AlertStatus } from "@nbfds/shared";
import { Button, Card, StatusPill } from "../components/ui/Primitives";
import { DataTable, ColumnDef } from "../components/ui/DataTable";
import {
  ChannelBadge,
  DecisionBadge,
  RiskScoreGauge,
  ShapAttributionChart,
  StepUpAuthModalContent,
  formatNaira,
} from "../components/domain/NbfdsWidgets";
import { useModal } from "../context/ModalContext";
import type { LocalUser } from "../types/window";

const STATUS_TABS: Array<{ key: string; label: string }> = [
  { key: "ALL", label: "All Alerts" },
  { key: "OPEN", label: "Open Queue" },
  { key: "CONFIRMED_FRAUD", label: "Confirmed Fraud" },
  { key: "FALSE_POSITIVE", label: "False Positives" },
  { key: "STEP_UP_VERIFIED", label: "Step-Up Verified" },
];

export const AlertsPage: React.FC<{ user: LocalUser }> = ({ user }) => {
  const { showAlert, showConfirm, showCustom } = useModal();
  const [alerts, setAlerts] = useState<AlertRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState("ALL");

  const loadAlerts = async (filter = statusFilter) => {
    const data = await window.nbfds.listAlerts(filter);
    setAlerts(data);
  };

  useEffect(() => {
    loadAlerts(statusFilter);
  }, [statusFilter]);

  const handleResolve = (
    alert: AlertRecord,
    nextStatus: AlertStatus,
    notes: string,
    addBvnToWatchlist = false
  ) => {
    showConfirm({
      title: addBvnToWatchlist
        ? "Confirm Fraud & Escalate BVN to CBN 24-Hr Watchlist?"
        : `Update Alert Status to ${nextStatus}?`,
      subtitle: `${alert.transaction_id} • ${formatNaira(alert.amount_ngn)}`,
      message: addBvnToWatchlist
        ? `This will mark ${alert.transaction_id} as CONFIRMED_FRAUD and immediately add tokenized BVN (${alert.bvn_token}) to the active CBN March 2026 24-hour Temporary Fraud Watchlist.`
        : `This disposition will be permanently recorded in the NDPA/CBN audit trail under ${user.full_name}.`,
      severity: nextStatus === "CONFIRMED_FRAUD" ? "danger" : "success",
      confirmLabel: addBvnToWatchlist ? "Confirm & Watchlist BVN" : "Confirm Disposition",
      onConfirm: async () => {
        await window.nbfds.resolveAlert(
          alert.id,
          nextStatus,
          notes,
          user.username,
          user.role,
          addBvnToWatchlist
        );
        await loadAlerts(statusFilter);
        showAlert({
          title: "Alert Disposition Saved",
          message: `Alert #${alert.id} updated to ${nextStatus}${addBvnToWatchlist ? " and BVN added to 24-hour CBN Watchlist." : "."}`,
          severity: "success",
        });
      },
    });
  };

  const openInspectionModal = (alert: AlertRecord) => {
    showCustom({
      title: `Flagged Transaction Investigation — ${alert.transaction_id}`,
      subtitle: `${alert.channel} • ${formatNaira(alert.amount_ngn)} • Status: ${alert.status}`,
      severity: alert.decision === "DECLINE" ? "danger" : "flag",
      maxWidth: "820px",
      icon: <Flag className="w-5 h-5 text-orange-400" />,
      content: (close) => {
        let localNotes = alert.notes ?? "";
        return (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-3 rounded-lg bg-slate-950 border border-slate-800 p-3.5">
                <div className="flex items-center justify-between">
                  <DecisionBadge decision={alert.decision} />
                  <StatusPill label={alert.status} tone={alert.status === "OPEN" ? "amber" : "blue"} />
                </div>
                <RiskScoreGauge score={alert.risk_score} />
                <div className="text-[11px] font-mono text-slate-400 space-y-1 pt-2 border-t border-slate-800">
                  <div>BVN Token: {alert.bvn_token}</div>
                  <div>Account Token: {alert.account_token}</div>
                  <div>Triggered By: {alert.triggered_by}</div>
                  <div>Timestamp: {new Date(alert.created_at).toLocaleString()}</div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-200">NDPA Sec. 37 SHAP Explanations</div>
                <ShapAttributionChart attributions={alert.attributions} />
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold text-slate-300 mb-1.5">Engineered 24-Feature Snapshot</div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[10px] font-mono bg-slate-950 border border-slate-800 rounded-lg p-2.5 max-h-36 overflow-y-auto">
                {Object.entries(alert.features).map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-2 px-1.5 py-0.5 rounded bg-slate-900">
                    <span className="text-slate-400 truncate">{k}</span>
                    <span className="text-slate-100 font-semibold">{Number(v).toFixed(2)}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-300">Analyst Investigation Notes</label>
              <textarea
                rows={2}
                defaultValue={localNotes}
                onChange={(e) => {
                  localNotes = e.target.value;
                }}
                placeholder="Enter forensic findings or customer verification remarks..."
                className="w-full rounded-lg bg-slate-950 border border-slate-700 p-2.5 text-xs text-slate-100"
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-800">
              <Button
                variant="secondary"
                icon={<UserCheck className="w-3.5 h-3.5" />}
                onClick={() => {
                  close();
                  showCustom({
                    title: "Customer Step-Up Verification",
                    severity: "warning",
                    maxWidth: "520px",
                    content: (closeStep) => (
                      <StepUpAuthModalContent
                        transactionId={alert.transaction_id}
                        amountNgn={alert.amount_ngn}
                        channel={alert.channel}
                        onOutcome={async (ok) => {
                          closeStep();
                          await window.nbfds.resolveAlert(
                            alert.id,
                            ok ? "STEP_UP_VERIFIED" : "STEP_UP_FAILED",
                            ok ? "Customer verified via OTP/Biometric" : "Customer failed step-up auth",
                            user.username,
                            user.role,
                            !ok
                          );
                          await loadAlerts(statusFilter);
                        }}
                      />
                    ),
                  });
                }}
              >
                Trigger Step-Up Auth
              </Button>
              <Button
                variant="success"
                icon={<ShieldCheck className="w-3.5 h-3.5" />}
                onClick={() => {
                  close();
                  handleResolve(alert, "FALSE_POSITIVE", localNotes || "Verified legitimate customer activity", false);
                }}
              >
                Mark False Positive
              </Button>
              <Button
                variant="danger"
                icon={<ShieldAlert className="w-3.5 h-3.5" />}
                onClick={() => {
                  close();
                  handleResolve(alert, "CONFIRMED_FRAUD", localNotes || "Confirmed fraudulent attack vector", true);
                }}
              >
                Confirm Fraud &amp; Watchlist BVN
              </Button>
            </div>
          </div>
        );
      },
    });
  };

  const columns: ColumnDef<AlertRecord>[] = [
    {
      key: "txn",
      header: "Transaction ID",
      render: (a) => <span className="font-mono text-[11px] font-semibold text-blue-300">{a.transaction_id}</span>,
    },
    { key: "channel", header: "Channel", render: (a) => <ChannelBadge channel={a.channel} /> },
    { key: "amount", header: "Amount", render: (a) => <span className="font-semibold text-white">{formatNaira(a.amount_ngn)}</span> },
    {
      key: "risk",
      header: "Risk Score",
      render: (a) => (
        <span className="font-mono font-bold" style={{ color: a.risk_score >= 0.7 ? "#f87171" : "#fbbf24" }}>
          {(a.risk_score * 100).toFixed(1)}%
        </span>
      ),
    },
    { key: "decision", header: "Decision", render: (a) => <DecisionBadge decision={a.decision} /> },
    {
      key: "status",
      header: "Case Status",
      render: (a) => (
        <StatusPill
          label={a.status}
          tone={
            a.status === "OPEN"
              ? "amber"
              : a.status === "CONFIRMED_FRAUD" || a.status === "STEP_UP_FAILED"
              ? "red"
              : "green"
          }
        />
      ),
    },
    {
      key: "actions",
      header: "Inspect",
      render: (a) => (
        <Button size="sm" variant="secondary" icon={<Eye className="w-3 h-3" />} onClick={() => openInspectionModal(a)}>
          Review SHAP
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white tracking-tight">Fraud Alert Triage &amp; Case Investigation</h1>
          <p className="text-xs text-slate-400">
            Fraud Analyst workspace: inspect local SHAP attributions, execute step-up auth, and escalate BVNs to the CBN Watchlist
          </p>
        </div>
        <Button variant="secondary" icon={<RefreshCw className="w-3.5 h-3.5" />} onClick={() => loadAlerts(statusFilter)}>
          Refresh Queue
        </Button>
      </div>

      <div className="flex flex-wrap gap-2">
        {STATUS_TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setStatusFilter(t.key)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              statusFilter === t.key
                ? "bg-blue-600 text-white"
                : "bg-slate-900 border border-slate-800 text-slate-400 hover:text-white"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <Card icon={<CheckCircle2 className="w-4 h-4" />} title={`Flagged Transactions (${alerts.length})`}>
        <DataTable
          rows={alerts}
          columns={columns}
          rowKey={(a) => a.id}
          searchPlaceholder="Search by Transaction ID, channel, BVN token, or reason..."
          searchPredicate={(a, q) =>
            a.transaction_id.toLowerCase().includes(q) ||
            a.channel.toLowerCase().includes(q) ||
            a.bvn_token.toLowerCase().includes(q) ||
            a.primary_reason.toLowerCase().includes(q)
          }
          onRowClick={openInspectionModal}
        />
      </Card>
    </div>
  );
};
