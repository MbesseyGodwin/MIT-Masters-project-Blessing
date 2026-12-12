import Fastify, { FastifyInstance } from "fastify";
import cors from "@fastify/cors";
import { TransactionInputSchema } from "@nbfds/shared";
import { NbfdsDatabase } from "@nbfds/database";

export interface EmbeddedApiOptions {
  database: NbfdsDatabase;
  port?: number;
  host?: string;
}

export async function createApiServer(database: NbfdsDatabase): Promise<FastifyInstance> {
  const app = Fastify({ logger: false });
  await app.register(cors, { origin: true });

  app.get("/health", async () => ({
    status: "HEALTHY",
    service: "Nigerian Banking Fraud Detection System (NBFDS) Offline Engine",
    version: "1.0.0",
    mode: "OFFLINE_EMBEDDED",
    engine_ready: database.engine.isLoaded(),
    model_metadata: database.engine.getModelMetadata(),
    database_path: database.dbPath,
    timestamp: new Date().toISOString(),
  }));

  app.post("/api/v1/score_transaction", async (request, reply) => {
    const parsed = TransactionInputSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: "INVALID_TRANSACTION_PAYLOAD",
        details: parsed.error.flatten(),
      });
    }
    const result = database.scoreAndPersistTransaction(parsed.data, "REST_API_SWITCH", "SYSTEM");
    return result;
  });

  app.post("/api/v1/telco/sim_swap", async (request, reply) => {
    const body = request.body as { identifier?: string; telco?: string } | undefined;
    if (!body?.identifier) {
      return reply.status(400).send({ error: "identifier (account_number or bvn_hash) is required" });
    }
    const reg = database.engine.registerTelcoSimSwap(body.identifier);
    database.logAudit({
      event_type: "TELCO_SIM_SWAP_WEBHOOK",
      actor: body.telco ?? "TELCO_AGGREGATOR",
      role: "EXTERNAL_WEBHOOK",
      entity_type: "ACCOUNT",
      entity_id: reg.token,
      summary: `Received Telco SIM-Swap webhook (${body.telco ?? "MTN/Airtel"}) — 48h USSD vulnerability flag active`,
      details: reg,
    });
    return { status: "RECORDED", ...reg };
  });

  app.get("/api/v1/analytics", async () => database.getDashboardAnalytics());
  app.get("/api/v1/transactions", async () => database.listTransactions(100));
  app.get("/api/v1/alerts", async () => database.listAlerts("ALL"));
  app.get("/api/v1/watchlist", async () => database.listWatchlist());
  app.get("/api/v1/rules", async () => database.listRuleConfigs());
  app.get("/api/v1/audit", async () => database.listAuditLogs(200));
  app.get("/api/v1/changelog", async () => database.listChangeLog());

  return app;
}

export async function startEmbeddedApi({
  database,
  port = 4789,
  host = "127.0.0.1",
}: EmbeddedApiOptions): Promise<{ server: FastifyInstance; url: string }> {
  const server = await createApiServer(database);
  try {
    await server.listen({ port, host });
    return { server, url: `http://${host}:${port}` };
  } catch {
    // Fallback to an ephemeral port if 4789 is occupied
    const address = await server.listen({ port: 0, host });
    return { server, url: address };
  }
}
