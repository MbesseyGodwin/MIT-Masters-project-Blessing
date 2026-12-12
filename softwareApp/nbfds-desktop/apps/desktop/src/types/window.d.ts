import type {
  AlertRecord,
  AlertStatus,
  AuditLogRecord,
  ChangeLogEntry,
  DashboardAnalytics,
  FraudScoringResult,
  MlFeedbackRecord,
  OnlineLearningState,
  RuleConfigRecord,
  TransactionInput,
  UserRole,
  WatchlistRecord,
} from "@nbfds/shared";

export interface SystemInfo {
  version: string;
  platform: string;
  arch: string;
  offlineMode: boolean;
  dbPath: string;
  apiUrl: string;
  engineReady: boolean;
  modelMetadata: {
    model_name: string;
    version: string;
    tree_count: number;
    feature_count: number;
  } | null;
}

export interface LocalUser {
  id: number;
  username: string;
  full_name: string;
  role: UserRole;
}

export interface NbfdsWindowApi {
  getSystemInfo: () => Promise<SystemInfo>;
  login: (username: string, password: string) => Promise<LocalUser | null>;
  getDashboardAnalytics: () => Promise<DashboardAnalytics>;
  scoreTransaction: (
    input: TransactionInput,
    actor: string,
    role: string,
    simulateMlFailure?: boolean
  ) => Promise<FraudScoringResult>;
  listTransactions: (limit?: number) => Promise<Array<Record<string, unknown>>>;
  deleteTransactions: (transactionIds: string[], actor: string, role: string) => Promise<number>;
  clearAllTransactions: (actor: string, role: string) => Promise<number>;
  simulateOne: (
    fraudRate?: number,
    actor?: string,
    role?: string
  ) => Promise<{ input: TransactionInput; result: FraudScoringResult }>;
  batchScore: (
    fileName: string,
    records: TransactionInput[],
    actor: string
  ) => Promise<{
    job: Record<string, unknown>;
    results: Array<Record<string, unknown>>;
  }>;
  listBatchJobs: () => Promise<Array<Record<string, unknown>>>;
  triggerTelcoSimSwap: (
    identifier: string,
    telco: string,
    actor: string
  ) => Promise<{ token: string; expiresAt: string }>;
  listAlerts: (status?: string) => Promise<AlertRecord[]>;
  resolveAlert: (
    alertId: number,
    status: AlertStatus,
    notes: string,
    actor: string,
    role: string,
    addBvnToWatchlist?: boolean
  ) => Promise<AlertRecord | null>;
  listWatchlist: () => Promise<WatchlistRecord[]>;
  addWatchlist: (
    bvn: string,
    reason: string,
    source: string,
    actor: string,
    role: string,
    expiryHours: number | null
  ) => Promise<WatchlistRecord>;
  toggleWatchlist: (
    id: number,
    isActive: boolean,
    actor: string,
    role: string
  ) => Promise<WatchlistRecord | null>;
  listRules: () => Promise<RuleConfigRecord[]>;
  updateRule: (
    ruleKey: string,
    updates: { enabled?: boolean; params?: Record<string, number | string | boolean> },
    actor: string,
    role: string
  ) => Promise<RuleConfigRecord | null>;
  listAuditLogs: (limit?: number, eventType?: string) => Promise<AuditLogRecord[]>;
  listChangeLog: () => Promise<ChangeLogEntry[]>;
  getMlLearningStatus: () => Promise<{ state: OnlineLearningState; history: MlFeedbackRecord[] }>;
  teachModel: (
    transactionId: string,
    label: 0 | 1,
    source: string,
    actor: string,
    role: string,
    notes: string
  ) => Promise<{ priorProbability: number; updatedProbability: number; state: OnlineLearningState } | null>;
  resetMlLearning: (actor: string, role: string) => Promise<OnlineLearningState>;
  addChangeLog: (entry: {
    version: string;
    release_date: string;
    category: "FEATURE" | "SECURITY" | "COMPLIANCE" | "ML_ENGINE" | "SCHEMA";
    title: string;
    description: string;
  }) => Promise<ChangeLogEntry>;
  exportFile: (defaultName: string, content: string) => Promise<{ saved: boolean; filePath?: string }>;
}

declare global {
  interface Window {
    nbfds: NbfdsWindowApi;
  }
}
