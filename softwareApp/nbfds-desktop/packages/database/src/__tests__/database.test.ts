import { afterEach, describe, expect, it } from "vitest";
import { SCENARIO_PRESETS } from "@nbfds/shared";
import { NbfdsDatabase } from "../index";

describe("NBFDS SQLite Database & Auto-Setup", () => {
  let db: NbfdsDatabase | null = null;

  afterEach(() => {
    db?.close();
    db = null;
  });

  it("auto-initializes schema, seeds rules, watchlist, changelog, users, and sample transactions", async () => {
    db = await NbfdsDatabase.create(":memory:");
    expect(db.listRuleConfigs().length).toBe(7);
    expect(db.listWatchlist().length).toBe(4);
    expect(db.listChangeLog().length).toBeGreaterThanOrEqual(4);
    expect(db.authenticateUser("analyst", "analyst123")?.role).toBe("FRAUD_ANALYST");
    expect(db.authenticateUser("compliance", "compliance123")?.role).toBe("RISK_COMPLIANCE");
    expect(db.getDashboardAnalytics().total_transactions).toBeGreaterThanOrEqual(20);
  });

  it("persists scored transactions, generates alerts, and records audit diff on rule updates", async () => {
    db = await NbfdsDatabase.create(":memory:");
    const preset = SCENARIO_PRESETS.find((p) => p.id === "sim-swap-ussd")!;
    const res = db.scoreAndPersistTransaction(
      { ...preset.payload, transaction_id: "TXN_DB_TEST_01" },
      "analyst",
      "FRAUD_ANALYST"
    );
    expect(res.decision).toBe("DECLINE");

    const alerts = db.listAlerts("OPEN");
    const target = alerts.find((a) => a.transaction_id === "TXN_DB_TEST_01");
    expect(target).toBeDefined();

    db.resolveAlert(target!.id, "CONFIRMED_FRAUD", "Confirmed via telco log", "analyst", "FRAUD_ANALYST", true);
    const updatedWatch = db.listWatchlist();
    expect(updatedWatch.some((w) => w.bvn_token === res.bvn_token)).toBe(true);

    db.updateRuleConfig("RULE_02_TIER1_LIMIT", { params: { max_amount_ngn: 75000 } }, "compliance", "RISK_COMPLIANCE");
    const logs = db.listAuditLogs(20, "RULE_CONFIG_UPDATED");
    expect(logs.length).toBeGreaterThan(0);
    expect(logs[0].before_json).toContain("50000");
    expect(logs[0].after_json).toContain("75000");

    // Verify self-learning ML updated generation from alert disposition
    const mlStatus = db.getMlLearningStatus();
    expect(mlStatus.state.generation).toBeGreaterThanOrEqual(1);
    expect(mlStatus.state.samples_learned).toBeGreaterThanOrEqual(1);
    expect(mlStatus.history.length).toBeGreaterThanOrEqual(1);
  });
});
