-- =============================================================================
-- File: supabase/migrations/0001_extensions_and_schemas.sql
-- Purpose: ArenaX Migration 0001: Extensions & Private Schemas Ensures cryptographic UUID generation, tr...
-- Operates on Squad War database schema objects.
-- Executes transactional schema & data constraints.
-- Enforces strict privilege boundaries, idempotency & data integrity.
-- Engine: Supabase PostgreSQL (PL/pgSQL + RLS)
-- Applied chronologically via migration tooling; keeps production data safe.
-- =============================================================================

-- ArenaX Migration 0001: Extensions & Private Schemas
-- Ensures cryptographic UUID generation, trigram search indexes,
-- and an isolated `internal` schema that is NOT exposed via PostgREST.

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE SCHEMA IF NOT EXISTS internal;

-- Lock down internal schema completely from public/anon/authenticated roles.
REVOKE ALL ON SCHEMA internal FROM PUBLIC;
REVOKE ALL ON SCHEMA internal FROM anon;
REVOKE ALL ON SCHEMA internal FROM authenticated;
GRANT USAGE ON SCHEMA internal TO postgres;
GRANT USAGE ON SCHEMA internal TO service_role;
