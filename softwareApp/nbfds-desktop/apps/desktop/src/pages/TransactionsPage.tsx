import React, { useEffect, useMemo, useState } from "react";
import { CHANNELS } from "@nbfds/shared";
import { Button, Card, KpiCard, StatusPill } from "../components/ui/Primitives";
import { AppSelect, SelectOption } from "../components/ui/AppSelect";
import { DataTable, ColumnDef } from "../components/ui/DataTable";
import { ChannelBadge, DecisionBadge, formatNaira } from "../components/domain/NbfdsWidgets";
import {
  StoredTransaction,
  TransactionDetailModal,
  formatReadableReason,
} from "../components/domain/TransactionDetailModal";
import { useModal } from "../context/ModalContext";
import type { LocalUser } from "../types/window";

const DECISION_OPTIONS: SelectOption<string>[] = [
  { value: "ALL", label: "All Decisions" },
  { value: "APPROVE", label: "Approved (Passed)" },
  { value: "STEP_UP_CHALLENGE", label: "Step-Up Challenged" },
  { value: "DECLINE", label: "Declined (Blocked)" },
];

const CHANNEL_OPTIONS: SelectOption<string>[] = [
  { value: "ALL", label: "All Payment Channels" },
  ...CHANNELS.map((c) => ({ value: c, label: c })),
];

export const TransactionsPage: React.FC<{
  user: LocalUser;
  onOpenTransferDemo: () => void;
}> = ({ user, onOpenTransferDemo }) => {
  const { showAlert, showConfirm } = useModal();
  const [rows, setRows] = useState<StoredTransaction[]>([]);
  const [decisionFilter, setDecisionFilter] = useState("ALL");
  const [channelFilter, setChannelFilter] = useState("ALL");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [inspectTxn, setInspectTxn] = useState<StoredTransaction | null>(null);

  const loadTransactions = async () => {
    const data = (await window.nbfds.listTransactions(500)) as unknown as StoredTransaction[];
    setRows(data);
  };

  useEffect(() => {
    loadTransactions();
  }, []);

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      if (decisionFilter !== "ALL" && r.decision !== decisionFilter) return false;
      if (channelFilter !== "ALL" && r.channel !== channelFilter) return false;
      return true;
    });
  }, [rows, decisionFilter, channelFilter]);

  const approvedCount = filtered.filter((r) => r.decision === "APPROVE").length;
  const challengeCount = filtered.filter((r) => r.decision === "STEP_UP_CHALLENGE").length;
  const declinedCount = filtered.filter((r) => r.decision === "DECLINE").length;
  const totalVolume = filtered.reduce((sum, r) => sum + Number(r.amount_ngn || 0), 0);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = (visibleKeys: string[], allSelected: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allSelected) {
        visibleKeys.forEach((k) => next.delete(k));
      } else {
        visibleKeys.forEach((k) => next.add(k));
      }
      return next;
    });
  };

  const handleClearSelected = () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    showConfirm({
      title: `Clear ${ids.length} Selected Transaction(s)?`,
      message: `This will permanently delete ${ids.length} selected transaction(s) and their linked alerts from the local SQLite database, and log the action in the NDPA/CBN audit trail.`,
      severity: "danger",
      confirmLabel: `Clear ${ids.length} Selected`,
      onConfirm: async () => {
        await window.nbfds.deleteTransactions(ids, user.username, user.role);
        setSelectedIds(new Set());
        await loadTransactions();
        showAlert({
          title: "Selected Transactions Cleared",
          message: `Removed ${ids.length} transaction(s) from the local SQLite ledger.`,
          severity: "success",
        });
      },
    });
  };

  const handleClearAll = () => {
    if (rows.length === 0) return;
    showConfirm({
      title: `Clear ALL ${rows.length} Transactions?`,
      message: `This will empty the entire transaction ledger and alert queue in local SQLite (rules, watchlist, and audit logs remain preserved). Use this to start a clean demo session.`,
      severity: "danger",
      confirmLabel: "Clear All Transactions",
      onConfirm: async () => {
        const cleared = await window.nbfds.clearAllTransactions(user.username, user.role);
        setSelectedIds(new Set());
        await loadTransactions();
        showAlert({
          title: "Ledger Cleared",
          message: `Cleared all ${cleared} transactions. Your ledger is now clean for fresh testing.`,
          severity: "success",
        });
      },
    });
  };

  const handleDeleteSingle = (txn: StoredTransaction) => {
    showConfirm({
      title: `Delete Transaction ${txn.transaction_id}?`,
      message: `Remove ${txn.transaction_id} (${formatNaira(txn.amount_ngn)}) from the local SQLite ledger?`,
      severity: "danger",
      confirmLabel: "Delete Transaction",
      onConfirm: async () => {
        await window.nbfds.deleteTransactions([txn.transaction_id], user.username, user.role);
        setInspectTxn(null);
        setSelectedIds((prev) => {
          const next = new Set(prev);
          next.delete(txn.transaction_id);
          return next;
        });
        await loadTransactions();
      },
    });
  };

  const handleWatchlistBvn = (txn: StoredTransaction) => {
    showConfirm({
      title: "Add Sender BVN to CBN 24-Hour Watchlist?",
      message: `Tokenized BVN (${txn.bvn_token}) will be enforced immediately in Layer 1 (<1 ms instant block).`,
      severity: "warning",
      confirmLabel: "Add to Watchlist",
      onConfirm: async () => {
        await window.nbfds.addWatchlist(
          txn.bvn_token,
          `Escalated from ${txn.transaction_id}: ${formatReadableReason(txn.primary_reason)}`,
          "LEDGER_INSPECTION",
          user.username,
          user.role,
          24
        );
        showAlert({
          title: "BVN Watchlisted",
          message: "Sender BVN is now active on the CBN 24-hour Temporary Fraud Watchlist.",
          severity: "success",
        });
      },
    });
  };

  const exportCsv = async (onlySelected = false) => {
    const source = onlySelected
      ? filtered.filter((r) => selectedIds.has(r.transaction_id))
      : filtered;
    const header =
      "transaction_id,created_at,channel,amount_ngn,depletion_ratio,destination_bank,decision,risk_score,triggered_by,latency_ms,primary_reason";
    const lines = source.map(
      (r) =>
        `${r.transaction_id},${r.created_at},${r.channel},${r.amount_ngn},${r.balance_depletion_ratio},"${r.destination_bank_name}",${r.decision},${r.risk_score},${r.triggered_by},${r.latency_ms},"${formatReadableReason(
          r.primary_reason
        ).replace(/"/g, '""')}"`
    );
    const saved = await window.nbfds.exportFile(
      onlySelected ? "nbfds_selected_transactions.csv" : "nbfds_all_transactions.csv",
      [header, ...lines].join("\n")
    );
    if (saved.saved) {
      showAlert({
        title: "Transactions Exported",
        message: `Exported ${source.length} transactions to ${saved.filePath}.`,
        severity: "success",
      });
    }
  };

  const handleTeachModel = async (txn: StoredTransaction, label: 0 | 1) => {
    const res = await window.nbfds.teachModel(
      txn.transaction_id,
      label,
      "LEDGER_FEEDBACK",
      user.username,
      user.role,
      `Taught online ML model from All Transactions Ledger as ${label === 1 ? "FRAUD" : "LEGITIMATE"}`
    );
    if (res) {
      showAlert({
        title: `Self-Learning ML Updated (Gen #${res.state.generation})`,
        message: `Model learned from ${txn.transaction_id} as ${
          label === 1 ? "FRAUD" : "LEGITIMATE"
        }. Risk probability shifted ${(res.priorProbability * 100).toFixed(1)}% → ${(
          res.updatedProbability * 100
        ).toFixed(1)}%.`,
        severity: "success",
      });
    }
  };

  const columns: ColumnDef<StoredTransaction>[] = [
    {
      key: "id",
      header: "Txn ID",
      render: (t) => <span className="font-mono text-[11px] font-semibold text-blue-300">{t.transaction_id}</span>,
    },
    { key: "channel", header: "Channel", render: (t) => <ChannelBadge channel={t.channel} /> },
    {
      key: "amount",
      header: "Amount (₦)",
      render: (t) => (
        <div>
          <div className="font-semibold text-white">{formatNaira(t.amount_ngn)}</div>
          <div className="text-[10px] text-slate-400">{t.destination_bank_name}</div>
        </div>
      ),
    },
    {
      key: "engine",
      header: "Decision Engine",
      render: (t) => (
        <StatusPill
          label={
            t.triggered_by === "POLICY_RULE_ENGINE"
              ? "L1 CBN Rule"
              : t.ml_breakdown && t.ml_breakdown.model_generation > 0
              ? `ML GBDT • Gen #${t.ml_breakdown.model_generation}`
              : "ML: 100-Tree GBDT"
          }
          tone={t.triggered_by === "POLICY_RULE_ENGINE" ? "amber" : "blue"}
        />
      ),
    },
    {
      key: "risk",
      header: "ML Risk",
      render: (t) => (
        <span
          className="font-mono font-bold"
          style={{ color: t.risk_score >= 0.7 ? "#f87171" : t.risk_score >= 0.35 ? "#fbbf24" : "#34d399" }}
        >
          {(t.risk_score * 100).toFixed(1)}%
        </span>
      ),
    },
    { key: "decision", header: "Decision", render: (t) => <DecisionBadge decision={t.decision} /> },
    {
      key: "latency",
      header: "Latency",
      render: (t) => <span className="font-mono text-emerald-400">{Number(t.latency_ms).toFixed(2)} ms</span>,
    },
    {
      key: "reason",
      header: "Why It Passed / Failed",
      render: (t) => (
        <span className="text-[11px] text-slate-300 line-clamp-2 max-w-xs">
          {formatReadableReason(t.primary_reason)}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white tracking-tight">All Transactions Ledger</h1>
          <p className="text-xs text-slate-400">
            Click any row to inspect why it passed or failed • Multi-select rows to export or clear from SQLite
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" onClick={onOpenTransferDemo}>
            Test Real Transfer
          </Button>
          <Button variant="secondary" onClick={() => exportCsv(false)}>
            Export CSV
          </Button>
          <Button variant="danger" disabled={rows.length === 0} onClick={handleClearAll}>
            Clear All
          </Button>
          <Button variant="secondary" onClick={loadTransactions}>
            Refresh
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard label="Showing Transactions" value={filtered.length} subtext={formatNaira(totalVolume)} accentColor="#3b82f6" />
        <KpiCard label="Approved (Passed)" value={approvedCount} accentColor="#10b981" />
        <KpiCard label="Step-Up Challenged" value={challengeCount} accentColor="#f59e0b" />
        <KpiCard label="Declined (Failed)" value={declinedCount} accentColor="#ef4444" />
      </div>

      {/* Smart Bulk Selection Action Bar */}
      {selectedIds.size > 0 && (
        <div
          className="rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3"
          style={{
            backgroundColor: "rgba(30, 58, 138, 0.35)",
            border: "1px solid rgba(59, 130, 246, 0.5)",
          }}
        >
          <span className="text-xs font-semibold text-blue-200">
            {selectedIds.size} transaction{selectedIds.size > 1 ? "s" : ""} selected
          </span>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="secondary" onClick={() => exportCsv(true)}>
              Export Selected CSV
            </Button>
            <Button size="sm" variant="danger" onClick={handleClearSelected}>
              Clear Selected ({selectedIds.size})
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setSelectedIds(new Set())}>
              Deselect
            </Button>
          </div>
        </div>
      )}

      <Card
        title={`Transaction Ledger (${filtered.length})`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-44">
              <AppSelect options={DECISION_OPTIONS} value={decisionFilter} onChange={setDecisionFilter} isSearchable={false} />
            </div>
            <div className="w-48">
              <AppSelect options={CHANNEL_OPTIONS} value={channelFilter} onChange={setChannelFilter} isSearchable={false} />
            </div>
          </div>
        }
      >
        <DataTable
          rows={filtered}
          columns={columns}
          rowKey={(t) => t.transaction_id}
          searchPlaceholder="Search Txn ID, bank, BVN token, or reason..."
          searchPredicate={(t, q) =>
            t.transaction_id.toLowerCase().includes(q) ||
            t.destination_bank_name.toLowerCase().includes(q) ||
            t.bvn_token.toLowerCase().includes(q) ||
            formatReadableReason(t.primary_reason).toLowerCase().includes(q)
          }
          onRowClick={(t) => setInspectTxn(t)}
          selectable
          selectedKeys={selectedIds}
          onToggleSelect={toggleSelect}
          onToggleSelectAll={toggleSelectAll}
        />
      </Card>

      <TransactionDetailModal
        transaction={inspectTxn}
        onClose={() => setInspectTxn(null)}
        onDelete={handleDeleteSingle}
        onWatchlistBvn={handleWatchlistBvn}
        onTeachModel={handleTeachModel}
      />
    </div>
  );
};
