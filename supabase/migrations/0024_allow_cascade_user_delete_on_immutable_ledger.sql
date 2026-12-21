-- =============================================================================
-- File: supabase/migrations/0024_allow_cascade_user_delete_on_immutable_ledger.sql
-- Kya Kam Hai (Job): Squad War Migration 0024: Allow auth.users / profiles ON DELETE CASCADE to purge child ledger rows
-- Features Controlled: Schema objects, access policies & DB constraints
-- Tables: Core schema helpers/seed
-- Logic: RPCs/Functions: public.prevent_ledger_mutation
-- Security/Perf: Transaction-safe least-privilege execution
-- Engine: Supabase PostgreSQL (PL/pgSQL + RLS)
-- =============================================================================

-- =============================================================================
-- Squad War Migration 0024:
-- Allow auth.users / profiles ON DELETE CASCADE to purge child ledger rows
-- during Super Admin / test user account deletion, while still blocking any
-- direct UPDATE or DELETE of ledger rows for active accounts.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.prevent_ledger_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  IF TG_OP = 'DELETE' AND NOT EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.id = OLD.user_id
  ) THEN
    RETURN OLD;
  END IF;

  RAISE EXCEPTION 'IMMUTABLE_LEDGER: Historical financial ledger entries cannot be modified or deleted.';
END;
$$;
