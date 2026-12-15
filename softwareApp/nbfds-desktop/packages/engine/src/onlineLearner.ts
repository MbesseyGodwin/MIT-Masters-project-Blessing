// File: softwareApp/nbfds-desktop/packages/engine/src/onlineLearner.ts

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
   * HOW THE APP LEARNS FROM BANK STAFF FEEDBACK (SELF-LEARNING)
   * ===========================================================================
   * Runs every time a bank fraud officer clicks "Confirm Fraud" (1) or
   * "False Alarm / Normal Transfer" (0):
   *   1. Checks how wrong the software's guess was:
   *      - If the officer says "This WAS fraud" (1) and the app only guessed 20%,
   *        the app raises the importance of those clues so it catches similar
   *        scams next time.
   *      - If the officer says "This was NORMAL" (0) and the app guessed 85%,
   *        the app lowers the importance of those clues to stop false alarms.
   *   2. Saves the updated lesson to the local database and increases the
   *      Model Generation number (Gen #0 -> Gen #1 -> Gen #2...).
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

    // Measure the gap between the officer's real answer and the app's guess
    const error = trueLabel - priorProbability;
    const lr = this.state.learning_rate; // How fast the app learns from each click
    const l2 = 0.005;                    // Small brake so numbers stay balanced

    // Nudge each of the 24 clue weights up or down based on the mistake
    this.state.bias = Math.max(Math.min(this.state.bias + lr * error * 0.5, 2.0), -2.0);
    for (let i = 0; i < this.state.weights.length; i++) {
      const x = Math.max(Math.min(scaledVector[i] ?? 0, 5), -5);
      const nextW = this.state.weights[i] + lr * (error * x - l2 * this.state.weights[i]);
      this.state.weights[i] = Number(Math.max(Math.min(nextW, 2.5), -2.5).toFixed(6));
    }

    // Move up to the next learning generation (shown live in the app header)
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
