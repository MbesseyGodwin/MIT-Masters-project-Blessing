import React, { useEffect, useState } from "react";
import { BarChart3, Download, FileSpreadsheet, Play, Upload } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  EMPIRICAL_MODEL_BENCHMARKS,
  MlFeedbackRecord,
  OnlineLearningState,
  SCENARIO_PRESETS,
  TOP_FEATURE_IMPORTANCE,
  TransactionInput,
} from "@nbfds/shared";
import { Button, Card, KpiCard, StatusPill } from "../components/ui/Primitives";
import { DataTable, ColumnDef } from "../components/ui/DataTable";
import { useModal } from "../context/ModalContext";
import type { LocalUser } from "../types/window";

function parseCsv(text: string): TransactionInput[] {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 2) return [];
  const headers = lines[0].split(",").map((h) => h.trim());
  const numericFields = new Set([
    "kyc_tier",
    "customer_age",
    "amount_ngn",
    "account_balance_before",
    "account_balance_after",
    "balance_depletion_ratio",
    "is_fintech_destination",
    "hour_of_day",
    "is_weekend",
    "is_night_time",
    "state_matches_profile",
    "is_foreign_ip",
    "device_matches_profile",
    "sim_swap_within_48h",
    "failed_pin_attempts_1h",
    "velocity_1h",
    "velocity_24h",
    "amount_transacted_24h",
    "is_new_beneficiary",
    "is_fraud",
  ]);
  return lines.slice(1).map((line) => {
    const vals = line.split(",");
    const rec: Record<string, unknown> = {};
    headers.forEach((h, i) => {
      const raw = (vals[i] ?? "").trim();
      rec[h] = numericFields.has(h) ? Number(raw || 0) : raw;
    });
    return rec as unknown as TransactionInput;
  });
}

export const BatchBenchmarksPage: React.FC<{ user: LocalUser }> = ({ user }) => {
  const { showAlert, showConfirm } = useModal();
  const [running, setRunning] = useState(false);
  const [lastBatch, setLastBatch] = useState<{
    job: Record<string, unknown>;
    results: Array<Record<string, unknown>>;
  } | null>(null);
  const [history, setHistory] = useState<Array<Record<string, unknown>>>([]);
  const [mlState, setMlState] = useState<OnlineLearningState | null>(null);
  const [mlHistory, setMlHistory] = useState<MlFeedbackRecord[]>([]);

  const loadHistory = async () => {
    const [jobs, ml] = await Promise.all([
      window.nbfds.listBatchJobs(),
      window.nbfds.getMlLearningStatus(),
    ]);
    setHistory(jobs);
    setMlState(ml.state);
    setMlHistory(ml.history);
  };

  const handleResetLearning = () => {
    showConfirm({
      title: "Reset Online Self-Learning Weights?",
      message:
        "This resets the adaptive online residual weights back to Generation #0 (base 100-tree HistGradientBoostingClassifier). Base model accuracy remains intact.",
      severity: "warning",
      confirmLabel: "Reset to Gen #0",
      onConfirm: async () => {
        await window.nbfds.resetMlLearning(user.username, user.role);
        await loadHistory();
        showAlert({
          title: "Online Weights Reset",
          message: "Self-learning residual layer reset to Generation #0.",
          severity: "info",
        });
      },
    });
  };

  useEffect(() => {
    loadHistory();
  }, []);

  const runSyntheticBatch = async () => {
    setRunning(true);
    try {
      const records: TransactionInput[] = [];
      for (let i = 0; i < 200; i++) {
        const isFraud = i % 10 === 0; // 10% fraud benchmark
        const preset = isFraud
          ? SCENARIO_PRESETS[1 + (i % 5)]
          : SCENARIO_PRESETS[0];
        records.push({
          ...preset.payload,
          transaction_id: `BATCH_SIM_${Date.now().toString(36).toUpperCase()}_${i + 1}`,
          amount_ngn: Number((preset.payload.amount_ngn * (0.85 + Math.random() * 0.3)).toFixed(2)),
          is_fraud: isFraud ? 1 : 0,
        });
      }
      const res = await window.nbfds.batchScore("synthetic_200_nigerian_txns.json", records, user.username);
      setLastBatch(res);
      await loadHistory();
      showAlert({
        title: "Offline Batch Scoring Completed",
        subtitle: `200 transactions evaluated in local SQLite + GBDT engine`,
        message: `Approved: ${res.job.approved_count}, Challenged: ${res.job.challenge_count}, Declined: ${res.job.declined_count} (Avg Latency: ${res.job.avg_latency_ms} ms).`,
        severity: "success",
      });
    } finally {
      setRunning(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRunning(true);
    try {
      const text = await file.text();
      const records = file.name.endsWith(".json")
        ? (JSON.parse(text) as TransactionInput[])
        : parseCsv(text);
      if (!Array.isArray(records) || records.length === 0) {
        showAlert({
          title: "Empty or Invalid File",
          message: "Please provide a valid JSON array or CSV file with transaction headers.",
          severity: "warning",
        });
        return;
      }
      const res = await window.nbfds.batchScore(file.name, records, user.username);
      setLastBatch(res);
      await loadHistory();
      showAlert({
        title: "File Batch Scoring Complete",
        message: `Scored ${records.length} transactions from ${file.name} at ${res.job.avg_latency_ms} ms average latency.`,
        severity: "success",
      });
    } catch (err) {
      showAlert({
        title: "Batch Scoring Error",
        message: err instanceof Error ? err.message : "Failed to parse uploaded file.",
        severity: "danger",
      });
    } finally {
      setRunning(false);
      e.target.value = "";
    }
  };

  const exportLastBatchCsv = async () => {
    if (!lastBatch) return;
    const header = "transaction_id,channel,amount_ngn,decision,risk_score,triggered_by,latency_ms,primary_reason";
    const rows = lastBatch.results.map(
      (r) =>
        `${r.transaction_id},${r.channel},${r.amount_ngn},${r.decision},${r.risk_score},${r.triggered_by},${r.latency_ms},"${String(
          r.primary_reason
        ).replace(/"/g, '""')}"`
    );
    const saved = await window.nbfds.exportFile("nbfds_batch_results.csv", [header, ...rows].join("\n"));
    if (saved.saved) {
      showAlert({
        title: "Batch Results Exported",
        message: `Saved CSV to ${saved.filePath}`,
        severity: "success",
      });
    }
  };

  const metrics = lastBatch?.job?.metrics as
    | { tp: number; fp: number; tn: number; fn: number; recall: number; precision: number; fpr: number }
    | null
    | undefined;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white tracking-tight">Offline Batch Scoring &amp; Model Benchmarks</h1>
          <p className="text-xs text-slate-400">
            Score CSV/JSON transaction batches offline and inspect Chapter 5 empirical model performance (ROC-AUC 0.9874, PR-AUC 0.9412)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            <span>Upload CSV / JSON</span>
            <input type="file" accept=".csv,.json" className="hidden" onChange={handleFileUpload} />
          </label>
          <Button variant="primary" icon={<Play className="w-3.5 h-3.5" />} disabled={running} onClick={runSyntheticBatch}>
            {running ? "Scoring..." : "Run 200-Txn Offline Benchmark"}
          </Button>
          {lastBatch && (
            <Button variant="success" icon={<Download className="w-3.5 h-3.5" />} onClick={exportLastBatchCsv}>
              Export CSV
            </Button>
          )}
        </div>
      </div>

      {lastBatch && (
        <Card title={`Latest Batch Run: ${String(lastBatch.job.file_name)}`} icon={<FileSpreadsheet className="w-4 h-4" />}>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
            <KpiCard label="Total Scored" value={Number(lastBatch.job.total_records)} accentColor="#3b82f6" />
            <KpiCard label="Declined" value={Number(lastBatch.job.declined_count)} accentColor="#ef4444" />
            <KpiCard label="Avg Latency" value={`${lastBatch.job.avg_latency_ms} ms`} accentColor="#10b981" />
            <KpiCard
              label="Batch Recall / FPR"
              value={metrics ? `${metrics.recall}% / ${metrics.fpr}%` : "Unlabeled"}
              subtext={metrics ? `TP=${metrics.tp}, FP=${metrics.fp}, TN=${metrics.tn}, FN=${metrics.fn}` : "No is_fraud column"}
              accentColor="#f59e0b"
            />
          </div>
        </Card>
      )}

      {/* Chapter 5 Empirical Benchmarks Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <Card
          title="Chapter 5 Comparative Model Benchmarks (Table 5.1)"
          subtitle="Evaluated on unseen stratified Nigerian transaction holdout (N = 10,000; 200 fraud)"
          className="lg:col-span-7"
        >
          <DataTable
            rows={EMPIRICAL_MODEL_BENCHMARKS}
            columns={[
              { key: "model", header: "Model", render: (m) => <span className="font-semibold text-white">{m.model}</span> },
              { key: "roc", header: "ROC-AUC", render: (m) => <span className="font-mono text-blue-300">{m.roc_auc.toFixed(4)}</span> },
              { key: "pr", header: "PR-AUC", render: (m) => <span className="font-mono text-emerald-300">{m.pr_auc.toFixed(4)}</span> },
              { key: "rec", header: "Recall", render: (m) => <span>{m.recall}%</span> },
              { key: "prec", header: "Precision", render: (m) => <span>{m.precision}%</span> },
              { key: "f1", header: "F1", render: (m) => <span className="font-mono">{m.f1_score.toFixed(4)}</span> },
              {
                key: "fpr",
                header: "FPR",
                render: (m) => (
                  <StatusPill label={`${m.fpr}%`} tone={m.fpr < 0.2 ? "green" : m.fpr < 1 ? "amber" : "red"} />
                ),
              },
            ]}
            rowKey={(m) => m.model}
          />
          <div className="mt-4 grid grid-cols-4 gap-2 text-center text-xs">
            <div className="rounded-lg bg-slate-950 border border-slate-800 p-2.5">
              <div className="text-[10px] text-slate-400">True Negatives</div>
              <div className="text-base font-bold text-emerald-400">9,782</div>
            </div>
            <div className="rounded-lg bg-slate-950 border border-slate-800 p-2.5">
              <div className="text-[10px] text-slate-400">False Positives</div>
              <div className="text-base font-bold text-amber-400">18 (0.18%)</div>
            </div>
            <div className="rounded-lg bg-slate-950 border border-slate-800 p-2.5">
              <div className="text-[10px] text-slate-400">False Negatives</div>
              <div className="text-base font-bold text-rose-400">9 (4.5%)</div>
            </div>
            <div className="rounded-lg bg-slate-950 border border-slate-800 p-2.5">
              <div className="text-[10px] text-slate-400">True Positives</div>
              <div className="text-base font-bold text-blue-400">191 (95.5%)</div>
            </div>
          </div>
        </Card>

        <Card
          title="Top Predictive Features (Figure 5.3)"
          subtitle="Global feature importance led by telecom SIM-swap signals"
          className="lg:col-span-5"
        >
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={TOP_FEATURE_IMPORTANCE.slice(0, 8)} layout="vertical" margin={{ left: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis type="number" tick={{ fill: "#94a3b8", fontSize: 10 }} />
                <YAxis type="category" dataKey="feature" width={130} tick={{ fill: "#cbd5e1", fontSize: 10 }} />
                <Tooltip contentStyle={{ backgroundColor: "#0f172a", border: "1px solid #334155", fontSize: 11 }} />
                <Bar dataKey="weight" name="Importance" fill="#3b82f6" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Self-Learning Online ML Engine Section */}
      <Card
        title="Self-Learning Online ML Engine (Continuous Growth)"
        subtitle="Automatically learns from Fraud Analyst dispositions, Step-Up outcomes, and Teach ML actions — persisted in SQLite"
        action={
          <Button size="sm" variant="secondary" onClick={handleResetLearning}>
            Reset Online Weights
          </Button>
        }
      >
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
          <KpiCard
            label="Model Generation"
            value={`Gen #${mlState?.generation ?? 0}`}
            subtext="Base 100-tree GBDT + Online SGD"
            accentColor="#a855f7"
          />
          <KpiCard
            label="Total Learned Samples"
            value={mlState?.samples_learned ?? 0}
            subtext="Stored permanently in SQLite"
            accentColor="#3b82f6"
          />
          <KpiCard
            label="Fraud Patterns Reinforced"
            value={mlState?.confirmed_fraud_learned ?? 0}
            subtext="Increases sensitivity on fraud"
            accentColor="#ef4444"
          />
          <KpiCard
            label="False Positives Corrected"
            value={mlState?.false_positive_learned ?? 0}
            subtext="Reduces friction on legit txns"
            accentColor="#10b981"
          />
        </div>

        <DataTable
          rows={mlHistory}
          columns={
            [
              { key: "gen", header: "Gen", render: (f) => <StatusPill label={`Gen #${f.generation}`} tone="purple" /> },
              { key: "txn", header: "Transaction ID", render: (f) => <span className="font-mono text-blue-300">{f.transaction_id}</span> },
              {
                key: "label",
                header: "Taught Label",
                render: (f) => (
                  <StatusPill label={f.label === 1 ? "FRAUD (1)" : "LEGITIMATE (0)"} tone={f.label === 1 ? "red" : "green"} />
                ),
              },
              {
                key: "shift",
                header: "Probability Shift",
                render: (f) => (
                  <span className="font-mono text-slate-200">
                    {(f.prior_probability * 100).toFixed(1)}% → <strong>{(f.updated_probability * 100).toFixed(1)}%</strong>
                  </span>
                ),
              },
              { key: "source", header: "Source", render: (f) => <span className="text-slate-300">{f.source}</span> },
              { key: "actor", header: "Operator", render: (f) => <span className="text-slate-400">{f.actor}</span> },
              { key: "time", header: "Learned At", render: (f) => <span className="text-[11px] text-slate-500">{new Date(f.created_at).toLocaleString()}</span> },
            ] as ColumnDef<MlFeedbackRecord>[]
          }
          rowKey={(f) => f.id}
          searchPlaceholder="Search self-learning history..."
          searchPredicate={(f, q) =>
            f.transaction_id.toLowerCase().includes(q) ||
            f.source.toLowerCase().includes(q) ||
            f.actor.toLowerCase().includes(q)
          }
          emptyMessage="No online feedback learned yet. Resolve an alert or click 'Teach ML' on any transaction to watch the model grow."
        />
      </Card>

      {history.length > 0 && (
        <Card title={`Recent Batch Jobs (${history.length})`}>
          <DataTable
            rows={history}
            columns={[
              { key: "file", header: "Batch File", render: (h) => <span className="font-mono text-slate-200">{String(h.file_name)}</span> },
              { key: "total", header: "Total Txns", render: (h) => <span className="font-semibold text-white">{Number(h.total_records)}</span> },
              { key: "declined", header: "Declined", render: (h) => <StatusPill label={String(h.declined_count)} tone="red" /> },
              { key: "lat", header: "Avg Latency", render: (h) => <span className="font-mono text-emerald-400">{Number(h.avg_latency_ms)} ms</span> },
              { key: "date", header: "Completed", render: (h) => <span className="text-[11px] text-slate-400">{new Date(String(h.created_at)).toLocaleString()}</span> },
            ]}
            rowKey={(h) => String(h.id)}
          />
        </Card>
      )}
    </div>
  );
};
