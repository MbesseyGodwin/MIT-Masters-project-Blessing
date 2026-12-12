# Embedded Local REST API & IPC Reference

When the NBFDS desktop application starts, it automatically launches an offline Fastify REST server bound to `http://127.0.0.1:4789` (falling back to an available local port if 4789 is busy).

## Endpoints
- `GET /health` — Returns service health, ML model metadata, and SQLite database path.
- `POST /api/v1/score_transaction` — Validates a Nigerian banking transaction payload, executes Layers 1–3, persists to SQLite, and returns decision, risk score, explanations, attributions, pipeline trace, and latency (ms).
- `POST /api/v1/telco/sim_swap` — Registers a 48-hour SIM-swap vulnerability flag for an account or BVN.
- `GET /api/v1/analytics` — Aggregated dashboard telemetry.
- `GET /api/v1/alerts` — Flagged transactions queue.
- `GET /api/v1/watchlist` — Active & historical CBN BVN watchlist entries.
- `GET /api/v1/rules` — Layer-1 rules and Layer-3 threshold configuration.
- `GET /api/v1/audit` — Immutable NDPA/CBN audit trail.
- `GET /api/v1/changelog` — Versioned system change-log.
