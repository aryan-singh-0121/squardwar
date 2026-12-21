-- =============================================================================
-- File: supabase/migrations/0040_email_log_status_and_retry.sql
-- Kya Kam Hai (Job): Migration 0040: Allow retry-safe payment webhook lifecycle states on email_payment_logs ALTER TABLE public.email_payment_logs
-- Features Controlled: Schema objects, access policies & DB constraints
-- Tables: Alters public.email_payment_logs
-- Logic: DDL constraints & policies
-- Security/Perf: Transaction-safe least-privilege execution
-- Engine: Supabase PostgreSQL (PL/pgSQL + RLS)
-- =============================================================================

-- Migration 0040: Allow retry-safe payment webhook lifecycle states on email_payment_logs

ALTER TABLE public.email_payment_logs
  DROP CONSTRAINT IF EXISTS email_payment_logs_match_status_check;

ALTER TABLE public.email_payment_logs
  ADD CONSTRAINT email_payment_logs_match_status_check
  CHECK (match_status IN ('processing', 'matched', 'unmatched', 'manual_review', 'failed', 'duplicate'));
