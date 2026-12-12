# NBFDS Desktop User Guide

## First Launch (Zero Manual Setup)
Double-click the installed **NBFDS Fraud Detection** application. On first launch, it automatically creates `nbfds.db` in your OS Application Data folder, runs schema migrations, seeds default rules and sample Nigerian transactions, and starts the offline scoring engine.

## Workspaces
1. **Operations Dashboard:** Monitor live KPIs, channel fraud breakdowns, latency vs. 100 ms CBN SLA, and toggle the offline **Live Stream Simulator**.
2. **Transaction Scorer:** Test one-click presets for all 5 Nigerian fraud typologies, simulate a **Telco SIM-Swap Webhook**, test **Graceful Fallback**, and inspect the live SHAP attribution chart.
3. **Alert Triage Queue:** Click any flagged transaction to open the investigation modal, review all 24 features, trigger Step-Up Auth, mark False Positive, or Confirm Fraud & escalate BVN to the 24-hour CBN Watchlist.
4. **Watchlist & Rules:** Toggle Layer-1 CBN rules, tune Layer-3 tri-band thresholds (`0.35`/`0.70`), and manage the 24-hour Temporary BVN Watchlist (every edit records an automatic before/after audit diff).
5. **Batch & Benchmarks:** Upload CSV/JSON transaction files or run the 200-txn offline benchmark, and inspect Chapter 5 comparative model metrics.
6. **Audit & Change-Log:** Search immutable NDPA/CBN audit logs, click any row to inspect structured before/after diffs, export CSV/JSON reports, and track versioned change-log entries.
7. **Offline Docs & API:** Browse built-in documentation and test the embedded `127.0.0.1:4789` REST endpoints live.
