-- =============================================================================
-- File: supabase/migrations/20261220_fix_withdrawal_amount_multiple_50_check.sql
-- Kya Kam Hai (Job): Squad War Migration 20261220: Align withdrawal_requests table CHECK constraint with 50 A minimum & multiples of 50 Migration 0006 left CHECK (amount > 100 AND (amount % 100) = 0), rejecting valid 50, 100, and 150 A withdrawals
-- Features Controlled: Withdrawal rules, multiples of 50 & paid transition checks
-- Tables: Alters public.withdrawal_requests
-- Logic: DDL constraints & policies
-- Security/Perf: Transaction-safe least-privilege execution
-- Engine: Supabase PostgreSQL (PL/pgSQL + RLS)
-- =============================================================================

-- Squad War Migration 20261220: Align withdrawal_requests table CHECK constraint with 50 A minimum & multiples of 50
-- Migration 0006 left CHECK (amount > 100 AND (amount % 100) = 0), rejecting valid 50, 100, and 150 A withdrawals
-- after request_token_withdrawal (0010/0024) and app validation switched to >= 50 in multiples of 50.

ALTER TABLE public.withdrawal_requests
  DROP CONSTRAINT IF EXISTS withdrawal_requests_amount_multiple_check;

ALTER TABLE public.withdrawal_requests
  ADD CONSTRAINT withdrawal_requests_amount_multiple_check
  CHECK (amount >= 50 AND (amount % 50) = 0) NOT VALID;
