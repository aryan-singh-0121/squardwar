-- =============================================================================
-- File: supabase/migrations/20261219_sharded_treasury_cap_no_global_lock.sql
-- Kya Kam Hai (Job): Squad War Migration 20261219: Sharded Treasury 10,000 Hard Cap (No Global Credit Lock) Eliminates the global pg_advisory_xact_lock(720020) and full token_wallets SUM() scan
-- Features Controlled: Dual-token ledger, 10k admin pool & atomic balance updates
-- Tables: Creates public.treasury_shard_caps
-- Logic: RPCs/Functions: public.enforce_treasury_10000_cap
-- Security/Perf: Transaction-safe least-privilege execution
-- Engine: Supabase PostgreSQL (PL/pgSQL + RLS)
-- =============================================================================

-- Squad War Migration 20261219: Sharded Treasury 10,000 Hard Cap (No Global Credit Lock)
-- Eliminates the global pg_advisory_xact_lock(720020) and full token_wallets SUM() scan
-- from normal wallet credit operations using 16 hash-sharded quota buckets, falling back to
-- cross-shard headroom rebalancing only when a single shard exhausts its slice or hits 10,000.

CREATE TABLE IF NOT EXISTS public.treasury_shard_caps (
  shard_id SMALLINT PRIMARY KEY CHECK (shard_id >= 0 AND shard_id < 16),
  a_used BIGINT NOT NULL DEFAULT 0 CHECK (a_used >= 0),
  a_cap BIGINT NOT NULL DEFAULT 625 CHECK (a_cap >= 0 AND a_cap <= 10000),
  ar_used BIGINT NOT NULL DEFAULT 0 CHECK (ar_used >= 0),
  ar_cap BIGINT NOT NULL DEFAULT 625 CHECK (ar_cap >= 0 AND ar_cap <= 10000),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.treasury_shard_caps ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.treasury_shard_caps FROM PUBLIC, anon, authenticated;

-- Serialize seeding once during migration so initial shard totals match live wallets accurately.
DO $$
DECLARE
  v_total_a BIGINT := 0;
  v_total_ar BIGINT := 0;
  v_free_a BIGINT := 0;
  v_free_ar BIGINT := 0;
  v_base_a BIGINT := 0;
  v_rem_a BIGINT := 0;
  v_base_ar BIGINT := 0;
  v_rem_ar BIGINT := 0;
BEGIN
  PERFORM pg_advisory_xact_lock(720020);

  INSERT INTO public.treasury_shard_caps (shard_id, a_used, a_cap, ar_used, ar_cap)
  SELECT gs, 0, 625, 0, 625
  FROM generate_series(0, 15) AS gs
  ON CONFLICT (shard_id) DO NOTHING;

  WITH wallet_by_shard AS (
    SELECT
      ((hashtext(user_id::text)::bigint % 16) + 16) % 16 AS shard_id,
      COALESCE(SUM(GREATEST(0, COALESCE(balance, 0)::bigint) + GREATEST(0, COALESCE(reserved_balance, 0)::bigint)), 0) AS sum_a,
      COALESCE(SUM(GREATEST(0, COALESCE(ar_balance, 0)::bigint)), 0) AS sum_ar
    FROM public.token_wallets
    GROUP BY 1
  )
  UPDATE public.treasury_shard_caps c
  SET a_used = COALESCE(w.sum_a, 0),
      ar_used = COALESCE(w.sum_ar, 0),
      updated_at = now()
  FROM (
    SELECT gs AS shard_id, COALESCE(ws.sum_a, 0) AS sum_a, COALESCE(ws.sum_ar, 0) AS sum_ar
    FROM generate_series(0, 15) AS gs
    LEFT JOIN wallet_by_shard ws ON ws.shard_id = gs
  ) w
  WHERE c.shard_id = w.shard_id;

  SELECT COALESCE(SUM(a_used), 0), COALESCE(SUM(ar_used), 0)
  INTO v_total_a, v_total_ar
  FROM public.treasury_shard_caps;

  v_free_a := GREATEST(0, 10000 - v_total_a);
  v_free_ar := GREATEST(0, 10000 - v_total_ar);
  v_base_a := v_free_a / 16;
  v_rem_a := v_free_a % 16;
  v_base_ar := v_free_ar / 16;
  v_rem_ar := v_free_ar % 16;

  UPDATE public.treasury_shard_caps
  SET a_cap = a_used + v_base_a + CASE WHEN shard_id < v_rem_a THEN 1 ELSE 0 END,
      ar_cap = ar_used + v_base_ar + CASE WHEN shard_id < v_rem_ar THEN 1 ELSE 0 END,
      updated_at = now();
END $$;

CREATE OR REPLACE FUNCTION public.enforce_treasury_10000_cap()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID := CASE WHEN TG_OP = 'DELETE' THEN OLD.user_id ELSE NEW.user_id END;
  v_shard SMALLINT := (((hashtext(v_user_id::text)::bigint % 16) + 16) % 16)::smallint;
  v_old_a BIGINT := CASE
    WHEN TG_OP IN ('UPDATE', 'DELETE')
      THEN GREATEST(0, COALESCE(OLD.balance, 0)::bigint) + GREATEST(0, COALESCE(OLD.reserved_balance, 0)::bigint)
    ELSE 0
  END;
  v_new_a BIGINT := CASE
    WHEN TG_OP IN ('INSERT', 'UPDATE')
      THEN GREATEST(0, COALESCE(NEW.balance, 0)::bigint) + GREATEST(0, COALESCE(NEW.reserved_balance, 0)::bigint)
    ELSE 0
  END;
  v_old_ar BIGINT := CASE
    WHEN TG_OP IN ('UPDATE', 'DELETE') THEN GREATEST(0, COALESCE(OLD.ar_balance, 0)::bigint)
    ELSE 0
  END;
  v_new_ar BIGINT := CASE
    WHEN TG_OP IN ('INSERT', 'UPDATE') THEN GREATEST(0, COALESCE(NEW.ar_balance, 0)::bigint)
    ELSE 0
  END;
  v_delta_a BIGINT := v_new_a - v_old_a;
  v_delta_ar BIGINT := v_new_ar - v_old_ar;
  v_shard_a_used BIGINT;
  v_shard_a_cap BIGINT;
  v_shard_ar_used BIGINT;
  v_shard_ar_cap BIGINT;
  v_need_a BIGINT := 0;
  v_need_ar BIGINT := 0;
  v_gained_a BIGINT := 0;
  v_gained_ar BIGINT := 0;
  v_give_a BIGINT := 0;
  v_give_ar BIGINT := 0;
  v_total_a BIGINT := 0;
  v_total_ar BIGINT := 0;
  v_donor RECORD;
BEGIN
  IF v_delta_a = 0 AND v_delta_ar = 0 THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;

  -- Debits / deletes only release shard budget without acquiring any global lock.
  IF v_delta_a <= 0 AND v_delta_ar <= 0 THEN
    UPDATE public.treasury_shard_caps
    SET a_used = GREATEST(0, a_used + v_delta_a),
        ar_used = GREATEST(0, ar_used + v_delta_ar),
        updated_at = now()
    WHERE shard_id = v_shard;

    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;

  -- Fast path: single-row atomic update within this shard's pre-allocated cap slice.
  UPDATE public.treasury_shard_caps
  SET a_used = GREATEST(0, a_used + v_delta_a),
      ar_used = GREATEST(0, ar_used + v_delta_ar),
      updated_at = now()
  WHERE shard_id = v_shard
    AND (v_delta_a <= 0 OR a_used + v_delta_a <= a_cap)
    AND (v_delta_ar <= 0 OR ar_used + v_delta_ar <= ar_cap);

  IF FOUND THEN
    RETURN NEW;
  END IF;

  -- Slow path (rare): only runs when this shard exhausted its quota slice or approaches 10,000.
  PERFORM pg_advisory_xact_lock(720020);

  SELECT a_used, a_cap, ar_used, ar_cap
  INTO v_shard_a_used, v_shard_a_cap, v_shard_ar_used, v_shard_ar_cap
  FROM public.treasury_shard_caps
  WHERE shard_id = v_shard
  FOR UPDATE;

  v_need_a := CASE WHEN v_delta_a > 0 THEN GREATEST(0, (v_shard_a_used + v_delta_a) - v_shard_a_cap) ELSE 0 END;
  v_need_ar := CASE WHEN v_delta_ar > 0 THEN GREATEST(0, (v_shard_ar_used + v_delta_ar) - v_shard_ar_cap) ELSE 0 END;

  IF v_need_a > 0 OR v_need_ar > 0 THEN
    -- Pass 1: borrow spare headroom without waiting on concurrent fast-path shard updates.
    FOR v_donor IN
      SELECT shard_id, a_used, a_cap, ar_used, ar_cap
      FROM public.treasury_shard_caps
      WHERE shard_id <> v_shard
        AND ((v_need_a > 0 AND a_cap > a_used) OR (v_need_ar > 0 AND ar_cap > ar_used))
      ORDER BY (a_cap - a_used) + (ar_cap - ar_used) DESC
      FOR UPDATE SKIP LOCKED
    LOOP
      v_give_a := CASE WHEN v_need_a > 0 THEN LEAST(v_need_a, GREATEST(0, v_donor.a_cap - v_donor.a_used)) ELSE 0 END;
      v_give_ar := CASE WHEN v_need_ar > 0 THEN LEAST(v_need_ar, GREATEST(0, v_donor.ar_cap - v_donor.ar_used)) ELSE 0 END;

      IF v_give_a > 0 OR v_give_ar > 0 THEN
        UPDATE public.treasury_shard_caps
        SET a_cap = a_cap - v_give_a,
            ar_cap = ar_cap - v_give_ar,
            updated_at = now()
        WHERE shard_id = v_donor.shard_id;

        v_gained_a := v_gained_a + v_give_a;
        v_gained_ar := v_gained_ar + v_give_ar;
        v_need_a := v_need_a - v_give_a;
        v_need_ar := v_need_ar - v_give_ar;
      END IF;

      EXIT WHEN v_need_a <= 0 AND v_need_ar <= 0;
    END LOOP;

    -- Pass 2: if spare capacity was temporarily locked by another shard's tx, wait deterministically.
    IF v_need_a > 0 OR v_need_ar > 0 THEN
      FOR v_donor IN
        SELECT shard_id, a_used, a_cap, ar_used, ar_cap
        FROM public.treasury_shard_caps
        WHERE shard_id <> v_shard
          AND ((v_need_a > 0 AND a_cap > a_used) OR (v_need_ar > 0 AND ar_cap > ar_used))
        ORDER BY shard_id ASC
        FOR UPDATE
      LOOP
        v_give_a := CASE WHEN v_need_a > 0 THEN LEAST(v_need_a, GREATEST(0, v_donor.a_cap - v_donor.a_used)) ELSE 0 END;
        v_give_ar := CASE WHEN v_need_ar > 0 THEN LEAST(v_need_ar, GREATEST(0, v_donor.ar_cap - v_donor.ar_used)) ELSE 0 END;

        IF v_give_a > 0 OR v_give_ar > 0 THEN
          UPDATE public.treasury_shard_caps
          SET a_cap = a_cap - v_give_a,
              ar_cap = ar_cap - v_give_ar,
              updated_at = now()
          WHERE shard_id = v_donor.shard_id;

          v_gained_a := v_gained_a + v_give_a;
          v_gained_ar := v_gained_ar + v_give_ar;
          v_need_a := v_need_a - v_give_a;
          v_need_ar := v_need_ar - v_give_ar;
        END IF;

        EXIT WHEN v_need_a <= 0 AND v_need_ar <= 0;
      END LOOP;
    END IF;
  END IF;

  IF v_delta_a > 0 AND (v_shard_a_used + v_delta_a) > (v_shard_a_cap + v_gained_a) THEN
    SELECT COALESCE(SUM(a_used), 0) + v_delta_a INTO v_total_a FROM public.treasury_shard_caps;
    RAISE EXCEPTION 'TREASURY_A_CAP_EXCEEDED: Fixed 10,000 A Token pool exceeded (attempted total: %)', v_total_a;
  END IF;

  IF v_delta_ar > 0 AND (v_shard_ar_used + v_delta_ar) > (v_shard_ar_cap + v_gained_ar) THEN
    SELECT COALESCE(SUM(ar_used), 0) + v_delta_ar INTO v_total_ar FROM public.treasury_shard_caps;
    RAISE EXCEPTION 'TREASURY_AR_CAP_EXCEEDED: Fixed 10,000 AR Token pool exceeded (attempted total: %)', v_total_ar;
  END IF;

  UPDATE public.treasury_shard_caps
  SET a_cap = a_cap + v_gained_a,
      ar_cap = ar_cap + v_gained_ar,
      a_used = GREATEST(0, a_used + v_delta_a),
      ar_used = GREATEST(0, ar_used + v_delta_ar),
      updated_at = now()
  WHERE shard_id = v_shard;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_treasury_10000_cap() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_enforce_treasury_10000_cap ON public.token_wallets;
CREATE TRIGGER trg_enforce_treasury_10000_cap
  AFTER INSERT OR UPDATE OF balance, reserved_balance, ar_balance OR DELETE
  ON public.token_wallets
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_treasury_10000_cap();
