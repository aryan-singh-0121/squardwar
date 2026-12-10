-- Squad War Cloudflare D1 Edge Database Schema (Free Tier: 5 GB storage, 5M row reads/day)
-- Apply locally:  npx wrangler d1 execute squadwar-edge-db --local --file=d1/schema.sql
-- Apply remotely: npx wrangler d1 execute squadwar-edge-db --remote --file=d1/schema.sql

CREATE TABLE IF NOT EXISTS edge_rate_limits (
  rl_key TEXT PRIMARY KEY,
  hit_count INTEGER NOT NULL DEFAULT 1,
  reset_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_edge_rate_limits_reset
  ON edge_rate_limits (reset_at);

CREATE TABLE IF NOT EXISTS edge_cache (
  cache_key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_edge_cache_expires
  ON edge_cache (expires_at);

CREATE TABLE IF NOT EXISTS edge_security_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_type TEXT NOT NULL,
  path TEXT,
  country TEXT,
  ip_hash TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_edge_security_created
  ON edge_security_events (created_at);
