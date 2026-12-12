import crypto from "crypto";
import {
  AlertRecord,
  AlertStatus,
  AuditLogRecord,
  ChangeLogEntry,
  DashboardAnalytics,
  FraudScoringResult,
  MlFeedbackRecord,
  OnlineLearningState,
  RuleConfigRecord,
  SCENARIO_PRESETS,
  TransactionInput,
  UserRole,
  WatchlistRecord,
} from "@nbfds/shared";
import {
  DEFAULT_BVN_WATCHLIST_RAW,
  DEFAULT_RULE_CONFIGS,
  EngineRuntimeConfig,
  HybridFraudEngine,
  generateSyntheticTransaction,
  maskIdentifier,
  tokenizeIdentifier,
} from "@nbfds/engine";
import { SCHEMA_SQL } from "./schema";
import { SqliteAdapter } from "./sqliteAdapter";

function hashPassword(password: string): string {
  return crypto.createHash("sha256").update(`NBFDS_SALT::${password}`).digest("hex");
}

export interface LocalUser {
  id: number;
  username: string;
  full_name: string;
  role: UserRole;
}

export class NbfdsDatabase {
  public readonly db: SqliteAdapter;
  public readonly dbPath: string;
  public readonly engine: HybridFraudEngine;

  private constructor(db: SqliteAdapter, dbPath: string, engine?: HybridFraudEngine) {
    this.db = db;
    this.dbPath = dbPath;
    this.engine = engine ?? new HybridFraudEngine();
    this.initialize();
  }

  public static async create(dbPath: string, engine?: HybridFraudEngine): Promise<NbfdsDatabase> {
    const adapter = await SqliteAdapter.open(dbPath);
    return new NbfdsDatabase(adapter, dbPath, engine);
  }

  private initialize(): void {
    this.db.exec(SCHEMA_SQL);
    // Safe migration for existing SQLite databases created before ml_breakdown_json existed
    try {
      this.db.exec("ALTER TABLE transactions ADD COLUMN ml_breakdown_json TEXT;");
    } catch {
      // Column already exists
    }
    this.loadPersistedMlState();
    this.seedDefaults();
  }

  private loadPersistedMlState(): void {
    const row = this.db.prepare("SELECT * FROM ml_learning_state WHERE id = 1").get();
    if (row) {
      this.engine.loadOnlineLearningState({
        generation: Number(row.generation),
        samples_learned: Number(row.samples_learned),
        confirmed_fraud_learned: Number(row.confirmed_fraud_learned),
        false_positive_learned: Number(row.false_positive_learned),
        learning_rate: Number(row.learning_rate),
        bias: Number(row.bias),
        weights: JSON.parse(String(row.weights_json)),
        updated_at: String(row.updated_at),
      });
    } else {
      const init = this.engine.getOnlineLearningState();
      this.persistMlState(init);
    }
  }

  private persistMlState(state: OnlineLearningState): void {
    this.db
      .prepare(`
        INSERT INTO ml_learning_state (
          id, generation, samples_learned, confirmed_fraud_learned,
          false_positive_learned, learning_rate, bias, weights_json, updated_at
        ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          generation = excluded.generation,
          samples_learned = excluded.samples_learned,
          confirmed_fraud_learned = excluded.confirmed_fraud_learned,
          false_positive_learned = excluded.false_positive_learned,
          learning_rate = excluded.learning_rate,
          bias = excluded.bias,
          weights_json = excluded.weights_json,
          updated_at = excluded.updated_at
      `)
      .run(
        state.generation,
        state.samples_learned,
        state.confirmed_fraud_learned,
        state.false_positive_learned,
        state.learning_rate,
        state.bias,
        JSON.stringify(state.weights),
        state.updated_at
      );
  }

  public getMlLearningStatus(): {
    state: OnlineLearningState;
    history: MlFeedbackRecord[];
  } {
    const history = this.db
      .prepare("SELECT * FROM ml_feedback_history ORDER BY id DESC LIMIT 100")
      .all() as unknown as MlFeedbackRecord[];
    return {
      state: this.engine.getOnlineLearningState(),
      history,
    };
  }

  public teachModelFromTransaction(
    transactionId: string,
    trueLabel: 0 | 1,
    source: string,
    actor: string,
    role: string,
    notes: string
  ) {
    const row = this.db
      .prepare("SELECT features_json FROM transactions WHERE transaction_id = ?")
      .get(transactionId);
    if (!row) return null;
    const rawFeatures = JSON.parse(String(row.features_json)) as Record<string, number>;
    const learned = this.engine.learnFromTransactionFeatures(rawFeatures, trueLabel);
    this.persistMlState(learned.state);

    const now = new Date().toISOString();
    this.db
      .prepare(`
        INSERT INTO ml_feedback_history (
          transaction_id, label, source, prior_probability, updated_probability,
          generation, actor, notes, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        transactionId,
        trueLabel,
        source,
        learned.priorProbability,
        learned.updatedProbability,
        learned.state.generation,
        actor,
        notes,
        now
      );

    this.logAudit({
      event_type: "ML_SELF_LEARNING_UPDATE",
      actor,
      role,
      entity_type: "ML_MODEL",
      entity_id: `GEN_${learned.state.generation}`,
      summary: `Online ML learned from ${transactionId} as ${trueLabel === 1 ? "FRAUD" : "LEGITIMATE"} (prob ${(learned.priorProbability * 100).toFixed(1)}% → ${(learned.updatedProbability * 100).toFixed(1)}%, Gen #${learned.state.generation})`,
      details: {
        transaction_id: transactionId,
        label: trueLabel,
        prior_probability: learned.priorProbability,
        updated_probability: learned.updatedProbability,
        generation: learned.state.generation,
      },
    });

    return learned;
  }

  public resetMlLearning(actor: string, role: string): OnlineLearningState {
    const resetState = this.engine.resetOnlineLearning();
    this.persistMlState(resetState);
    this.db.prepare("DELETE FROM ml_feedback_history").run();
    this.logAudit({
      event_type: "ML_SELF_LEARNING_RESET",
      actor,
      role,
      entity_type: "ML_MODEL",
      entity_id: "GEN_0",
      summary: "Reset online self-learning residual weights back to base 100-tree HistGradientBoosting model.",
    });
    return resetState;
  }

  private seedDefaults(): void {
    const now = new Date().toISOString();

    // 1. Seed default offline accounts (Fraud Analyst & Risk/Compliance Officer)
    const userCount = (this.db.prepare("SELECT COUNT(*) as c FROM users").get() as { c: number }).c;
    if (userCount === 0) {
      const insertUser = this.db.prepare(
        "INSERT INTO users (username, full_name, role, password_hash, created_at) VALUES (?, ?, ?, ?, ?)"
      );
      insertUser.run("analyst", "Blessing Nnabuife (Fraud Analyst)", "FRAUD_ANALYST", hashPassword("analyst123"), now);
      insertUser.run(
        "compliance",
        "Chinedu Okafor (Risk & Compliance Officer)",
        "RISK_COMPLIANCE",
        hashPassword("compliance123"),
        now
      );
    }

    // 2. Seed / ensure all Layer 1 Rules & Criteria exist
    const insertRule = this.db.prepare(`
      INSERT OR IGNORE INTO rule_configs (rule_key, name, description, mandate, enabled, action, params_json, updated_by, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const r of DEFAULT_RULE_CONFIGS) {
      insertRule.run(
        r.rule_key,
        r.name,
        r.description,
        r.mandate,
        r.enabled ? 1 : 0,
        r.action,
        JSON.stringify(r.params),
        r.updated_by,
        now
      );
    }

    // 3. Seed CBN March 2026 Temporary BVN Watchlist
    const watchCount = (this.db.prepare("SELECT COUNT(*) as c FROM bvn_watchlist").get() as { c: number }).c;
    if (watchCount === 0) {
      const insertW = this.db.prepare(`
        INSERT INTO bvn_watchlist (bvn_token, bvn_masked, reason, source, added_by, created_at, expires_at, is_active)
        VALUES (?, ?, ?, ?, ?, ?, ?, 1)
      `);
      const expires24h = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
      DEFAULT_BVN_WATCHLIST_RAW.forEach((rawBvn, idx) => {
        insertW.run(
          tokenizeIdentifier(rawBvn),
          maskIdentifier(rawBvn),
          idx === 3
            ? "CBN March 2026 Temporary Watchlist — Suspected Mule Syndicate Account"
            : "NIBSS Interbank Fraud Desk Escalation (24-Hr Temporary Hold)",
          "CBN_NIBSS_CIRCULAR_2026",
          "SYSTEM_SEED",
          now,
          expires24h
        );
      });
    }

    // 4. Seed System Change-Log
    const clCount = (this.db.prepare("SELECT COUNT(*) as c FROM system_changelog").get() as { c: number }).c;
    if (clCount === 0) {
      const insertCl = this.db.prepare(`
        INSERT INTO system_changelog (version, release_date, category, title, description, applied_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `);
      const initialEntries: Array<[string, string, string, string, string]> = [
        [
          "1.0.0",
          "2026-11-29",
          "ML_ENGINE",
          "Offline 100-Tree HistGradientBoosting Inference Engine",
          "Exported trained scikit-learn HistGradientBoostingClassifier & StandardScaler to pure-TypeScript artifact (0.9874 ROC-AUC, 0.9412 PR-AUC, <5ms scoring, zero Python runtime required).",
        ],
        [
          "1.0.0",
          "2026-11-29",
          "COMPLIANCE",
          "CBN March 2026 Watchlist & NDPA 2023 Sec. 37/39 Engine",
          "Implemented 5 Layer-1 statutory rules, 24-hour Temporary BVN Watchlist, SHA-256 HMAC PII tokenization, and plain-language local SHAP attribution.",
        ],
        [
          "1.0.0",
          "2026-11-29",
          "SCHEMA",
          "Embedded SQLite Zero-Config Auto-Setup",
          "Provisioned WAL-mode SQLite database with automatic schema creation, immutable audit_logs, alerts triage queue, rule_configs diffing, and batch_jobs history.",
        ],
        [
          "1.0.0",
          "2026-11-29",
          "FEATURE",
          "Full-Stack Desktop SOC UI & Embedded Fastify REST API",
          "Delivered modal-driven React + Tailwind + Lucide desktop workspace alongside embedded localhost REST endpoints (/health, /api/v1/score_transaction).",
        ],
      ];
      for (const [ver, date, cat, title, desc] of initialEntries) {
        insertCl.run(ver, date, cat, title, desc, now);
      }
    }

    // 5. Seed initial sample transactions on fresh install so dashboard is immediately rich
    const txnCount = (this.db.prepare("SELECT COUNT(*) as c FROM transactions").get() as { c: number }).c;
    if (txnCount === 0) {
      // Score key presets + 18 calibrated legitimate/mixed transactions
      for (const preset of SCENARIO_PRESETS.slice(0, 6)) {
        this.scoreAndPersistTransaction(
          {
            ...preset.payload,
            transaction_id: `TXN_SEED_${preset.id.toUpperCase().replace(/-/g, "_")}`,
          },
          "SYSTEM_SEED",
          "SYSTEM"
        );
      }
      for (let i = 0; i < 18; i++) {
        const sim = generateSyntheticTransaction(0.12);
        this.scoreAndPersistTransaction(sim, "SYSTEM_SEED", "SYSTEM");
      }
      this.logAudit({
        event_type: "SYSTEM_BOOTSTRAP",
        actor: "SYSTEM",
        role: "SYSTEM",
        entity_type: "DATABASE",
        entity_id: "nbfds.db",
        summary: "Automatic first-launch SQLite initialization and seed completed (zero manual setup).",
        details: { dbPath: this.dbPath, seededTransactions: 24 },
      });
    }
  }

  public authenticateUser(username: string, password: string): LocalUser | null {
    const row = this.db
      .prepare("SELECT id, username, full_name, role, password_hash FROM users WHERE username = ?")
      .get(username.trim().toLowerCase()) as
      | (LocalUser & { password_hash: string })
      | undefined;
    if (!row) return null;
    if (row.password_hash !== hashPassword(password)) return null;
    return { id: row.id, username: row.username, full_name: row.full_name, role: row.role };
  }

  public getRuntimeConfig(): EngineRuntimeConfig {
    const rulesList = this.listRuleConfigs();
    const rulesMap: Record<string, RuleConfigRecord> = {};
    for (const r of rulesList) rulesMap[r.rule_key] = r;

    const triage = rulesMap["TRIAGE_THRESHOLDS"];
    const challengeThreshold = Number(triage?.params?.challenge_threshold ?? 0.35);
    const declineThreshold = Number(triage?.params?.decline_threshold ?? 0.7);

    const nowIso = new Date().toISOString();
    const activeWatch = this.db
      .prepare("SELECT bvn_token FROM bvn_watchlist WHERE is_active = 1 AND (expires_at IS NULL OR expires_at > ?)")
      .all(nowIso) as Array<{ bvn_token: string }>;

    return {
      rules: rulesMap,
      activeWatchlistTokens: new Set(activeWatch.map((w) => w.bvn_token)),
      challengeThreshold,
      declineThreshold,
    };
  }

  public scoreAndPersistTransaction(
    input: TransactionInput,
    actor = "API_CLIENT",
    role = "SYSTEM",
    simulateMlFailure = false
  ): FraudScoringResult {
    const runtimeConfig = this.getRuntimeConfig();
    const result = this.engine.processTransaction(input, {
      ...runtimeConfig,
      simulateMlFailure,
    });

    const balanceBefore = Math.max(Number(input.account_balance_before ?? 0), 0);
    const depletion =
      input.balance_depletion_ratio ?? Number((input.amount_ngn / (balanceBefore + 1e-5)).toFixed(4));

    const insertTxn = this.db.prepare(`
      INSERT OR REPLACE INTO transactions (
        transaction_id, account_token, bvn_token, kyc_tier, channel, amount_ngn,
        balance_depletion_ratio, destination_bank_name, location_state, decision,
        risk_score, confidence_level, triggered_by, rule_triggered, primary_reason,
        explanations_json, attributions_json, features_json, ml_breakdown_json, pipeline_trace_json,
        action_recommended, latency_ms, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insertTxn.run(
      result.transaction_id,
      result.account_token,
      result.bvn_token,
      input.kyc_tier ?? 2,
      input.channel,
      input.amount_ngn,
      depletion,
      input.destination_bank_name ?? "Unknown",
      input.location_state ?? "Lagos",
      result.decision,
      result.risk_score,
      result.confidence_level,
      result.triggered_by,
      result.rule_triggered,
      result.primary_reason,
      JSON.stringify(result.explanations),
      JSON.stringify(result.attributions),
      JSON.stringify(result.features),
      JSON.stringify(result.ml_breakdown),
      JSON.stringify(result.pipeline_trace),
      result.action_recommended,
      result.latency_ms,
      result.timestamp
    );

    if (result.decision === "DECLINE" || result.decision === "STEP_UP_CHALLENGE") {
      this.db
        .prepare(`
          INSERT OR REPLACE INTO alerts (
            transaction_id, account_token, bvn_token, channel, amount_ngn, risk_score,
            decision, triggered_by, primary_reason, explanations_json, attributions_json,
            features_json, status, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', ?)
        `)
        .run(
          result.transaction_id,
          result.account_token,
          result.bvn_token,
          input.channel,
          input.amount_ngn,
          result.risk_score,
          result.decision,
          result.triggered_by,
          result.primary_reason,
          JSON.stringify(result.explanations),
          JSON.stringify(result.attributions),
          JSON.stringify(result.features),
          result.timestamp
        );
    }

    if (actor !== "SYSTEM_SEED") {
      this.logAudit({
        event_type: `TXN_${result.decision}`,
        actor,
        role,
        entity_type: "TRANSACTION",
        entity_id: result.transaction_id,
        summary: `${result.decision} (${result.risk_score.toFixed(4)}) on ${input.channel} ₦${input.amount_ngn.toLocaleString()} — ${result.primary_reason}`,
        details: {
          channel: input.channel,
          amount_ngn: input.amount_ngn,
          risk_score: result.risk_score,
          latency_ms: result.latency_ms,
          triggered_by: result.triggered_by,
          explanations: result.explanations,
        },
      });
    }

    return result;
  }

  public listTransactions(limit = 100) {
    const rows = this.db
      .prepare("SELECT * FROM transactions ORDER BY created_at DESC LIMIT ?")
      .all(limit) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      ...r,
      explanations: JSON.parse(String(r.explanations_json)),
      attributions: JSON.parse(String(r.attributions_json)),
      features: JSON.parse(String(r.features_json)),
      ml_breakdown: r.ml_breakdown_json ? JSON.parse(String(r.ml_breakdown_json)) : null,
      pipeline_trace: JSON.parse(String(r.pipeline_trace_json)),
    }));
  }

  public deleteTransactions(transactionIds: string[], actor: string, role: string): number {
    if (!transactionIds.length) return 0;
    const placeholders = transactionIds.map(() => "?").join(",");
    this.db.prepare(`DELETE FROM alerts WHERE transaction_id IN (${placeholders})`).run(...transactionIds);
    this.db.prepare(`DELETE FROM transactions WHERE transaction_id IN (${placeholders})`).run(...transactionIds);
    this.db.saveToDisk();

    this.logAudit({
      event_type: "TRANSACTIONS_CLEARED",
      actor,
      role,
      entity_type: "TRANSACTION",
      entity_id: `BATCH_${transactionIds.length}`,
      summary: `Cleared ${transactionIds.length} selected transaction(s) and linked alerts from local ledger`,
      details: { transaction_ids: transactionIds },
    });
    return transactionIds.length;
  }

  public clearAllTransactions(actor: string, role: string): number {
    const count = (this.db.prepare("SELECT COUNT(*) as c FROM transactions").get() as { c: number }).c;
    this.db.prepare("DELETE FROM alerts").run();
    this.db.prepare("DELETE FROM transactions").run();
    this.db.saveToDisk();

    this.logAudit({
      event_type: "TRANSACTIONS_CLEARED",
      actor,
      role,
      entity_type: "TRANSACTION",
      entity_id: "ALL",
      summary: `Cleared all ${count} transactions and linked alerts from local ledger`,
      details: { cleared_count: count },
    });
    return count;
  }

  public listAlerts(statusFilter?: string): AlertRecord[] {
    const rows = statusFilter && statusFilter !== "ALL"
      ? (this.db
          .prepare("SELECT * FROM alerts WHERE status = ? ORDER BY created_at DESC LIMIT 200")
          .all(statusFilter) as Array<Record<string, unknown>>)
      : (this.db
          .prepare("SELECT * FROM alerts ORDER BY created_at DESC LIMIT 200")
          .all() as Array<Record<string, unknown>>);

    return rows.map((r) => ({
      id: Number(r.id),
      transaction_id: String(r.transaction_id),
      account_token: String(r.account_token),
      bvn_token: String(r.bvn_token),
      channel: String(r.channel) as AlertRecord["channel"],
      amount_ngn: Number(r.amount_ngn),
      risk_score: Number(r.risk_score),
      decision: String(r.decision) as AlertRecord["decision"],
      triggered_by: String(r.triggered_by),
      primary_reason: String(r.primary_reason),
      explanations: JSON.parse(String(r.explanations_json)),
      attributions: JSON.parse(String(r.attributions_json)),
      features: JSON.parse(String(r.features_json)),
      status: String(r.status) as AlertStatus,
      assigned_to: r.assigned_to ? String(r.assigned_to) : null,
      notes: r.notes ? String(r.notes) : null,
      created_at: String(r.created_at),
      resolved_at: r.resolved_at ? String(r.resolved_at) : null,
    }));
  }

  public resolveAlert(
    alertId: number,
    status: AlertStatus,
    notes: string,
    actor: string,
    role: string,
    addBvnToWatchlist = false
  ): AlertRecord | null {
    const existing = this.db.prepare("SELECT * FROM alerts WHERE id = ?").get(alertId) as
      | Record<string, unknown>
      | undefined;
    if (!existing) return null;

    const now = new Date().toISOString();
    this.db
      .prepare("UPDATE alerts SET status = ?, assigned_to = ?, notes = ?, resolved_at = ? WHERE id = ?")
      .run(status, actor, notes, now, alertId);

    if (addBvnToWatchlist && existing.bvn_token) {
      this.addWatchlistEntry(
        String(existing.bvn_token),
        `Escalated from Alert #${alertId} (${existing.transaction_id}): ${notes || "Confirmed Fraud"}`,
        "FRAUD_ANALYST_ESCALATION",
        actor,
        role,
        24
      );
    }

    // Self-Learning Loop: automatically teach online ML model from analyst disposition
    if (status === "CONFIRMED_FRAUD" || status === "STEP_UP_FAILED") {
      this.teachModelFromTransaction(
        String(existing.transaction_id),
        1,
        `ALERT_${status}`,
        actor,
        role,
        notes || `Analyst resolved alert as ${status}`
      );
    } else if (status === "FALSE_POSITIVE" || status === "STEP_UP_VERIFIED") {
      this.teachModelFromTransaction(
        String(existing.transaction_id),
        0,
        `ALERT_${status}`,
        actor,
        role,
        notes || `Analyst resolved alert as ${status}`
      );
    }

    this.logAudit({
      event_type: "ALERT_TRIAGE_UPDATE",
      actor,
      role,
      entity_type: "ALERT",
      entity_id: String(existing.transaction_id),
      summary: `Alert #${alertId} marked as ${status}${addBvnToWatchlist ? " + BVN added to 24h CBN Watchlist" : ""}`,
      before: { status: existing.status, notes: existing.notes },
      after: { status, notes, addBvnToWatchlist },
    });

    return this.listAlerts().find((a) => a.id === alertId) ?? null;
  }

  public listWatchlist(): WatchlistRecord[] {
    const rows = this.db
      .prepare("SELECT * FROM bvn_watchlist ORDER BY created_at DESC")
      .all() as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: Number(r.id),
      bvn_token: String(r.bvn_token),
      bvn_masked: String(r.bvn_masked),
      reason: String(r.reason),
      source: String(r.source),
      added_by: String(r.added_by),
      created_at: String(r.created_at),
      expires_at: r.expires_at ? String(r.expires_at) : null,
      is_active: Number(r.is_active) === 1,
    }));
  }

  public addWatchlistEntry(
    rawOrTokenBvn: string,
    reason: string,
    source: string,
    actor: string,
    role: string,
    expiryHours: number | null = 24
  ): WatchlistRecord {
    const token = tokenizeIdentifier(rawOrTokenBvn);
    const masked = rawOrTokenBvn.startsWith("TOK_") ? `${rawOrTokenBvn.slice(0, 8)}****` : maskIdentifier(rawOrTokenBvn);
    const now = new Date().toISOString();
    const expiresAt = expiryHours ? new Date(Date.now() + expiryHours * 3600 * 1000).toISOString() : null;

    this.db
      .prepare(`
        INSERT INTO bvn_watchlist (bvn_token, bvn_masked, reason, source, added_by, created_at, expires_at, is_active)
        VALUES (?, ?, ?, ?, ?, ?, ?, 1)
        ON CONFLICT(bvn_token) DO UPDATE SET
          reason = excluded.reason,
          source = excluded.source,
          added_by = excluded.added_by,
          expires_at = excluded.expires_at,
          is_active = 1
      `)
      .run(token, masked, reason, source, actor, now, expiresAt);

    this.logAudit({
      event_type: "WATCHLIST_ADDED",
      actor,
      role,
      entity_type: "BVN_WATCHLIST",
      entity_id: token,
      summary: `Added ${masked} to CBN ${expiryHours ? `${expiryHours}h Temporary` : "Permanent"} Watchlist`,
      after: { bvn_token: token, reason, source, expires_at: expiresAt },
    });

    return this.listWatchlist().find((w) => w.bvn_token === token)!;
  }

  public toggleWatchlistEntry(id: number, isActive: boolean, actor: string, role: string): WatchlistRecord | null {
    const existing = this.db.prepare("SELECT * FROM bvn_watchlist WHERE id = ?").get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) return null;
    this.db.prepare("UPDATE bvn_watchlist SET is_active = ? WHERE id = ?").run(isActive ? 1 : 0, id);

    this.logAudit({
      event_type: "WATCHLIST_TOGGLED",
      actor,
      role,
      entity_type: "BVN_WATCHLIST",
      entity_id: String(existing.bvn_token),
      summary: `${isActive ? "Activated" : "Deactivated"} watchlist entry ${existing.bvn_masked}`,
      before: { is_active: Number(existing.is_active) === 1 },
      after: { is_active: isActive },
    });

    return this.listWatchlist().find((w) => w.id === id) ?? null;
  }

  public listRuleConfigs(): RuleConfigRecord[] {
    const rows = this.db.prepare("SELECT * FROM rule_configs ORDER BY rule_key ASC").all() as Array<
      Record<string, unknown>
    >;
    return rows.map((r) => ({
      rule_key: String(r.rule_key),
      name: String(r.name),
      description: String(r.description),
      mandate: String(r.mandate),
      enabled: Number(r.enabled) === 1,
      action: String(r.action) as RuleConfigRecord["action"],
      params: JSON.parse(String(r.params_json)),
      updated_by: String(r.updated_by),
      updated_at: String(r.updated_at),
    }));
  }

  public updateRuleConfig(
    ruleKey: string,
    updates: { enabled?: boolean; params?: Record<string, number | string | boolean> },
    actor: string,
    role: string
  ): RuleConfigRecord | null {
    const existing = this.listRuleConfigs().find((r) => r.rule_key === ruleKey);
    if (!existing) return null;

    const nextEnabled = updates.enabled !== undefined ? updates.enabled : existing.enabled;
    const nextParams = updates.params ? { ...existing.params, ...updates.params } : existing.params;
    const now = new Date().toISOString();

    this.db
      .prepare("UPDATE rule_configs SET enabled = ?, params_json = ?, updated_by = ?, updated_at = ? WHERE rule_key = ?")
      .run(nextEnabled ? 1 : 0, JSON.stringify(nextParams), actor, now, ruleKey);

    this.logAudit({
      event_type: "RULE_CONFIG_UPDATED",
      actor,
      role,
      entity_type: "RULE_CONFIG",
      entity_id: ruleKey,
      summary: `Updated policy rule ${ruleKey} (enabled=${nextEnabled})`,
      before: { enabled: existing.enabled, params: existing.params },
      after: { enabled: nextEnabled, params: nextParams },
    });

    return this.listRuleConfigs().find((r) => r.rule_key === ruleKey) ?? null;
  }

  public logAudit(entry: {
    event_type: string;
    actor: string;
    role: string;
    entity_type: string;
    entity_id: string;
    summary: string;
    before?: unknown;
    after?: unknown;
    details?: unknown;
  }): void {
    this.db
      .prepare(`
        INSERT INTO audit_logs (
          event_type, actor, role, entity_type, entity_id, summary,
          before_json, after_json, details_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        entry.event_type,
        entry.actor,
        entry.role,
        entry.entity_type,
        entry.entity_id,
        entry.summary,
        entry.before !== undefined ? JSON.stringify(entry.before) : null,
        entry.after !== undefined ? JSON.stringify(entry.after) : null,
        entry.details !== undefined ? JSON.stringify(entry.details) : null,
        new Date().toISOString()
      );
  }

  public listAuditLogs(limit = 200, eventType?: string): AuditLogRecord[] {
    const rows = eventType && eventType !== "ALL"
      ? (this.db
          .prepare("SELECT * FROM audit_logs WHERE event_type = ? ORDER BY created_at DESC LIMIT ?")
          .all(eventType, limit) as unknown as AuditLogRecord[])
      : (this.db
          .prepare("SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT ?")
          .all(limit) as unknown as AuditLogRecord[]);
    return rows;
  }

  public listChangeLog(): ChangeLogEntry[] {
    return this.db
      .prepare("SELECT * FROM system_changelog ORDER BY id DESC")
      .all() as unknown as ChangeLogEntry[];
  }

  public addChangeLogEntry(entry: Omit<ChangeLogEntry, "id" | "applied_at">): ChangeLogEntry {
    const now = new Date().toISOString();
    const res = this.db
      .prepare(`
        INSERT INTO system_changelog (version, release_date, category, title, description, applied_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `)
      .run(entry.version, entry.release_date, entry.category, entry.title, entry.description, now);
    return { id: Number(res.lastInsertRowid), ...entry, applied_at: now };
  }

  public saveBatchJob(job: {
    file_name: string;
    total_records: number;
    approved_count: number;
    challenge_count: number;
    declined_count: number;
    avg_latency_ms: number;
    metrics?: unknown;
    created_by: string;
  }) {
    const now = new Date().toISOString();
    const res = this.db
      .prepare(`
        INSERT INTO batch_jobs (
          file_name, total_records, approved_count, challenge_count, declined_count,
          avg_latency_ms, metrics_json, created_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        job.file_name,
        job.total_records,
        job.approved_count,
        job.challenge_count,
        job.declined_count,
        job.avg_latency_ms,
        job.metrics ? JSON.stringify(job.metrics) : null,
        job.created_by,
        now
      );
    this.logAudit({
      event_type: "BATCH_SCORING_COMPLETED",
      actor: job.created_by,
      role: "FRAUD_ANALYST",
      entity_type: "BATCH_JOB",
      entity_id: String(res.lastInsertRowid),
      summary: `Offline batch scored ${job.total_records} txns (${job.file_name}): ${job.declined_count} declined, ${job.challenge_count} challenged`,
      details: job,
    });
    return { id: Number(res.lastInsertRowid), ...job, created_at: now };
  }

  public listBatchJobs() {
    const rows = this.db
      .prepare("SELECT * FROM batch_jobs ORDER BY created_at DESC LIMIT 30")
      .all() as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      ...r,
      metrics: r.metrics_json ? JSON.parse(String(r.metrics_json)) : null,
    }));
  }

  public getDashboardAnalytics(): DashboardAnalytics {
    const totals = this.db
      .prepare(`
        SELECT
          COUNT(*) as total_transactions,
          SUM(CASE WHEN decision = 'APPROVE' THEN 1 ELSE 0 END) as approved_count,
          SUM(CASE WHEN decision = 'STEP_UP_CHALLENGE' THEN 1 ELSE 0 END) as challenge_count,
          SUM(CASE WHEN decision = 'DECLINE' THEN 1 ELSE 0 END) as declined_count,
          COALESCE(SUM(CASE WHEN decision = 'DECLINE' THEN amount_ngn ELSE 0 END), 0) as fraud_value_blocked_ngn,
          COALESCE(AVG(latency_ms), 0) as avg_latency_ms
        FROM transactions
      `)
      .get() as Record<string, number>;

    const alertStats = this.db
      .prepare(`
        SELECT
          SUM(CASE WHEN status = 'OPEN' THEN 1 ELSE 0 END) as open_alerts,
          SUM(CASE WHEN status = 'CONFIRMED_FRAUD' THEN 1 ELSE 0 END) as confirmed_fraud_count,
          SUM(CASE WHEN status = 'FALSE_POSITIVE' THEN 1 ELSE 0 END) as false_positive_count
        FROM alerts
      `)
      .get() as Record<string, number>;

    const nowIso = new Date().toISOString();
    const watchCount = (
      this.db
        .prepare("SELECT COUNT(*) as c FROM bvn_watchlist WHERE is_active = 1 AND (expires_at IS NULL OR expires_at > ?)")
        .get(nowIso) as { c: number }
    ).c;

    const latencies = (
      this.db
        .prepare("SELECT latency_ms FROM transactions ORDER BY created_at DESC LIMIT 200")
        .all() as Array<{ latency_ms: number }>
    ).map((x) => Number(x.latency_ms));

    const sortedLat = [...latencies].sort((a, b) => a - b);
    const p99 = sortedLat.length > 0 ? sortedLat[Math.min(Math.floor(sortedLat.length * 0.99), sortedLat.length - 1)] : 0;

    const channelBreakdown = this.db
      .prepare(`
        SELECT
          channel,
          COUNT(*) as total,
          SUM(CASE WHEN decision = 'DECLINE' THEN 1 ELSE 0 END) as declined,
          SUM(CASE WHEN decision = 'STEP_UP_CHALLENGE' THEN 1 ELSE 0 END) as challenged,
          COALESCE(SUM(amount_ngn), 0) as amount_ngn
        FROM transactions
        GROUP BY channel
        ORDER BY total DESC
      `)
      .all() as DashboardAnalytics["channel_breakdown"];

    return {
      total_transactions: Number(totals.total_transactions ?? 0),
      approved_count: Number(totals.approved_count ?? 0),
      challenge_count: Number(totals.challenge_count ?? 0),
      declined_count: Number(totals.declined_count ?? 0),
      open_alerts: Number(alertStats.open_alerts ?? 0),
      confirmed_fraud_count: Number(alertStats.confirmed_fraud_count ?? 0),
      false_positive_count: Number(alertStats.false_positive_count ?? 0),
      fraud_value_blocked_ngn: Number(totals.fraud_value_blocked_ngn ?? 0),
      avg_latency_ms: Number(Number(totals.avg_latency_ms ?? 0).toFixed(2)),
      p99_latency_ms: Number(p99.toFixed(2)),
      active_watchlist_count: watchCount,
      channel_breakdown: channelBreakdown,
      recent_latency_samples: latencies.slice(0, 40).reverse(),
    };
  }

  public close(): void {
    this.db.close();
  }
}
