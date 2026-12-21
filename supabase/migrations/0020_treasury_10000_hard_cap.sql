-- =============================================================================
-- File: supabase/migrations/0020_treasury_10000_hard_cap.sql
-- Kya Kam Hai (Job): ArenaX Migration 0020: Hard-Cap Treasury Reserve Guard (Fixed 10,000 A Tokens + 10,000 AR Tokens) Prevents any RPC, API race condition, or manual SQL credit from minting above 10,000 A or 10,000 AR circulating supply.
-- Features Controlled: Dual-token ledger, 10k admin pool & atomic balance updates
-- Tables: Core schema helpers/seed
-- Logic: RPCs/Functions: public.enforce_treasury_10000_cap
-- Security/Perf: Transaction-safe least-privilege execution
-- Engine: Supabase PostgreSQL (PL/pgSQL + RLS)
-- =============================================================================

-- ArenaX Migration 0020: Hard-Cap Treasury Reserve Guard (Fixed 10,000 A Tokens + 10,000 AR Tokens)
-- Prevents any RPC, API race condition, or manual SQL credit from minting above 10,000 A or 10,000 AR circulating supply.

CREATE OR REPLACE FUNCTION public.enforce_treasury_10000_cap()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_delta_a NUMERIC := (COALESCE(NEW.balance, 0) + COALESCE(NEW.reserved_balance, 0))
    - CASE WHEN TG_OP = 'UPDATE' THEN (COALESCE(OLD.balance, 0) + COALESCE(OLD.reserved_balance, 0)) ELSE 0 END;
  v_delta_ar NUMERIC := COALESCE(NEW.ar_balance, 0)
    - CASE WHEN TG_OP = 'UPDATE' THEN COALESCE(OLD.ar_balance, 0) ELSE 0 END;
  v_total_a NUMERIC;
  v_total_ar NUMERIC;
BEGIN
  -- Only serialize and enforce when balances increase (spending/debits return tokens to vault)
  IF v_delta_a <= 0 AND v_delta_ar <= 0 THEN
    RETURN NEW;
  END IF;

  PERFORM pg_advisory_xact_lock(720020);

  IF v_delta_a > 0 THEN
    SELECT
      COALESCE(SUM(COALESCE(balance, 0) + COALESCE(reserved_balance, 0)), 0)
    INTO v_total_a
    FROM public.token_wallets
    WHERE user_id <> NEW.user_id;

    v_total_a := v_total_a + COALESCE(NEW.balance, 0) + COALESCE(NEW.reserved_balance, 0);
    IF v_total_a > 10000 THEN
      RAISE EXCEPTION 'TREASURY_A_CAP_EXCEEDED: Fixed 10,000 A Token pool exceeded (attempted total: %)', v_total_a;
    END IF;
  END IF;

  IF v_delta_ar > 0 THEN
    SELECT
      COALESCE(SUM(COALESCE(ar_balance, 0)), 0)
    INTO v_total_ar
    FROM public.token_wallets
    WHERE user_id <> NEW.user_id;

    v_total_ar := v_total_ar + COALESCE(NEW.ar_balance, 0);
    IF v_total_ar > 10000 THEN
      RAISE EXCEPTION 'TREASURY_AR_CAP_EXCEEDED: Fixed 10,000 AR Token pool exceeded (attempted total: %)', v_total_ar;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_treasury_10000_cap ON public.token_wallets;
CREATE TRIGGER trg_enforce_treasury_10000_cap
  BEFORE INSERT OR UPDATE OF balance, reserved_balance, ar_balance
  ON public.token_wallets
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_treasury_10000_cap();
