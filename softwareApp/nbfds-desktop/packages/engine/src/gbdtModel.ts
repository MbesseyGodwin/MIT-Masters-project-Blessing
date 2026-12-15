import fs from "fs";
import path from "path";
import { FEATURE_COLUMNS, TransactionInput } from "@nbfds/shared";

export interface TreeNode {
  v: number;
  f: number;
  t: number;
  l: number;
  r: number;
  leaf: number;
  ml: number;
}

export interface ModelArtifact {
  model_name: string;
  version: string;
  feature_columns: string[];
  continuous_columns: string[];
  scaler: {
    mean: number[];
    scale: number[];
  };
  baseline_prediction: number;
  trees: TreeNode[][];
}

export class OfflineGBDTModel {
  private artifact: ModelArtifact | null = null;
  private continuousIndices: number[] = [];

  constructor(artifactPath?: string) {
    this.load(artifactPath);
  }

  public load(artifactPath?: string): boolean {
    const candidates = [
      artifactPath,
      path.resolve(__dirname, "assets", "model_artifact.json"),
      path.resolve(__dirname, "..", "assets", "model_artifact.json"),
      path.resolve(process.cwd(), "packages", "engine", "assets", "model_artifact.json"),
    ].filter((p): p is string => Boolean(p));

    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        const raw = fs.readFileSync(candidate, "utf-8");
        this.artifact = JSON.parse(raw) as ModelArtifact;
        this.continuousIndices = this.artifact.continuous_columns.map((col) =>
          this.artifact!.feature_columns.indexOf(col)
        );
        return true;
      }
    }
    this.artifact = null;
    return false;
  }

  public isLoaded(): boolean {
    return this.artifact !== null;
  }

  public getMetadata() {
    if (!this.artifact) return null;
    return {
      model_name: this.artifact.model_name,
      version: this.artifact.version,
      tree_count: this.artifact.trees.length,
      feature_count: this.artifact.feature_columns.length,
    };
  }

  public extractFeatures(txn: TransactionInput): {
    rawMap: Record<string, number>;
    scaledVector: number[];
  } {
    const balanceBefore = Math.max(Number(txn.account_balance_before ?? 0), 0);
    const amount = Math.max(Number(txn.amount_ngn ?? 0), 0);
    const depletion =
      txn.balance_depletion_ratio !== undefined
        ? Number(txn.balance_depletion_ratio)
        : Number((amount / (balanceBefore + 1e-5)).toFixed(4));

    const amountLog = Math.log1p(amount);
    const velocity1h = Number(txn.velocity_1h ?? 1);
    const velocity24h = Number(txn.velocity_24h ?? 2);
    const amount24h = Number(txn.amount_transacted_24h ?? amount);
    const avgTxn24h = amount24h / (velocity24h + 1.0);
    const amountToAvgRatio = Math.min(Math.max(amount / (avgTxn24h + 1.0), 0), 50);

    const deviceAnomaly = 1 - Number(txn.device_matches_profile ?? 1);
    const locationAnomaly = 1 - Number(txn.state_matches_profile ?? 1);
    const simSwap = Number(txn.sim_swap_within_48h ?? 0);
    const isNight = Number(txn.is_night_time ?? (txn.hour_of_day >= 23 || txn.hour_of_day <= 4 ? 1 : 0));

    const simSwapUssdRisk = simSwap === 1 && txn.channel === "USSD" ? 1 : 0;
    const nocturnalDrainRisk = isNight === 1 && depletion > 0.7 ? 1 : 0;

    const rawMap: Record<string, number> = {
      amount_log: amountLog,
      balance_depletion_ratio: depletion,
      velocity_1h: velocity1h,
      velocity_24h: velocity24h,
      amount_to_avg_ratio: amountToAvgRatio,
      failed_pin_attempts_1h: Number(txn.failed_pin_attempts_1h ?? 0),
      sim_swap_within_48h: simSwap,
      is_night_time: isNight,
      is_weekend: Number(txn.is_weekend ?? 0),
      device_anomaly: deviceAnomaly,
      location_anomaly: locationAnomaly,
      is_foreign_ip: Number(txn.is_foreign_ip ?? 0),
      is_fintech_destination: Number(txn.is_fintech_destination ?? 0),
      is_new_beneficiary: Number(txn.is_new_beneficiary ?? 0),
      kyc_tier: Number(txn.kyc_tier ?? 2),
      customer_age: Number(txn.customer_age ?? 34),
      sim_swap_ussd_risk: simSwapUssdRisk,
      nocturnal_drain_risk: nocturnalDrainRisk,
      channel_NIP_MOBILE: txn.channel === "NIP_MOBILE" ? 1 : 0,
      channel_NIP_WEB: txn.channel === "NIP_WEB" ? 1 : 0,
      channel_USSD: txn.channel === "USSD" ? 1 : 0,
      channel_POS: txn.channel === "POS" ? 1 : 0,
      channel_ATM: txn.channel === "ATM" ? 1 : 0,
      channel_BRANCH: txn.channel === "BRANCH" ? 1 : 0,
    };

    const vector = FEATURE_COLUMNS.map((col) => rawMap[col] ?? 0);

    if (this.artifact) {
      const scaled = [...vector];
      this.continuousIndices.forEach((featIdx, i) => {
        if (featIdx >= 0) {
          const mean = this.artifact!.scaler.mean[i];
          const scale = this.artifact!.scaler.scale[i] || 1.0;
          scaled[featIdx] = (scaled[featIdx] - mean) / scale;
        }
      });
      return { rawMap, scaledVector: scaled };
    }

    return { rawMap, scaledVector: vector };
  }

  /**
   * ===========================================================================
   * MACHINE LEARNING DECISION TREE ENGINE (100 BOOSTED DECISION TREES)
   * ===========================================================================
   * Runs the exact 100 decision trees exported from Python's scikit-learn
   * HistGradientBoostingClassifier completely offline in TypeScript:
   *   1. Start with the model's baseline log-odds score.
   *   2. For each of the 100 trees, walk down from the root node (idx = 0):
   *        - Read the clue value `val = scaledVector[node.f]`
   *        - IF `val <= node.t` (threshold), go LEFT (`node.l`)
   *        - ELSE go RIGHT (`node.r`)
   *      until reaching a leaf node (`leaf === 1`), then add the leaf's weight.
   *   3. Convert the final summed log-odds score into a probability between
   *      0.00 (0% fraud risk) and 1.00 (100% fraud risk) using the Sigmoid formula:
   *      probability = 1 / (1 + e^(-raw)).
   * ===========================================================================
   */
  public predictProbability(scaledVector: number[]): {
    probability: number;
    rawLogOdds: number;
    splitFeatureCounts: Record<string, number>;
  } {
    if (!this.artifact) {
      throw new Error("ML model artifact is not loaded");
    }

    let raw = this.artifact.baseline_prediction;
    const splitCounts = new Array<number>(this.artifact.feature_columns.length).fill(0);

    // Evaluate all 100 decision trees one after another
    for (const nodes of this.artifact.trees) {
      let idx = 0;
      while (nodes[idx].leaf === 0) {
        const node = nodes[idx];
        splitCounts[node.f] += 1; // Track which clue was checked (for explainability)
        const val = scaledVector[node.f];
        if (Number.isNaN(val)) {
          idx = node.ml === 1 ? node.l : node.r;
        } else if (val <= node.t) {
          idx = node.l; // Clue is <= tree split threshold -> go LEFT branch
        } else {
          idx = node.r; // Clue is >  tree split threshold -> go RIGHT branch
        }
      }
      raw += nodes[idx].v; // Add this tree's leaf vote to the total log-odds
    }

    // Sigmoid conversion: turns raw log-odds into a 0%–100% fraud probability
    const clamped = Math.max(Math.min(raw, 500), -500);
    const probability = 1.0 / (1.0 + Math.exp(-clamped));

    const splitFeatureCounts: Record<string, number> = {};
    this.artifact.feature_columns.forEach((col, i) => {
      if (splitCounts[i] > 0) splitFeatureCounts[col] = splitCounts[i];
    });

    return { probability, rawLogOdds: raw, splitFeatureCounts };
  }
}
