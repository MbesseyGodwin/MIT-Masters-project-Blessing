# NBFDS System Architecture

## 5-Layer Hybrid Offline Architecture
1. **Ingestion Layer:** Validates incoming payloads across all 6 Nigerian payment channels (`NIP_MOBILE`, `NIP_WEB`, `USSD`, `POS`, `ATM`, `BRANCH`) via Zod schemas and accepts Telco SIM-Swap webhooks.
2. **Contextual Feature Store:** Extracts and scales 24 behavioral predictors in memory (`amount_log`, `balance_depletion_ratio`, `velocity_1h/24h`, `sim_swap_within_48h`, `sim_swap_ussd_risk`, `nocturnal_drain_risk`, `device_anomaly`, `location_anomaly`, etc.).
3. **Layer 1 Deterministic Policy Rules:** Evaluates 5 statutory CBN/NCC rules in `< 2 ms`, bypassing ML on instant declines (e.g., active BVN Watchlist match or Tier-1 > ₦50,000).
4. **Layer 2 ML Scoring Engine:** Evaluates the exported 100-tree `HistGradientBoostingClassifier` (`model_artifact.json`) in pure TypeScript (`< 1 ms`), with graceful fallback to heuristic safety rules if ML is unavailable.
5. **Layer 3 Decision Triage & Explainability (XAI):** Maps probability to `APPROVE (< 0.35)`, `STEP_UP_CHALLENGE (0.35–0.70)`, or `DECLINE (>= 0.70)`, emits local SHAP-style plain-language attribution factors, and persists tokenized audit logs to embedded SQLite.
