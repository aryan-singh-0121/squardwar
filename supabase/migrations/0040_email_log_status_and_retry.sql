-- =============================================================================
-- File: supabase/migrations/0040_email_log_status_and_retry.sql
-- Purpose: Migration 0040: Allow retry-safe payment webhook lifecycle states on email_payment_logs ALTER...
-- Alters tables: public.email_payment_logs.
-- Executes transactional schema & data constraints.
-- Enforces strict privilege boundaries, idempotency & data integrity.
-- Engine: Supabase PostgreSQL (PL/pgSQL + RLS)
-- Applied chronologically via migration tooling; keeps production data safe.
-- =============================================================================

-- Migration 0040: Allow retry-safe payment webhook lifecycle states on email_payment_logs

ALTER TABLE public.email_payment_logs
  DROP CONSTRAINT IF EXISTS email_payment_logs_match_status_check;

ALTER TABLE public.email_payment_logs
  ADD CONSTRAINT email_payment_logs_match_status_check
  CHECK (match_status IN ('processing', 'matched', 'unmatched', 'manual_review', 'failed', 'duplicate'));
