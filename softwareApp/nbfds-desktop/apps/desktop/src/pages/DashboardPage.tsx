import React, { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { DashboardAnalytics, HISTORICAL_NIGERIA_FRAUD_TREND } from "@nbfds/shared";
import { Button, Card, KpiCard, StatusPill } from "../components/ui/Primitives";
import { AppSelect } from "../components/ui/AppSelect";
import { DataTable, ColumnDef } from "../components/ui/DataTable";
import { DecisionBadge, formatNaira } from "../components/domain/NbfdsWidgets";
import {
  StoredTransaction,
  TransactionDetailModal,
  formatReadableReason,
} from "../components/domain/TransactionDetailModal";
import { useModal } from "../context/ModalContext";
import type { LocalUser } from "../types/window";

export const DashboardPage: React.FC<{ user: LocalUser }> = ({ user }) => {
  const { showAlert, showConfirm } = useModal();
  const [analytics, setAnalytics] = useState<DashboardAnalytics | null>(null);
  const [mlGen, setMlGen] = useState<{ generation: number; samples_learned: number }>({ generation: 0, samples_learned: 0 });
  const [recentTxns, setRecentTxns] = useState<StoredTransaction[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [inspectTxn, setInspectTxn] = useState<StoredTransaction | null>(null);
  const [streaming, setStreaming] = useState(false);
  const [fraudRate, setFraudRate] = useState(0.22);
  const [popupOnDecline, setPopupOnDecline] = useState(false);
  const timerRef = useRef<number | null>(null);

  const loadData = async () => {
    const [a, txns, mlStatus] = await Promise.all([
      window.nbfds.getDashboardAnalytics(),
      window.nbfds.listTransactions(25),
      window.nbfds.getMlLearningStatus(),
    ]);
    setAnalytics(a);
    setRecentTxns(txns as unknown as StoredTransaction[]);
    setMlGen({
      generation: mlStatus.state.generation,
      samples_learned: mlStatus.state.samples_learned,
    });
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (!streaming) {
      if (timerRef.current) window.clearInterval(timerRef.current);
      return;
    }
    timerRef.current = window.setInterval(async () => {
      const { input, result } = await window.nbfds.simulateOne(fraudRate, user.username, user.role);
      await loadData();
      if (popupOnDecline && result.decision === "DECLINE") {
        setStreaming(false);
        showAlert({
          title: "Critical Fraud Transaction Intercepted",
          subtitle: `${result.transaction_id} • ${input.channel} • ${formatNaira(input.amount_ngn)}`,
          message: formatReadableReason(result.primary_reason),
          severity: "danger",
          details: result.explanations,
          buttonLabel: "Acknowledge & Review",
        });
      }
    }, 1300);

    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
  }, [streaming, fraudRate, popupOnDecline, user, showAlert]);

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
      if (allSelected) visibleKeys.forEach((k) => next.delete(k));
      else visibleKeys.forEach((k) => next.add(k));
      return next;
    });
  };

  const handleTeachModel = async (txn: StoredTransaction, label: 0 | 1) => {
    const res = await window.nbfds.teachModel(
      txn.transaction_id,
      label,
      "DASHBOARD_FEEDBACK",
      user.username,
      user.role,
      `Taught model from Dashboard inspection as ${label === 1 ? "FRAUD" : "LEGITIMATE"}`
    );
    if (res) {
      await loadData();
      showAlert({
        title: `Self-Learning ML Updated (Gen #${res.state.generation})`,
        message: `Online model learned from ${txn.transaction_id} as ${
          label === 1 ? "FRAUD" : "LEGITIMATE"
        }. Risk probability for this pattern shifted ${(res.priorProbability * 100).toFixed(1)}% → ${(
          res.updatedProbability * 100
        ).toFixed(1)}%.`,
        severity: "success",
      });
    }
  };

  const handleClearSelected = () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    showConfirm({
      title: `Clear ${ids.length} Selected Transaction(s)?`,
      message: `This will permanently remove ${ids.length} selected transaction(s) and any linked alerts from local SQLite and record a compliance audit entry.`,
      severity: "danger",
      confirmLabel: `Clear ${ids.length} Selected`,
      onConfirm: async () => {
        await window.nbfds.deleteTransactions(ids, user.username, user.role);
        setSelectedIds(new Set());
        await loadData();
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
        await loadData();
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
          "DASHBOARD_INSPECTION",
          user.username,
          user.role,
          24
        );
        await loadData();
        showAlert({
          title: "BVN Watchlisted",
          message: "Sender BVN is now active on the CBN 24-hour Temporary Fraud Watchlist.",
          severity: "success",
        });
      },
    });
  };

  const latencySeries = (analytics?.recent_latency_samples ?? []).map((ms, idx) => ({
    idx: `#${idx + 1}`,
    ms,
  }));

  const recentColumns: ColumnDef<StoredTransaction>[] = [
    {
      key: "id",
      header: "Txn ID",
      render: (t) => <span className="font-mono text-[11px] text-blue-300 font-semibold">{t.transaction_id}</span>,
    },
    { key: "channel", header: "Channel", render: (t) => <span className="text-slate-300">{t.channel}</span> },
    { key: "amount", header: "Amount (₦)", render: (t) => <span className="font-medium text-white">{formatNaira(t.amount_ngn)}</span> },
    {
      key: "engine",
      header: "Decision Engine",
      render: (t) => (
        <StatusPill
          label={t.triggered_by === "POLICY_RULE_ENGINE" ? "L1 CBN Rule" : "ML: 100-Tree GBDT"}
          tone={t.triggered_by === "POLICY_RULE_ENGINE" ? "amber" : "blue"}
        />
      ),
    },
    {
      key: "risk",
      header: "ML Risk",
      render: (t) => <span className="font-mono text-slate-200">{(Number(t.risk_score) * 100).toFixed(1)}%</span>,
    },
    { key: "decision", header: "Decision", render: (t) => <DecisionBadge decision={t.decision} /> },
    {
      key: "latency",
      header: "Latency",
      render: (t) => <span className="font-mono text-emerald-400">{Number(t.latency_ms).toFixed(2)} ms</span>,
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white tracking-tight">Fraud Operations Center</h1>
          <p className="text-xs text-slate-400">
            Real-time offline telemetry calibrated to NIBSS NIP 100 ms SLA &amp; CBN Risk-Based Cybersecurity Framework
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 rounded-lg bg-slate-900 border border-slate-800 px-3 py-1.5 text-xs">
            <span className="text-slate-400">Sim Fraud %:</span>
            <div className="w-36">
              <AppSelect
                options={[
                  { value: 0.05, label: "5% (Realistic)" },
                  { value: 0.22, label: "22% (Demo)" },
                  { value: 0.5, label: "50% (Stress)" },
                ]}
                value={fraudRate}
                onChange={setFraudRate}
                isSearchable={false}
              />
            </div>
            <label className="inline-flex items-center gap-1.5 text-slate-300 cursor-pointer ml-1">
              <input
                type="checkbox"
                checked={popupOnDecline}
                onChange={(e) => setPopupOnDecline(e.target.checked)}
                className="rounded border-slate-600"
              />
              <span>Modal on Flag</span>
            </label>
          </div>

          <Button
            variant={streaming ? "warning" : "success"}
            icon={streaming ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            onClick={() => setStreaming((s) => !s)}
          >
            {streaming ? "Pause Live Stream" : "Start Live Stream"}
          </Button>
          <Button variant="secondary" onClick={loadData}>
            Refresh
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        <KpiCard
          label="Transactions Scored"
          value={(analytics?.total_transactions ?? 0).toLocaleString()}
          subtext={`${analytics?.approved_count ?? 0} approved • ${analytics?.challenge_count ?? 0} step-up`}
          accentColor="#3b82f6"
        />
        <KpiCard
          label="Fraud Declined"
          value={analytics?.declined_count ?? 0}
          subtext={`${analytics?.open_alerts ?? 0} open alerts in queue`}
          accentColor="#ef4444"
        />
        <KpiCard
          label="Value Protected (₦)"
          value={formatNaira(analytics?.fraud_value_blocked_ngn ?? 0)}
          subtext="Blocked before interbank settlement"
          accentColor="#10b981"
        />
        <KpiCard
          label="Mean / P99 Latency"
          value={`${analytics?.avg_latency_ms ?? 0} ms`}
          subtext={`P99: ${analytics?.p99_latency_ms ?? 0} ms (SLA ≤ 100 ms)`}
          accentColor="#06b6d4"
        />
        <KpiCard
          label="Self-Learning ML"
          value={`Gen #${mlGen.generation}`}
          subtext={`${mlGen.samples_learned} feedback samples learned • 100 trees`}
          accentColor="#a855f7"
        />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card
          title="Transactions & Declines by Nigerian Payment Channel"
          subtitle="Live SQLite aggregation across NIP Mobile, Web, USSD, POS, ATM & Branch"
        >
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics?.channel_breakdown ?? []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="channel" tick={{ fill: "#94a3b8", fontSize: 10 }} />
                <YAxis tick={{ fill: "#94a3b8", fontSize: 10 }} />
                <Tooltip contentStyle={{ backgroundColor: "#0f172a", border: "1px solid #334155", fontSize: 12 }} />
                <Bar dataKey="total" name="Total Txns" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                <Bar dataKey="challenged" name="Step-Up" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                <Bar dataKey="declined" name="Declined" fill="#ef4444" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card
          title="Real-Time Decision Latency vs. NIBSS 100 ms SLA"
          subtitle="Recent end-to-end scoring times (ms) — target < 10 ms mean"
        >
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={latencySeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="idx" tick={{ fill: "#94a3b8", fontSize: 10 }} />
                <YAxis tick={{ fill: "#94a3b8", fontSize: 10 }} unit="ms" />
                <Tooltip contentStyle={{ backgroundColor: "#0f172a", border: "1px solid #334155", fontSize: 12 }} />
                <ReferenceLine
                  y={100}
                  stroke="#ef4444"
                  strokeDasharray="4 4"
                  label={{ value: "100ms SLA", fill: "#fca5a5", fontSize: 10 }}
                />
                <Line type="monotone" dataKey="ms" name="Latency (ms)" stroke="#10b981" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Bottom Row: Interactive Recent Scored Transactions + Empirical Trend */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card
          title="Recent Scored Transactions"
          subtitle="Click any row to see why it passed or failed • Select rows to clear"
          className="lg:col-span-2"
          action={
            <div className="flex items-center gap-2">
              {selectedIds.size > 0 && (
                <Button size="sm" variant="danger" onClick={handleClearSelected}>
                  Clear Selected ({selectedIds.size})
                </Button>
              )}
              {streaming ? (
                <StatusPill label="STREAMING LIVE" tone="green" />
              ) : (
                <StatusPill label="OFFLINE READY" tone="blue" />
              )}
            </div>
          }
        >
          <DataTable
            rows={recentTxns}
            columns={recentColumns}
            rowKey={(t) => t.transaction_id}
            searchPlaceholder="Search recent transactions..."
            searchPredicate={(t, q) =>
              t.transaction_id.toLowerCase().includes(q) ||
              t.channel.toLowerCase().includes(q) ||
              formatReadableReason(t.primary_reason).toLowerCase().includes(q)
            }
            emptyMessage="No transactions in ledger yet. Start Live Stream or run the Live Transfer Demo."
            onRowClick={(t) => setInspectTxn(t)}
            selectable
            selectedKeys={selectedIds}
            onToggleSelect={toggleSelect}
            onToggleSelectAll={toggleSelectAll}
          />
        </Card>

        <Card
          title="Nigeria Banking Fraud Trend (2020–2024)"
          subtitle="FITC / NIBSS Empirical Context (₦52.26B in 2024)"
        >
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={HISTORICAL_NIGERIA_FRAUD_TREND}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="year" tick={{ fill: "#94a3b8", fontSize: 10 }} />
                <YAxis tick={{ fill: "#94a3b8", fontSize: 10 }} unit="B" />
                <Tooltip contentStyle={{ backgroundColor: "#0f172a", border: "1px solid #334155", fontSize: 12 }} />
                <Bar dataKey="loss_billion_ngn" name="Loss (₦ Billion)" fill="#ef4444" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="text-[11px] text-slate-400 mt-2 leading-relaxed">
            Source: FITC (2024). Cutting false positives from 15% to 0.18% eliminates ~296,000 false alarms daily at 2M txns/day.
          </p>
        </Card>
      </div>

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
