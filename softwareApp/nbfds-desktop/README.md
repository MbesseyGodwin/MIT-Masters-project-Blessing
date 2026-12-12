# NBFDS — Nigerian Banking Fraud Detection System (Offline Full-Stack Desktop Monorepo)

A self-contained, 100% offline **TypeScript + SQLite + Electron** desktop application implementing the **Nigerian Banking Fraud Detection System (NBFDS)** hybrid architecture (Deterministic CBN Rules + Exported 100-Tree `HistGradientBoostingClassifier` + Local SHAP Explainability).

## Key Highlights
- **Single Monorepo:** Shared types/schemas (`@nbfds/shared`), offline pure-TS ML & rules engine (`@nbfds/engine`), embedded WAL-mode SQLite database (`@nbfds/database`), embedded Fastify local REST API (`@nbfds/api`), and Electron + React + Tailwind + `lucide-react` desktop app (`@nbfds/desktop`).
- **Zero Manual Setup for End Users:** Packaged as a single installer/executable (`.dmg` on macOS, `.exe` on Windows, `.AppImage` on Linux). On first launch, the app automatically initializes SQLite in the OS userData folder, runs migrations, seeds default CBN rules, 24h BVN watchlist tokens, local roles, and sample transactions.
- **100% Offline Operation:** No external API, cloud database, or Python runtime required on customer machines.
- **Regulatory Native:** Implements CBN March 2026 24-Hour Temporary BVN Watchlist, KYC Tier-1 ₦50,000 cap, NDPA 2023 Sec. 37 explainability, NDPA 2023 Sec. 39 SHA-256 HMAC PII tokenization, and Cybercrimes Act (2015/2024) immutable audit logs.

## Default Offline Operator Accounts
| Role (UML Actor) | Username | Password |
| :--- | :--- | :--- |
| Fraud Analyst | `analyst` | `analyst123` |
| Risk & Compliance Officer | `compliance` | `compliance123` |

## Development & Packaging Commands
```bash
# Install all workspace dependencies
npm install

# Build all packages & desktop renderer/electron bundles
npm run build

# Run automated Vitest suites (engine, SQLite database, embedded API)
npm test

# Launch desktop app locally
npm run dev

# Package single executable installer
npm run package:mac    # macOS .dmg & .zip
npm run package:win    # Windows .exe (NSIS + portable)
npm run package:linux  # Linux .AppImage
```

## Documentation
- [CHANGELOG.md](./CHANGELOG.md) — Versioned release & schema change history
- [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) — 5-layer hybrid architecture & offline ML parity
- [docs/API_REFERENCE.md](./docs/API_REFERENCE.md) — Embedded localhost REST API & Electron IPC contracts
- [docs/COMPLIANCE_NDPA_CBN.md](./docs/COMPLIANCE_NDPA_CBN.md) — CBN & NDPA 2023 regulatory mapping
- [docs/USER_GUIDE.md](./docs/USER_GUIDE.md) — Fraud Analyst & Risk/Compliance Officer operational guide
