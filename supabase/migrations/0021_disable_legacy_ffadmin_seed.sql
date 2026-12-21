-- =============================================================================
-- File: supabase/migrations/0021_disable_legacy_ffadmin_seed.sql
-- Kya Kam Hai (Job): Squad War Migration 0021: Disable legacy 0007 database-seeded ffadmin credentials & revoke old DB login RPC.
-- Features Controlled: Schema objects, access policies & DB constraints
-- Tables: Core schema helpers/seed
-- Logic: DDL constraints & policies
-- Security/Perf: Transaction-safe least-privilege execution
-- Engine: Supabase PostgreSQL (PL/pgSQL + RLS)
-- =============================================================================

-- =============================================================================
-- Squad War Migration 0021:
-- Disable legacy 0007 database-seeded ffadmin credentials & revoke old DB login RPC.
-- Master Admin login strictly requires explicitly configured env credentials
-- (FFADMIN_USERNAME, FFADMIN_PASSWORD, FFADMIN_PASSCODE).
-- =============================================================================

UPDATE public.ffadmin_vault
SET is_active = false;

REVOKE ALL ON FUNCTION public.verify_ffadmin_db_login(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
DROP FUNCTION IF EXISTS public.verify_ffadmin_db_login(TEXT, TEXT, TEXT, TEXT);
