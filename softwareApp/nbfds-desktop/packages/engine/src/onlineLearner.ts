import { FEATURE_COLUMNS, OnlineLearningState } from "@nbfds/shared";

/**
 * Pure-TypeScript Online Incremental Residual Learner (L2-regularized SGD).
 * Learns continuously from Fraud Analyst dispositions (Confirmed Fraud / False Positive)
 * and customer Step-Up outcomes, adjusting log-odds on top of the 100-tree GBDT base model
 * so the system grows smarter with real usage completely offline.
 */
export class OnlineSelfLearner {
  private state: OnlineLearningState;

  constructor(initialState?: Partial<OnlineLearningState>) {
    this.state = {
      generation: initialState?.generation ?? 0,
      samples_learned: initialState?.samples_learned ?? 0,
      confirmed_fraud_learned: initialState?.confirmed_fraud_learned ?? 0,
      false_positive_learned: initialState?.false_positive_learned ?? 0,
      learning_rate: initialState?.learning_rate ?? 0.18,
      bias: initialState?.bias ?? 0,
      weights:
        initialState?.weights && initialState.weights.length === FEATURE_COLUMNS.length
          ? [...initialState.weights]
          : new Array<number>(FEATURE_COLUMNS.length).fill(0),
      updated_at: initialState?.updated_at ?? new Date().toISOString(),
    };
  }

  public getState(): OnlineLearningState {
    return {
      ...this.state,
      weights: [...this.state.weights],
    };
  }

  public loadState(next: OnlineLearningState): void {
    this.state = {
      ...next,
      weights:
        next.weights.length === FEATURE_COLUMNS.length
          ? [...next.weights]
          : new Array<number>(FEATURE_COLUMNS.length).fill(0),
    };
  }

  public reset(): OnlineLearningState {
    this.state = {
      generation: 0,
      samples_learned: 0,
      confirmed_fraud_learned: 0,
      false_positive_learned: 0,
      learning_rate: 0.18,
      bias: 0,
      weights: new Array<number>(FEATURE_COLUMNS.length).fill(0),
      updated_at: new Date().toISOString(),
    };
    return this.getState();
  }

  /**
   * Computes the learned log-odds adjustment for a 24-dim scaled feature vector.
   */
  public computeLogOddsDelta(scaledVector: number[]): number {
    if (this.state.samples_learned === 0) return 0;
    let delta = this.state.bias;
    for (let i = 0; i < this.state.weights.length; i++) {
      const x = Math.max(Math.min(scaledVector[i] ?? 0, 5), -5);
      delta += this.state.weights[i] * x;
    }
    // Keep adaptive residual bounded so base 100-tree GBDT remains stable
    return Math.max(Math.min(delta, 4.0), -4.0);
  }

  /**
   * ===========================================================================
   * SELF-LEARNING UPDATE GATE (OFFLINE INCREMENTAL LEARNING)
   * ===========================================================================
   * Runs every time a Fraud Analyst clicks "Confirm Fraud" (trueLabel = 1) or
   * "False Positive / Legitimate" (trueLabel = 0):
   *   1. Computes the mistake: `error = trueLabel - priorProbability`
   *      - If analyst says FRAUD (1) and model guessed 0.20 -> error = +0.80
   *        (pushes weights UP so similar future transfers get a higher risk score).
   *      - If analyst says LEGIT (0) and model guessed 0.85 -> error = -0.85
   *        (pushes weights DOWN to prevent repeat false alarms).
   *   2. Updates all 24 feature weights using Stochastic Gradient Descent (SGD)
   *      with L2 regularization (l2 = 0.005) so weights never explode.
   *   3. Increments `generation` (Gen #0 -> Gen #1 -> Gen #2...) and saves to SQLite.
   * ===========================================================================
   */
  public learnFromFeedback(
    scaledVector: number[],
    baseRawLogOdds: number,
    trueLabel: 0 | 1
  ): { priorProbability: number; updatedProbability: number; state: OnlineLearningState } {
    const priorDelta = this.computeLogOddsDelta(scaledVector);
    const priorRaw = Math.max(Math.min(baseRawLogOdds + priorDelta, 500), -500);
    const priorProbability = 1.0 / (1.0 + Math.exp(-priorRaw));

    // Calculate how far off the system's prediction was from the analyst's verdict
    const error = trueLabel - priorProbability;
    const lr = this.state.learning_rate; // Default: 0.18 (step size)
    const l2 = 0.005;                    // Regularization penalty for stability

    // Adjust bias and all 24 clue weights based on the error
    this.state.bias = Math.max(Math.min(this.state.bias + lr * error * 0.5, 2.0), -2.0);
    for (let i = 0; i < this.state.weights.length; i++) {
      const x = Math.max(Math.min(scaledVector[i] ?? 0, 5), -5);
      const nextW = this.state.weights[i] + lr * (error * x - l2 * this.state.weights[i]);
      this.state.weights[i] = Number(Math.max(Math.min(nextW, 2.5), -2.5).toFixed(6));
    }

    // Advance the model generation counter so the UI shows it learned something new
    this.state.generation += 1;
    this.state.samples_learned += 1;
    if (trueLabel === 1) this.state.confirmed_fraud_learned += 1;
    else this.state.false_positive_learned += 1;
    this.state.updated_at = new Date().toISOString();

    const updatedDelta = this.computeLogOddsDelta(scaledVector);
    const updatedRaw = Math.max(Math.min(baseRawLogOdds + updatedDelta, 500), -500);
    const updatedProbability = 1.0 / (1.0 + Math.exp(-updatedRaw));

    return {
      priorProbability: Number(priorProbability.toFixed(4)),
      updatedProbability: Number(updatedProbability.toFixed(4)),
      state: this.getState(),
    };
  }
}
