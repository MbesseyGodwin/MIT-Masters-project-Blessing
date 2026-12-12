import path from "path";
import fs from "fs";
import { app, BrowserWindow, dialog, ipcMain } from "electron";
import type { FastifyInstance } from "fastify";
import { AlertStatus, TransactionInput } from "@nbfds/shared";
import { HybridFraudEngine, generateSyntheticTransaction } from "@nbfds/engine";
import { NbfdsDatabase } from "@nbfds/database";
import { startEmbeddedApi } from "@nbfds/api";

let mainWindow: BrowserWindow | null = null;
let database: NbfdsDatabase | null = null;
let apiServer: FastifyInstance | null = null;
let apiUrl = "http://127.0.0.1:4789";

function resolveModelArtifactPath(): string | undefined {
  const packagedPath = path.join(process.resourcesPath, "model_artifact.json");
  if (fs.existsSync(packagedPath)) return packagedPath;
  const devPath = path.resolve(__dirname, "..", "..", "..", "packages", "engine", "assets", "model_artifact.json");
  if (fs.existsSync(devPath)) return devPath;
  return undefined;
}

async function bootstrapOfflineServices(): Promise<void> {
  const userDataDir = app.getPath("userData");
  const dbPath = path.join(userDataDir, "nbfds.db");
  const artifactPath = resolveModelArtifactPath();
  const engine = new HybridFraudEngine(artifactPath);
  database = await NbfdsDatabase.create(dbPath, engine);

  const started = await startEmbeddedApi({ database, port: 4789, host: "127.0.0.1" });
  apiServer = started.server;
  apiUrl = started.url;
}

function registerIpcHandlers(): void {
  ipcMain.handle("system:info", () => ({
    version: app.getVersion() || "1.0.0",
    platform: process.platform,
    arch: process.arch,
    offlineMode: true,
    dbPath: database?.dbPath ?? "",
    apiUrl,
    engineReady: database?.engine.isLoaded() ?? false,
    modelMetadata: database?.engine.getModelMetadata() ?? null,
  }));

  ipcMain.handle("auth:login", (_e, { username, password }: { username: string; password: string }) => {
    return database?.authenticateUser(username, password) ?? null;
  });

  ipcMain.handle("analytics:dashboard", () => database?.getDashboardAnalytics());

  ipcMain.handle(
    "txn:score",
    (
      _e,
      payload: {
        input: TransactionInput;
        actor: string;
        role: string;
        simulateMlFailure?: boolean;
      }
    ) => {
      return database!.scoreAndPersistTransaction(
        payload.input,
        payload.actor,
        payload.role,
        Boolean(payload.simulateMlFailure)
      );
    }
  );

  ipcMain.handle("txn:list", (_e, limit = 100) => database?.listTransactions(limit) ?? []);

  ipcMain.handle(
    "txn:delete",
    (_e, { transactionIds, actor, role }: { transactionIds: string[]; actor: string; role: string }) => {
      return database!.deleteTransactions(transactionIds, actor, role);
    }
  );

  ipcMain.handle(
    "txn:clearAll",
    (_e, { actor, role }: { actor: string; role: string }) => {
      return database!.clearAllTransactions(actor, role);
    }
  );

  ipcMain.handle(
    "txn:simulateOne",
    (_e, { fraudRate = 0.2, actor = "STREAM_SIMULATOR", role = "SYSTEM" }: { fraudRate?: number; actor?: string; role?: string }) => {
      const txn = generateSyntheticTransaction(fraudRate);
      const result = database!.scoreAndPersistTransaction(txn, actor, role);
      return { input: txn, result };
    }
  );

  ipcMain.handle(
    "txn:batchScore",
    (
      _e,
      {
        fileName,
        records,
        actor,
      }: { fileName: string; records: TransactionInput[]; actor: string }
    ) => {
      let approved = 0;
      let challenged = 0;
      let declined = 0;
      let totalLat = 0;
      let tp = 0;
      let fp = 0;
      let tn = 0;
      let fn = 0;
      let hasLabels = false;

      const scoredRows = records.map((rec, idx) => {
        const input: TransactionInput = {
          ...rec,
          transaction_id: rec.transaction_id || `BATCH_${Date.now().toString(36).toUpperCase()}_${idx + 1}`,
        };
        const res = database!.scoreAndPersistTransaction(input, actor, "FRAUD_ANALYST");
        totalLat += res.latency_ms;
        if (res.decision === "APPROVE") approved++;
        else if (res.decision === "STEP_UP_CHALLENGE") challenged++;
        else declined++;

        if (rec.is_fraud === 0 || rec.is_fraud === 1) {
          hasLabels = true;
          const predictedFraud = res.decision !== "APPROVE" ? 1 : 0;
          if (rec.is_fraud === 1 && predictedFraud === 1) tp++;
          else if (rec.is_fraud === 0 && predictedFraud === 1) fp++;
          else if (rec.is_fraud === 0 && predictedFraud === 0) tn++;
          else fn++;
        }

        return {
          transaction_id: res.transaction_id,
          channel: input.channel,
          amount_ngn: input.amount_ngn,
          decision: res.decision,
          risk_score: res.risk_score,
          triggered_by: res.triggered_by,
          primary_reason: res.primary_reason,
          latency_ms: res.latency_ms,
        };
      });

      const avgLat = records.length > 0 ? Number((totalLat / records.length).toFixed(2)) : 0;
      const metrics = hasLabels
        ? {
            tp,
            fp,
            tn,
            fn,
            recall: tp + fn > 0 ? Number(((tp / (tp + fn)) * 100).toFixed(2)) : 0,
            precision: tp + fp > 0 ? Number(((tp / (tp + fp)) * 100).toFixed(2)) : 0,
            fpr: fp + tn > 0 ? Number(((fp / (fp + tn)) * 100).toFixed(2)) : 0,
          }
        : null;

      const job = database!.saveBatchJob({
        file_name: fileName,
        total_records: records.length,
        approved_count: approved,
        challenge_count: challenged,
        declined_count: declined,
        avg_latency_ms: avgLat,
        metrics,
        created_by: actor,
      });

      return { job, results: scoredRows.slice(0, 200) };
    }
  );

  ipcMain.handle("batch:list", () => database?.listBatchJobs() ?? []);

  ipcMain.handle(
    "telco:simSwap",
    (_e, { identifier, telco, actor }: { identifier: string; telco: string; actor: string }) => {
      const reg = database!.engine.registerTelcoSimSwap(identifier);
      database!.logAudit({
        event_type: "TELCO_SIM_SWAP_WEBHOOK",
        actor,
        role: "TELCO_WEBHOOK",
        entity_type: "ACCOUNT",
        entity_id: reg.token,
        summary: `Simulated ${telco} SIM-Swap webhook — 48h USSD vulnerability window armed`,
        details: { telco, ...reg },
      });
      return reg;
    }
  );

  ipcMain.handle("alerts:list", (_e, status?: string) => database?.listAlerts(status) ?? []);

  ipcMain.handle(
    "alerts:resolve",
    (
      _e,
      payload: {
        alertId: number;
        status: AlertStatus;
        notes: string;
        actor: string;
        role: string;
        addBvnToWatchlist?: boolean;
      }
    ) => {
      return database!.resolveAlert(
        payload.alertId,
        payload.status,
        payload.notes,
        payload.actor,
        payload.role,
        Boolean(payload.addBvnToWatchlist)
      );
    }
  );

  ipcMain.handle("watchlist:list", () => database?.listWatchlist() ?? []);

  ipcMain.handle(
    "watchlist:add",
    (
      _e,
      payload: {
        bvn: string;
        reason: string;
        source: string;
        actor: string;
        role: string;
        expiryHours: number | null;
      }
    ) => {
      return database!.addWatchlistEntry(
        payload.bvn,
        payload.reason,
        payload.source,
        payload.actor,
        payload.role,
        payload.expiryHours
      );
    }
  );

  ipcMain.handle(
    "watchlist:toggle",
    (_e, payload: { id: number; isActive: boolean; actor: string; role: string }) => {
      return database!.toggleWatchlistEntry(payload.id, payload.isActive, payload.actor, payload.role);
    }
  );

  ipcMain.handle("rules:list", () => database?.listRuleConfigs() ?? []);

  ipcMain.handle(
    "rules:update",
    (
      _e,
      payload: {
        ruleKey: string;
        enabled?: boolean;
        params?: Record<string, number | string | boolean>;
        actor: string;
        role: string;
      }
    ) => {
      return database!.updateRuleConfig(
        payload.ruleKey,
        { enabled: payload.enabled, params: payload.params },
        payload.actor,
        payload.role
      );
    }
  );

  ipcMain.handle("audit:list", (_e, { limit = 250, eventType }: { limit?: number; eventType?: string } = {}) => {
    return database?.listAuditLogs(limit, eventType) ?? [];
  });

  ipcMain.handle("changelog:list", () => database?.listChangeLog() ?? []);

  ipcMain.handle("ml:status", () => database!.getMlLearningStatus());

  ipcMain.handle(
    "ml:teach",
    (
      _e,
      payload: {
        transactionId: string;
        label: 0 | 1;
        source: string;
        actor: string;
        role: string;
        notes: string;
      }
    ) => {
      return database!.teachModelFromTransaction(
        payload.transactionId,
        payload.label,
        payload.source,
        payload.actor,
        payload.role,
        payload.notes
      );
    }
  );

  ipcMain.handle("ml:reset", (_e, { actor, role }: { actor: string; role: string }) => {
    return database!.resetMlLearning(actor, role);
  });

  ipcMain.handle(
    "changelog:add",
    (
      _e,
      entry: {
        version: string;
        release_date: string;
        category: "FEATURE" | "SECURITY" | "COMPLIANCE" | "ML_ENGINE" | "SCHEMA";
        title: string;
        description: string;
      }
    ) => database!.addChangeLogEntry(entry)
  );

  ipcMain.handle(
    "file:export",
    async (_e, { defaultName, content, filters }: { defaultName: string; content: string; filters?: Electron.FileFilter[] }) => {
      const res = await dialog.showSaveDialog({
        title: "Export NBFDS Compliance Report",
        defaultPath: defaultName,
        filters: filters ?? [
          { name: "CSV Files", extensions: ["csv"] },
          { name: "JSON Files", extensions: ["json"] },
        ],
      });
      if (res.canceled || !res.filePath) return { saved: false };
      fs.writeFileSync(res.filePath, content, "utf-8");
      return { saved: true, filePath: res.filePath };
    }
  );
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1120,
    minHeight: 720,
    title: "NBFDS — Nigerian Banking Fraud Detection System",
    backgroundColor: "#020617",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    mainWindow.loadURL(devServerUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, "..", "dist", "index.html"));
  }

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

app.whenReady().then(async () => {
  await bootstrapOfflineServices();
  registerIpcHandlers();
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", async () => {
  if (apiServer) {
    await apiServer.close().catch(() => {});
  }
  database?.close();
  if (process.platform !== "darwin") {
    app.quit();
  }
});
