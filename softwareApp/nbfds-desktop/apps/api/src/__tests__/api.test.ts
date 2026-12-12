import { afterEach, describe, expect, it } from "vitest";
import { SCENARIO_PRESETS } from "@nbfds/shared";
import { NbfdsDatabase } from "@nbfds/database";
import { createApiServer } from "../index";

describe("NBFDS Embedded REST API", () => {
  let db: NbfdsDatabase | null = null;

  afterEach(() => {
    db?.close();
    db = null;
  });

  it("responds to GET /health and POST /api/v1/score_transaction", async () => {
    db = await NbfdsDatabase.create(":memory:");
    const app = await createApiServer(db);

    const health = await app.inject({ method: "GET", url: "/health" });
    expect(health.statusCode).toBe(200);
    expect(health.json().status).toBe("HEALTHY");
    expect(health.json().engine_ready).toBe(true);

    const preset = SCENARIO_PRESETS.find((p) => p.id === "sim-swap-ussd")!;
    const score = await app.inject({
      method: "POST",
      url: "/api/v1/score_transaction",
      payload: { ...preset.payload, transaction_id: "TXN_API_99" },
    });
    expect(score.statusCode).toBe(200);
    const body = score.json();
    expect(body.decision).toBe("DECLINE");
    expect(body.latency_ms).toBeLessThan(100);

    await app.close();
  });
});
