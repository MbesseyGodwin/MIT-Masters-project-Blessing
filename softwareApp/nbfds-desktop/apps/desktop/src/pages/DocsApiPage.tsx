import React, { useState } from "react";
import { BookOpen, Code2, Cpu, Database, Play, Scale, Shield } from "lucide-react";
import { FEATURE_COLUMNS, SCENARIO_PRESETS, TYPOLOGY_METADATA } from "@nbfds/shared";
import { Button, Card, StatusPill } from "../components/ui/Primitives";
import { DataTable } from "../components/ui/DataTable";
import { useModal } from "../context/ModalContext";
import type { SystemInfo } from "../types/window";

export const DocsApiPage: React.FC<{ systemInfo: SystemInfo | null }> = ({ systemInfo }) => {
  const { showAlert } = useModal();
  const [section, setSection] = useState<"architecture" | "typologies" | "compliance" | "api">("architecture");
  const [apiResponse, setApiResponse] = useState<string>("");

  const testHealth = async () => {
    try {
      const res = await fetch(`${systemInfo?.apiUrl ?? "http://127.0.0.1:4789"}/health`);
      const json = await res.json();
      setApiResponse(JSON.stringify(json, null, 2));
    } catch (e) {
      showAlert({ title: "API Test Failed", message: String(e), severity: "danger" });
    }
  };

  const testScoreEndpoint = async () => {
    try {
      const preset = SCENARIO_PRESETS[1];
      const res = await fetch(`${systemInfo?.apiUrl ?? "http://127.0.0.1:4789"}/api/v1/score_transaction`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...preset.payload, transaction_id: `API_DEMO_${Date.now().toString(36).toUpperCase()}` }),
      });
      const json = await res.json();
      setApiResponse(JSON.stringify(json, null, 2));
    } catch (e) {
      showAlert({ title: "API Test Failed", message: String(e), severity: "danger" });
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-white tracking-tight">Offline Documentation &amp; Local REST API Center</h1>
        <p className="text-xs text-slate-400">
          Complete self-contained reference manual for NBFDS v{systemInfo?.version ?? "1.0.0"} — accessible with zero internet connection
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          { key: "architecture", label: "5-Layer Architecture & 24 Features", icon: <Cpu className="w-3.5 h-3.5" /> },
          { key: "typologies", label: "Nigerian Fraud Typologies", icon: <Shield className="w-3.5 h-3.5" /> },
          { key: "compliance", label: "CBN & NDPA 2023 Compliance", icon: <Scale className="w-3.5 h-3.5" /> },
          { key: "api", label: "Embedded Local REST API", icon: <Code2 className="w-3.5 h-3.5" /> },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setSection(t.key as typeof section)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold ${
              section === t.key ? "bg-blue-600 text-white" : "bg-slate-900 border border-slate-800 text-slate-400 hover:text-white"
            }`}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      {section === "architecture" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card title="NBFDS 5-Layer Hybrid Architecture (Figure 3.1)" icon={<BookOpen className="w-4 h-4" />}>
            <ol className="space-y-2.5 text-xs text-slate-300 list-decimal list-inside leading-relaxed">
              <li><strong>Ingestion Layer:</strong> Validates JSON payloads across NIP Mobile, Web, USSD, POS, ATM, Branch + Telco SIM-Swap Webhooks.</li>
              <li><strong>Contextual Feature Store:</strong> Computes 24 behavioral predictors in memory (velocity, balance depletion, device/geo anomaly, SIM-swap × USSD interaction).</li>
              <li><strong>Layer 1 Deterministic Policy Rules:</strong> Executes 5 statutory CBN rules in &lt;2 ms (BVN Watchlist, Tier-1 ₦50k cap, SIM-swap USSD lock, foreign nocturnal hold, failed PIN lockout).</li>
              <li><strong>Layer 2 ML Scoring Engine:</strong> Evaluates the exported 100-tree <code>HistGradientBoostingClassifier</code> natively in TypeScript (0.9874 ROC-AUC, 0.9412 PR-AUC, zero Python runtime).</li>
              <li><strong>Layer 3 Decision Triage &amp; XAI:</strong> Maps probability into <code>APPROVE (&lt;0.35)</code>, <code>STEP_UP_CHALLENGE (0.35–0.70)</code>, or <code>DECLINE (≥0.70)</code> with local SHAP attributions &amp; SQLite audit logs.</li>
            </ol>
          </Card>

          <Card title="24 Engineered Behavioral Predictors (Table 4.1)" icon={<Database className="w-4 h-4" />}>
            <div className="grid grid-cols-2 gap-1.5 text-[11px] font-mono">
              {FEATURE_COLUMNS.map((col, idx) => (
                <div key={col} className="rounded bg-slate-950 border border-slate-800 px-2.5 py-1.5 text-slate-300">
                  <span className="text-slate-500 mr-1.5">{String(idx + 1).padStart(2, "0")}.</span>
                  {col}
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {section === "typologies" && (
        <Card title="Nigerian Banking Fraud Typologies (Table 2.1 & Slide 6)">
          <DataTable
            rows={Object.entries(TYPOLOGY_METADATA).map(([key, meta]) => ({ key, ...meta }))}
            columns={[
              { key: "label", header: "Fraud Typology", render: (t) => <span className="font-semibold text-white">{t.label}</span> },
              { key: "channel", header: "Primary Channel", render: (t) => <StatusPill label={t.channel} tone="blue" /> },
              { key: "share", header: "Empirical Impact", render: (t) => <StatusPill label={t.share} tone="amber" /> },
              { key: "desc", header: "Modus Operandi & Attack Mechanism", render: (t) => <span className="text-slate-300">{t.description}</span> },
            ]}
            rowKey={(t) => t.key}
            searchPlaceholder="Search typologies..."
            searchPredicate={(t, q) =>
              t.label.toLowerCase().includes(q) ||
              t.channel.toLowerCase().includes(q) ||
              t.description.toLowerCase().includes(q)
            }
          />
        </Card>
      )}

      {section === "compliance" && (
        <Card title="Nigerian Statutory & Regulatory Alignment (Section 2.5)" icon={<Scale className="w-4 h-4" />}>
          <div className="space-y-3 text-xs text-slate-300 leading-relaxed">
            <div className="rounded-lg bg-slate-950 border border-slate-800 p-3">
              <strong className="text-blue-300">1. CBN Risk-Based Cybersecurity Framework (Effective July 1, 2024):</strong>{" "}
              Continuous real-time monitoring, sub-100ms NIBSS NIP SLA compliance, and end-to-end transaction auditability.
            </div>
            <div className="rounded-lg bg-slate-950 border border-slate-800 p-3">
              <strong className="text-blue-300">2. CBN BVN Operations &amp; Watchlist Circular (March 2026 Addendum):</strong>{" "}
              Enforces the mandatory 24-hour Temporary Fraud Watchlist (<code>RULE_01_BVN_WATCHLIST</code>) and tracks 18+ age validation.
            </div>
            <div className="rounded-lg bg-slate-950 border border-slate-800 p-3">
              <strong className="text-blue-300">3. Nigeria Data Protection Act (NDPA 2023) Sections 37 &amp; 39:</strong>{" "}
              Sec. 37 satisfied via plain-language local SHAP explanations + human analyst triage. Sec. 39 satisfied via irreversible SHA-256 HMAC tokenization of all BVNs and NUBANs — zero plaintext PII in SQLite.
            </div>
            <div className="rounded-lg bg-slate-950 border border-slate-800 p-3">
              <strong className="text-blue-300">4. Cybercrimes (Prohibition, Prevention, etc.) Act (2015, amended 2024):</strong>{" "}
              Preserves immutable forensic audit trails in local WAL-mode SQLite with one-click CSV/JSON export.
            </div>
          </div>
        </Card>
      )}

      {section === "api" && (
        <Card
          title="Embedded Offline REST Microservice (Section 4.5)"
          subtitle={`Running locally inside desktop executable at ${systemInfo?.apiUrl ?? "http://127.0.0.1:4789"}`}
          action={<StatusPill label="OFFLINE LOCALHOST ACTIVE" tone="green" />}
        >
          <div className="space-y-3 text-xs">
            <div className="rounded-lg bg-slate-950 border border-slate-800 p-3 font-mono text-[11px] text-slate-300 space-y-1">
              <div>GET  {systemInfo?.apiUrl}/health</div>
              <div>POST {systemInfo?.apiUrl}/api/v1/score_transaction</div>
              <div>POST {systemInfo?.apiUrl}/api/v1/telco/sim_swap</div>
              <div>GET  {systemInfo?.apiUrl}/api/v1/analytics</div>
              <div>SQLite Path: {systemInfo?.dbPath}</div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" icon={<Play className="w-3.5 h-3.5" />} onClick={testHealth}>
                Test GET /health
              </Button>
              <Button variant="primary" icon={<Play className="w-3.5 h-3.5" />} onClick={testScoreEndpoint}>
                Test POST /api/v1/score_transaction
              </Button>
            </div>
            {apiResponse && (
              <pre className="rounded-lg bg-slate-950 border border-slate-800 p-3 text-[11px] font-mono text-emerald-300 overflow-x-auto max-h-72">
                {apiResponse}
              </pre>
            )}
          </div>
        </Card>
      )}
    </div>
  );
};
