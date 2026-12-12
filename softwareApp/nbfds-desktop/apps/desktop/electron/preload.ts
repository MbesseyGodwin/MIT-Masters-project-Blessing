import { contextBridge, ipcRenderer } from "electron";
import type { AlertStatus, TransactionInput } from "@nbfds/shared";

const nbfdsApi = {
  getSystemInfo: () => ipcRenderer.invoke("system:info"),
  login: (username: string, password: string) => ipcRenderer.invoke("auth:login", { username, password }),
  getDashboardAnalytics: () => ipcRenderer.invoke("analytics:dashboard"),
  scoreTransaction: (input: TransactionInput, actor: string, role: string, simulateMlFailure = false) =>
    ipcRenderer.invoke("txn:score", { input, actor, role, simulateMlFailure }),
  listTransactions: (limit = 100) => ipcRenderer.invoke("txn:list", limit),
  deleteTransactions: (transactionIds: string[], actor: string, role: string) =>
    ipcRenderer.invoke("txn:delete", { transactionIds, actor, role }),
  clearAllTransactions: (actor: string, role: string) =>
    ipcRenderer.invoke("txn:clearAll", { actor, role }),
  simulateOne: (fraudRate = 0.2, actor = "STREAM_SIMULATOR", role = "SYSTEM") =>
    ipcRenderer.invoke("txn:simulateOne", { fraudRate, actor, role }),
  batchScore: (fileName: string, records: TransactionInput[], actor: string) =>
    ipcRenderer.invoke("txn:batchScore", { fileName, records, actor }),
  listBatchJobs: () => ipcRenderer.invoke("batch:list"),
  triggerTelcoSimSwap: (identifier: string, telco: string, actor: string) =>
    ipcRenderer.invoke("telco:simSwap", { identifier, telco, actor }),
  listAlerts: (status?: string) => ipcRenderer.invoke("alerts:list", status),
  resolveAlert: (
    alertId: number,
    status: AlertStatus,
    notes: string,
    actor: string,
    role: string,
    addBvnToWatchlist = false
  ) => ipcRenderer.invoke("alerts:resolve", { alertId, status, notes, actor, role, addBvnToWatchlist }),
  listWatchlist: () => ipcRenderer.invoke("watchlist:list"),
  addWatchlist: (
    bvn: string,
    reason: string,
    source: string,
    actor: string,
    role: string,
    expiryHours: number | null
  ) => ipcRenderer.invoke("watchlist:add", { bvn, reason, source, actor, role, expiryHours }),
  toggleWatchlist: (id: number, isActive: boolean, actor: string, role: string) =>
    ipcRenderer.invoke("watchlist:toggle", { id, isActive, actor, role }),
  listRules: () => ipcRenderer.invoke("rules:list"),
  updateRule: (
    ruleKey: string,
    updates: { enabled?: boolean; params?: Record<string, number | string | boolean> },
    actor: string,
    role: string
  ) => ipcRenderer.invoke("rules:update", { ruleKey, ...updates, actor, role }),
  listAuditLogs: (limit = 250, eventType?: string) => ipcRenderer.invoke("audit:list", { limit, eventType }),
  listChangeLog: () => ipcRenderer.invoke("changelog:list"),
  getMlLearningStatus: () => ipcRenderer.invoke("ml:status"),
  teachModel: (
    transactionId: string,
    label: 0 | 1,
    source: string,
    actor: string,
    role: string,
    notes: string
  ) => ipcRenderer.invoke("ml:teach", { transactionId, label, source, actor, role, notes }),
  resetMlLearning: (actor: string, role: string) => ipcRenderer.invoke("ml:reset", { actor, role }),
  addChangeLog: (entry: {
    version: string;
    release_date: string;
    category: "FEATURE" | "SECURITY" | "COMPLIANCE" | "ML_ENGINE" | "SCHEMA";
    title: string;
    description: string;
  }) => ipcRenderer.invoke("changelog:add", entry),
  exportFile: (defaultName: string, content: string) =>
    ipcRenderer.invoke("file:export", { defaultName, content }),
};

contextBridge.exposeInMainWorld("nbfds", nbfdsApi);

export type NbfdsBridge = typeof nbfdsApi;
