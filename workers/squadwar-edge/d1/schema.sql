-- =============================================================================
-- File: workers/squadwar-edge/d1/schema.sql
-- Kya Kam Hai (Job): Squad War Cloudflare D1 Edge Database Schema (Free Tier: 5 GB storage, 5M row reads/day) Holds fast, temporary & derived edge data while Supabase remains the primary DB for permanent records:
-- Features Controlled: Schema objects, access policies & DB constraints
-- Tables: Creates edge_rate_limits, edge_cache, edge_security_events, edge_temp_sessions
-- Logic: DDL constraints & policies
-- Security/Perf: Indexes: idx_edge_rate_limits_reset, idx_edge_cache_expires, idx_edge_cache_category, idx_edge_security_created (+2 more)
-- Engine: Cloudflare D1 (SQLite)
-- =============================================================================

-- Squad War Cloudflare D1 Edge Database Schema (Free Tier: 5 GB storage, 5M row reads/day)
-- Holds fast, temporary & derived edge data while Supabase remains the primary DB for permanent records:
-- 1) edge_rate_limits      -> distributed API & auth throttling
-- 2) edge_cache            -> public tournaments, leaderboards, homepage/website settings & temporary API cache
-- 3) edge_security_events  -> failed logins, Turnstile blocks, rate-limit violations & security telemetry
-- 4) edge_temp_sessions    -> ephemeral trusted-device / challenge / temporary session state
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
  category TEXT NOT NULL DEFAULT 'general',
  value_json TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_edge_cache_expires
  ON edge_cache (expires_at);

CREATE INDEX IF NOT EXISTS idx_edge_cache_category
  ON edge_cache (category);

CREATE TABLE IF NOT EXISTS edge_security_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_type TEXT NOT NULL,
  path TEXT,
  country TEXT,
  ip_hash TEXT,
  actor_hash TEXT,
  details_json TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_edge_security_created
  ON edge_security_events (created_at);

CREATE INDEX IF NOT EXISTS idx_edge_security_type_created
  ON edge_security_events (event_type, created_at);

CREATE TABLE IF NOT EXISTS edge_temp_sessions (
  session_key TEXT PRIMARY KEY,
  payload_json TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_edge_temp_sessions_expires
  ON edge_temp_sessions (expires_at);
