# Nigerian Regulatory & Data Protection Compliance Guide

1. **CBN Risk-Based Cybersecurity Framework (July 1, 2024):** Real-time continuous monitoring, sub-100ms NIBSS NIP SLA enforcement, and full auditability of all payment authorizations.
2. **CBN BVN Operations & Watchlist Circular (March 2026 Addendum):** Native 24-hour Temporary Fraud Watchlist (`RULE_01_BVN_WATCHLIST`) with automatic expiry timestamps and instant Layer-1 enforcement.
3. **NDPA 2023 Section 37 (Automated Decision Explainability):** Every `STEP_UP_CHALLENGE` and `DECLINE` decision generates plain-language local attribution rationales and routes into a human-in-the-loop Fraud Analyst review queue.
4. **NDPA 2023 Section 39 (PII Protection):** Plaintext BVNs and 10-digit NUBAN account numbers are irreversibly tokenized via SHA-256 HMAC (`TOK_...`) prior to SQLite storage or audit logging.
5. **Cybercrimes (Prohibition, Prevention, etc.) Act (2015, amended 2024):** Immutable WAL-mode SQLite `audit_logs` table with one-click CSV/JSON forensic export.
