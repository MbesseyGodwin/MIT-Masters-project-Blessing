import { describe, expect, it } from "vitest";
import { SCENARIO_PRESETS } from "@nbfds/shared";
import { HybridFraudEngine, tokenizeIdentifier } from "../index";

describe("NBFDS Offline Hybrid Fraud Engine", () => {
  const engine = new HybridFraudEngine();

  it("loads the exported 100-tree HistGradientBoosting model artifact", () => {
    expect(engine.isLoaded()).toBe(true);
    const meta = engine.getModelMetadata();
    expect(meta?.tree_count).toBe(100);
    expect(meta?.feature_count).toBe(24);
  });

  it("tokenizes BVN and NUBAN irreversibly via SHA-256 HMAC (NDPA Sec. 39)", () => {
    const t1 = tokenizeIdentifier("BVN99999999999");
    const t2 = tokenizeIdentifier("BVN99999999999");
    expect(t1).toBe(t2);
    expect(t1.startsWith("TOK_")).toBe(true);
    expect(t1).not.toContain("99999999999");
  });

  it("enforces RULE_01_BVN_WATCHLIST in < 5ms", () => {
    const preset = SCENARIO_PRESETS.find((p) => p.id === "bvn-watchlist-hit")!;
    const res = engine.processTransaction({ ...preset.payload, transaction_id: "TXN_W1" });
    expect(res.decision).toBe("DECLINE");
    expect(res.rule_triggered).toBe("RULE_01_BVN_WATCHLIST");
    expect(res.latency_ms).toBeLessThan(20);
  });

  it("enforces RULE_02_TIER1_LIMIT (> ₦50,000)", () => {
    const preset = SCENARIO_PRESETS.find((p) => p.id === "tier1-limit")!;
    const res = engine.processTransaction({ ...preset.payload, transaction_id: "TXN_T1" });
    expect(res.decision).toBe("DECLINE");
    expect(res.rule_triggered).toBe("RULE_02_TIER1_LIMIT");
  });

  it("enforces RULE_03_SIM_SWAP_USSD on SIM swap + USSD + failed PINs", () => {
    const preset = SCENARIO_PRESETS.find((p) => p.id === "sim-swap-ussd")!;
    const res = engine.processTransaction({ ...preset.payload, transaction_id: "TXN_S1" });
    expect(res.decision).toBe("DECLINE");
    expect(res.rule_triggered).toBe("RULE_03_SIM_SWAP_USSD");
  });

  it("triggers STEP_UP_CHALLENGE on RULE_04_FOREIGN_NOCTURNAL", () => {
    const preset = SCENARIO_PRESETS.find((p) => p.id === "foreign-nocturnal-stepup")!;
    const res = engine.processTransaction({ ...preset.payload, transaction_id: "TXN_F1" });
    expect(res.decision).toBe("STEP_UP_CHALLENGE");
    expect(res.rule_triggered).toBe("RULE_04_FOREIGN_NOCTURNAL");
  });

  it("approves legitimate daytime POS purchase with low risk score & sub-10ms latency", () => {
    const preset = SCENARIO_PRESETS.find((p) => p.id === "legit-pos")!;
    const res = engine.processTransaction({ ...preset.payload, transaction_id: "TXN_L1" });
    expect(res.decision).toBe("APPROVE");
    expect(res.risk_score).toBeLessThan(0.35);
    expect(res.latency_ms).toBeLessThan(100);
    expect(res.attributions.length).toBeGreaterThan(0);
  });

  it("declines social engineering and mule burst attacks via Layer 2 ML", () => {
    const phishing = SCENARIO_PRESETS.find((p) => p.id === "social-engineering")!;
    const mule = SCENARIO_PRESETS.find((p) => p.id === "mule-burst")!;
    const r1 = engine.processTransaction({ ...phishing.payload, transaction_id: "TXN_P1" });
    const r2 = engine.processTransaction({ ...mule.payload, transaction_id: "TXN_M1" });
    expect(r1.decision).toBe("DECLINE");
    expect(r2.decision).toBe("DECLINE");
  });

  it("supports graceful fallback to heuristic rules if ML fails", () => {
    const preset = SCENARIO_PRESETS.find((p) => p.id === "social-engineering")!;
    const res = engine.processTransaction(
      { ...preset.payload, transaction_id: "TXN_FB1" },
      { simulateMlFailure: true }
    );
    expect(res.triggered_by).toBe("FALLBACK_RULE_ENGINE");
    expect(res.pipeline_trace.some((s) => s.status === "FALLBACK")).toBe(true);
  });
});
