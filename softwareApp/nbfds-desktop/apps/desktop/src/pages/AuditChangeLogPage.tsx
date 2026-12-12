import React, { useEffect, useState } from "react";
import { Download, FileClock, History, Plus, ShieldCheck } from "lucide-react";
import type { AuditLogRecord, ChangeLogEntry } from "@nbfds/shared";
import { Button, Card, FormField, StatusPill, inputBaseClass } from "../components/ui/Primitives";
import { AppSelect } from "../components/ui/AppSelect";
import { DataTable, ColumnDef } from "../components/ui/DataTable";
import { AuditDiffViewer } from "../components/domain/NbfdsWidgets";
import { useModal } from "../context/ModalContext";
import type { LocalUser } from "../types/window";

export const AuditChangeLogPage: React.FC<{ user: LocalUser }> = ({ user }) => {
  const { showAlert, showCustom } = useModal();
  const [tab, setTab] = useState<"audit" | "changelog">("audit");
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [changelog, setChangelog] = useState<ChangeLogEntry[]>([]);
  const [eventFilter, setEventFilter] = useState("ALL");

  const loadAll = async () => {
    const [a, c] = await Promise.all([
      window.nbfds.listAuditLogs(250, eventFilter),
      window.nbfds.listChangeLog(),
    ]);
    setLogs(a);
    setChangelog(c);
  };

  useEffect(() => {
    loadAll();
  }, [eventFilter]);

  const exportAudit = async (format: "csv" | "json") => {
    const content =
      format === "json"
        ? JSON.stringify(logs, null, 2)
        : [
            "id,event_type,actor,role,entity_type,entity_id,summary,created_at",
            ...logs.map(
              (l) =>
                `${l.id},${l.event_type},${l.actor},${l.role},${l.entity_type},${l.entity_id},"${l.summary.replace(
                  /"/g,
                  '""'
                )}",${l.created_at}`
            ),
          ].join("\n");

    const res = await window.nbfds.exportFile(`nbfds_ndpa_cbn_audit.${format}`, content);
    if (res.saved) {
      showAlert({
        title: "Compliance Audit Report Exported",
        message: `Exported ${logs.length} immutable audit records to ${res.filePath}.`,
        severity: "success",
      });
    }
  };

  const openAddChangelogModal = () => {
    const AddChangeForm: React.FC<{ close: () => void }> = ({ close }) => {
      const [version, setVersion] = useState("1.0.1");
      const [category, setCategory] = useState<ChangeLogEntry["category"]>("COMPLIANCE");
      const [title, setTitle] = useState("");
      const [description, setDescription] = useState("");

      return (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Version">
              <input className={inputBaseClass} value={version} onChange={(e) => setVersion(e.target.value)} />
            </FormField>
            <FormField label="Category">
              <AppSelect
                options={[
                  { value: "FEATURE", label: "FEATURE" },
                  { value: "COMPLIANCE", label: "COMPLIANCE" },
                  { value: "SECURITY", label: "SECURITY" },
                  { value: "ML_ENGINE", label: "ML_ENGINE" },
                  { value: "SCHEMA", label: "SCHEMA" },
                ]}
                value={category}
                onChange={(v) => setCategory(v as ChangeLogEntry["category"])}
                isSearchable={false}
              />
            </FormField>
          </div>
          <FormField label="Change Title">
            <input
              className={inputBaseClass}
              placeholder="e.g. Adjusted CBN Tier-1 Rule Threshold"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </FormField>
          <FormField label="Description">
            <textarea
              rows={3}
              className={inputBaseClass}
              placeholder="Describe what changed and why..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </FormField>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
            <Button variant="secondary" onClick={close}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={async () => {
                if (!title.trim() || !description.trim()) {
                  showAlert({ title: "Required Fields", message: "Please provide both title and description.", severity: "warning" });
                  return;
                }
                await window.nbfds.addChangeLog({
                  version: version.trim(),
                  release_date: new Date().toISOString().slice(0, 10),
                  category,
                  title: title.trim(),
                  description: description.trim(),
                });
                close();
                await loadAll();
                showAlert({ title: "Change-Log Recorded", message: `Added v${version} change entry under ${user.username}.`, severity: "success" });
              }}
            >
              Save Change Entry
            </Button>
          </div>
        </div>
      );
    };

    showCustom({
      title: "Record System Change-Log Entry",
      subtitle: "Document operational policy, rule, or model release updates",
      severity: "info",
      maxWidth: "520px",
      content: (close) => <AddChangeForm close={close} />,
    });
  };

  const inspectAuditLog = (log: AuditLogRecord) => {
    showCustom({
      title: `Audit Record #${log.id} — ${log.event_type}`,
      subtitle: `${log.actor} (${log.role}) • ${new Date(log.created_at).toLocaleString()}`,
      severity: "info",
      maxWidth: "740px",
      content: () => (
        <div className="space-y-4">
          <div className="rounded-lg bg-slate-950 border border-slate-800 p-3 text-xs text-slate-200">
            <strong>Summary:</strong> {log.summary}
          </div>
          {(log.before_json || log.after_json) && (
            <AuditDiffViewer beforeJson={log.before_json} afterJson={log.after_json} />
          )}
          {log.details_json && (
            <div className="rounded-lg bg-slate-950 border border-slate-800 p-3">
              <div className="text-[11px] font-semibold text-slate-400 mb-1">Structured Forensic Details</div>
              <pre className="text-[11px] font-mono text-slate-300 whitespace-pre-wrap break-all">
                {JSON.stringify(JSON.parse(log.details_json), null, 2)}
              </pre>
            </div>
          )}
        </div>
      ),
    });
  };

  const auditColumns: ColumnDef<AuditLogRecord>[] = [
    { key: "id", header: "ID", render: (l) => <span className="font-mono text-slate-400">#{l.id}</span> },
    {
      key: "event",
      header: "Event Type",
      render: (l) => (
        <StatusPill
          label={l.event_type}
          tone={
            l.event_type.includes("DECLINE") || l.event_type.includes("WATCHLIST")
              ? "red"
              : l.event_type.includes("RULE") || l.event_type.includes("CHALLENGE")
              ? "amber"
              : "blue"
          }
        />
      ),
    },
    { key: "actor", header: "Actor", render: (l) => <span className="text-slate-200">{l.actor}</span> },
    { key: "entity", header: "Entity ID", render: (l) => <span className="font-mono text-[11px] text-slate-400">{l.entity_id}</span> },
    { key: "summary", header: "Summary", render: (l) => <span className="text-slate-300">{l.summary}</span> },
    { key: "time", header: "Timestamp", render: (l) => <span className="text-[11px] text-slate-400">{new Date(l.created_at).toLocaleString()}</span> },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white tracking-tight">Audit Trail &amp; System Change-Log</h1>
          <p className="text-xs text-slate-400">
            Immutable NDPA 2023 Sec. 37/39 &amp; Cybercrimes Act forensic log with before/after configuration diffs and release history
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" icon={<Download className="w-3.5 h-3.5" />} onClick={() => exportAudit("csv")}>
            Export CSV
          </Button>
          <Button variant="secondary" icon={<Download className="w-3.5 h-3.5" />} onClick={() => exportAudit("json")}>
            Export JSON
          </Button>
          <Button variant="primary" icon={<Plus className="w-3.5 h-3.5" />} onClick={openAddChangelogModal}>
            Log Release Change
          </Button>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setTab("audit")}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold ${
            tab === "audit" ? "bg-blue-600 text-white" : "bg-slate-900 border border-slate-800 text-slate-400"
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          Audit Trail ({logs.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("changelog")}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold ${
            tab === "changelog" ? "bg-blue-600 text-white" : "bg-slate-900 border border-slate-800 text-slate-400"
          }`}
        >
          <History className="w-3.5 h-3.5" />
          System Change-Log ({changelog.length})
        </button>
      </div>

      {tab === "audit" ? (
        <Card
          title="Immutable Compliance Audit Trail"
          subtitle="Click any row to inspect structured forensic JSON or before → after rule diffs"
          icon={<FileClock className="w-4 h-4" />}
          action={
            <div className="w-56">
              <AppSelect
                options={[
                  { value: "ALL", label: "All Events" },
                  { value: "TXN_DECLINE", label: "TXN_DECLINE" },
                  { value: "TXN_STEP_UP_CHALLENGE", label: "TXN_STEP_UP_CHALLENGE" },
                  { value: "RULE_CONFIG_UPDATED", label: "RULE_CONFIG_UPDATED" },
                  { value: "WATCHLIST_ADDED", label: "WATCHLIST_ADDED" },
                  { value: "ALERT_TRIAGE_UPDATE", label: "ALERT_TRIAGE_UPDATE" },
                  { value: "TELCO_SIM_SWAP_WEBHOOK", label: "TELCO_SIM_SWAP_WEBHOOK" },
                ]}
                value={eventFilter}
                onChange={setEventFilter}
                isSearchable={false}
              />
            </div>
          }
        >
          <DataTable
            rows={logs}
            columns={auditColumns}
            rowKey={(l) => l.id}
            searchPlaceholder="Search actor, entity ID, or summary..."
            searchPredicate={(l, q) =>
              l.event_type.toLowerCase().includes(q) ||
              l.actor.toLowerCase().includes(q) ||
              l.entity_id.toLowerCase().includes(q) ||
              l.summary.toLowerCase().includes(q)
            }
            onRowClick={inspectAuditLog}
          />
        </Card>
      ) : (
        <Card title="Versioned System & Schema Change-Log" subtitle="Tracks offline desktop releases, ML model updates, and schema migrations">
          <DataTable
            rows={changelog}
            columns={[
              { key: "ver", header: "Version", render: (c) => <StatusPill label={`v${c.version}`} tone="blue" /> },
              { key: "cat", header: "Category", render: (c) => <StatusPill label={c.category} tone="purple" /> },
              { key: "title", header: "Title", render: (c) => <span className="font-semibold text-white">{c.title}</span> },
              { key: "desc", header: "Description", render: (c) => <span className="text-slate-300">{c.description}</span> },
              { key: "date", header: "Release Date", render: (c) => <span className="font-mono text-slate-400">{c.release_date}</span> },
            ]}
            rowKey={(c) => c.id}
            searchPlaceholder="Search change-log entries..."
            searchPredicate={(c, q) =>
              c.version.toLowerCase().includes(q) ||
              c.category.toLowerCase().includes(q) ||
              c.title.toLowerCase().includes(q) ||
              c.description.toLowerCase().includes(q)
            }
          />
        </Card>
      )}
    </div>
  );
};
