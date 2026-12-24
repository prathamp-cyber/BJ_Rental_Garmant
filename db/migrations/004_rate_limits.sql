-- 004_rate_limits.sql
-- Shared fixed-window rate-limiting counters backed by PostgreSQL.
-- Only HMAC-SHA256 keyed hashes are persisted in `key` (never raw IPs or emails).

CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  window_start TIMESTAMPTZ NOT NULL,
  reset_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rate_limits_reset_at ON rate_limits (reset_at);
