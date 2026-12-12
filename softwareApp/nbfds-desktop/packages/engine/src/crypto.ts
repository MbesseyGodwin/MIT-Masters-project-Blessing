import crypto from "crypto";

const DEFAULT_HMAC_SECRET = "NBFDS_NDPA2023_LOCAL_OFFLINE_HMAC_KEY_V1";

/**
 * NDPA 2023 Section 39: Irreversible SHA-256 HMAC cryptographic tokenization
 * so plaintext BVNs, NINs, and 10-digit NUBANs are never persisted in SQLite or logs.
 */
export function tokenizeIdentifier(rawValue: string, secret = DEFAULT_HMAC_SECRET): string {
  const normalized = rawValue.trim().toUpperCase();
  if (normalized.startsWith("TOK_")) return normalized;
  const digest = crypto.createHmac("sha256", secret).update(normalized).digest("hex").slice(0, 24).toUpperCase();
  return `TOK_${digest}`;
}

export function maskIdentifier(rawValue: string): string {
  const clean = rawValue.trim();
  if (clean.length <= 4) return "****";
  return `${clean.slice(0, 3)}****${clean.slice(-4)}`;
}
