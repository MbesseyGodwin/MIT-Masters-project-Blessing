# Changelog

All notable changes to the **NBFDS Offline Desktop Application** are documented in this file and mirrored inside the embedded SQLite `system_changelog` table.

## [1.0.0] - 2026-11-29
### Added
- **ML Engine (`@nbfds/engine`):** Exported trained scikit-learn 100-tree `HistGradientBoostingClassifier` & `StandardScaler` to `model_artifact.json` (max parity diff `3e-10`), running natively in TypeScript with sub-5 ms latency and zero Python dependency.
- **Compliance & Rules:** Implemented all 5 Layer-1 statutory CBN rules (`RULE_01_BVN_WATCHLIST`, `RULE_02_TIER1_LIMIT`, `RULE_03_SIM_SWAP_USSD`, `RULE_04_FOREIGN_NOCTURNAL`, `RULE_05_FAILED_PINS`), Layer-3 tri-band triage (`0.35` / `0.70`), Telco SIM-Swap webhook simulator, and NDPA 2023 Sec. 39 SHA-256 HMAC tokenization.
- **Embedded SQLite (`@nbfds/database`):** Zero-config WAL-mode SQLite database with auto-migrations, first-launch seeding, alert triage queue, CBN 24-hour temporary BVN watchlist, immutable `audit_logs` with before/after configuration diffs, `system_changelog`, and `batch_jobs`.
- **Embedded REST API (`@nbfds/api`):** Localhost Fastify microservice exposing `GET /health`, `POST /api/v1/score_transaction`, `POST /api/v1/telco/sim_swap`, and analytics/audit endpoints.
- **Desktop UI (`@nbfds/desktop`):** Electron + React 19 + Tailwind CSS + custom inline CSS + `lucide-react` SOC workspace with modal-first alerts/flags/warnings/confirmations, reusable UI/domain component library, 7 operational pages, and offline documentation center.
- **Single-Executable Packaging:** Configured `electron-builder` for macOS (`.dmg`), Windows (`.exe` NSIS/portable), and Linux (`.AppImage`).
