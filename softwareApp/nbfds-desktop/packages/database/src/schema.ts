export const SCHEMA_SQL = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  transaction_id TEXT NOT NULL UNIQUE,
  account_token TEXT NOT NULL,
  bvn_token TEXT NOT NULL,
  kyc_tier INTEGER NOT NULL,
  channel TEXT NOT NULL,
  amount_ngn REAL NOT NULL,
  balance_depletion_ratio REAL NOT NULL,
  destination_bank_name TEXT NOT NULL,
  location_state TEXT NOT NULL,
  decision TEXT NOT NULL,
  risk_score REAL NOT NULL,
  confidence_level TEXT NOT NULL,
  triggered_by TEXT NOT NULL,
  rule_triggered TEXT,
  primary_reason TEXT NOT NULL,
  explanations_json TEXT NOT NULL,
  attributions_json TEXT NOT NULL,
  features_json TEXT NOT NULL,
  ml_breakdown_json TEXT,
  pipeline_trace_json TEXT NOT NULL,
  action_recommended TEXT NOT NULL,
  latency_ms REAL NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_txn_created ON transactions(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_txn_decision ON transactions(decision);
CREATE INDEX IF NOT EXISTS idx_txn_channel ON transactions(channel);

CREATE TABLE IF NOT EXISTS alerts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  transaction_id TEXT NOT NULL UNIQUE,
  account_token TEXT NOT NULL,
  bvn_token TEXT NOT NULL,
  channel TEXT NOT NULL,
  amount_ngn REAL NOT NULL,
  risk_score REAL NOT NULL,
  decision TEXT NOT NULL,
  triggered_by TEXT NOT NULL,
  primary_reason TEXT NOT NULL,
  explanations_json TEXT NOT NULL,
  attributions_json TEXT NOT NULL,
  features_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN',
  assigned_to TEXT,
  notes TEXT,
  created_at TEXT NOT NULL,
  resolved_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_alerts_status ON alerts(status);
CREATE INDEX IF NOT EXISTS idx_alerts_created ON alerts(created_at DESC);

CREATE TABLE IF NOT EXISTS bvn_watchlist (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  bvn_token TEXT NOT NULL UNIQUE,
  bvn_masked TEXT NOT NULL,
  reason TEXT NOT NULL,
  source TEXT NOT NULL,
  added_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT,
  is_active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS rule_configs (
  rule_key TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  mandate TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  action TEXT NOT NULL,
  params_json TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_type TEXT NOT NULL,
  actor TEXT NOT NULL,
  role TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  summary TEXT NOT NULL,
  before_json TEXT,
  after_json TEXT,
  details_json TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_type ON audit_logs(event_type);

CREATE TABLE IF NOT EXISTS system_changelog (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  version TEXT NOT NULL,
  release_date TEXT NOT NULL,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS batch_jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  file_name TEXT NOT NULL,
  total_records INTEGER NOT NULL,
  approved_count INTEGER NOT NULL,
  challenge_count INTEGER NOT NULL,
  declined_count INTEGER NOT NULL,
  avg_latency_ms REAL NOT NULL,
  metrics_json TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ml_learning_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  generation INTEGER NOT NULL DEFAULT 0,
  samples_learned INTEGER NOT NULL DEFAULT 0,
  confirmed_fraud_learned INTEGER NOT NULL DEFAULT 0,
  false_positive_learned INTEGER NOT NULL DEFAULT 0,
  learning_rate REAL NOT NULL DEFAULT 0.18,
  bias REAL NOT NULL DEFAULT 0,
  weights_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ml_feedback_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  transaction_id TEXT NOT NULL,
  label INTEGER NOT NULL,
  source TEXT NOT NULL,
  prior_probability REAL NOT NULL,
  updated_probability REAL NOT NULL,
  generation INTEGER NOT NULL,
  actor TEXT NOT NULL,
  notes TEXT NOT NULL,
  created_at TEXT NOT NULL
);
`;
