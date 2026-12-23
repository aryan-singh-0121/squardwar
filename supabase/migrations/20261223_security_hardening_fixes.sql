-- Migration: 20261223_security_hardening_fixes.sql
-- Purpose: Harden Postgres RLS, column privileges, SECURITY DEFINER RPC guards,
-- free-access-code grants, staff quota atomic refunds, and tournament entry checks
-- with 0% functional impact on legitimate player and admin workflows.

-- ---------------------------------------------------------------------------
-- 1. Guard helper functions against cross-user UUID oracle probing
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_admin(p_user_id uuid DEFAULT auth.uid())
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.profiles p ON p.id = ur.user_id
    WHERE ur.user_id = p_user_id
      AND ur.role IN ('super_admin', 'tournament_manager', 'moderator')
      AND p.account_status = 'active'
      AND p_user_id IS NOT NULL
      AND (
        p_user_id = (SELECT auth.uid())
        OR current_user IN ('postgres', 'supabase_admin', 'service_role')
        OR COALESCE(auth.role(), '') = 'service_role'
      )
  );
$function$;

CREATE OR REPLACE FUNCTION public.has_role(p_role text, p_user_id uuid DEFAULT auth.uid())
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.profiles p ON p.id = ur.user_id
    WHERE ur.user_id = p_user_id
      AND ur.role = p_role
      AND p.account_status = 'active'
      AND p_user_id IS NOT NULL
      AND (
        p_user_id = (SELECT auth.uid())
        OR current_user IN ('postgres', 'supabase_admin', 'service_role')
        OR COALESCE(auth.role(), '') = 'service_role'
      )
  );
$function$;

CREATE OR REPLACE FUNCTION public.is_account_active(p_user_id uuid DEFAULT auth.uid())
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = p_user_id
      AND account_status = 'active'
      AND p_user_id IS NOT NULL
      AND (
        p_user_id = (SELECT auth.uid())
        OR current_user IN ('postgres', 'supabase_admin', 'service_role')
        OR COALESCE(auth.role(), '') = 'service_role'
      )
  );
$function$;

-- ---------------------------------------------------------------------------
-- 2. Lock treasury totals RPC & legacy free-access-code RPCs to service/admin
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_treasury_pool_totals()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_circulating_a NUMERIC := 0;
  v_reserved_a NUMERIC := 0;
  v_withdrawn_a NUMERIC := 0;
  v_issued_ar NUMERIC := 0;
  v_total_credited_a NUMERIC := 0;
  v_total_spent_tokens NUMERIC := 0;
  v_total_paid_inr NUMERIC := 0;
  v_wallet_count BIGINT := 0;
  v_pending_topup_ar NUMERIC := 0;
  v_pending_wd_count BIGINT := 0;
  v_paid_wd_count BIGINT := 0;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND current_user NOT IN ('postgres', 'supabase_admin', 'service_role')
     AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN: Treasury totals require admin or service privileges';
  END IF;

  SELECT
    COALESCE(SUM(GREATEST(0, COALESCE(balance, 0))), 0),
    COALESCE(SUM(GREATEST(0, COALESCE(reserved_balance, 0))), 0),
    COALESCE(SUM(GREATEST(0, COALESCE(total_withdrawn, 0))), 0),
    COALESCE(SUM(GREATEST(0, COALESCE(ar_balance, 0))), 0),
    COALESCE(SUM(GREATEST(0, COALESCE(total_earned, 0))), 0),
    COALESCE(SUM(GREATEST(0, COALESCE(total_spent, 0))), 0),
    COALESCE(SUM(GREATEST(0, COALESCE(total_paid_inr, 0))), 0),
    COUNT(*)
  INTO
    v_circulating_a,
    v_reserved_a,
    v_withdrawn_a,
    v_issued_ar,
    v_total_credited_a,
    v_total_spent_tokens,
    v_total_paid_inr,
    v_wallet_count
  FROM public.token_wallets;

  SELECT
    COALESCE(SUM(GREATEST(0, COALESCE(amount_inr, 0))), 0)
  INTO v_pending_topup_ar
  FROM public.wallet_topup_requests
  WHERE status = 'pending';

  SELECT
    COUNT(*) FILTER (WHERE status IN ('pending', 'approved')),
    COUNT(*) FILTER (WHERE status = 'paid')
  INTO v_pending_wd_count, v_paid_wd_count
  FROM public.withdrawal_requests;

  RETURN jsonb_build_object(
    'circulating_a', v_circulating_a,
    'reserved_a', v_reserved_a,
    'in_users_a', v_circulating_a + v_reserved_a,
    'withdrawn_a', v_withdrawn_a,
    'issued_a', v_circulating_a + v_reserved_a + v_withdrawn_a,
    'issued_ar', v_issued_ar,
    'total_credited_a', v_total_credited_a,
    'total_spent_tokens', v_total_spent_tokens,
    'total_paid_inr', v_total_paid_inr,
    'pending_topup_a', 0,
    'pending_topup_ar', v_pending_topup_ar,
    'pending_withdrawals_count', v_pending_wd_count,
    'paid_withdrawals_count', v_paid_wd_count,
    'wallet_count', v_wallet_count
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_treasury_pool_totals() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_treasury_pool_totals() TO service_role;

REVOKE ALL ON FUNCTION public.generate_free_access_code(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.generate_free_access_code(text) TO service_role;

REVOKE ALL ON FUNCTION public.verify_free_access_code(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_free_access_code(text, text) TO service_role;

REVOKE ALL ON FUNCTION public.revoke_admin_session_jti(text, timestamp with time zone) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_admin_session_jti(text, timestamp with time zone) TO service_role;

REVOKE ALL ON FUNCTION public.is_admin_session_revoked(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin_session_revoked(text) TO service_role;

REVOKE ALL ON FUNCTION public.consume_staff_admin_quota(uuid, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_staff_admin_quota(uuid, integer, integer) TO service_role;

-- ---------------------------------------------------------------------------
-- 3. Add atomic staff quota refund RPC to pair with pre-release reservations
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.refund_staff_admin_quota(
  p_staff_id uuid,
  p_match_decrement integer DEFAULT 0,
  p_tokens_decrement integer DEFAULT 0
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_row public.staff_admins%ROWTYPE;
  v_m_dec INTEGER := GREATEST(0, COALESCE(p_match_decrement, 0));
  v_t_dec INTEGER := GREATEST(0, COALESCE(p_tokens_decrement, 0));
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND current_user NOT IN ('postgres', 'supabase_admin', 'service_role') THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;

  SELECT * INTO v_row FROM public.staff_admins WHERE id = p_staff_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  UPDATE public.staff_admins
  SET matches_created_count = GREATEST(0, matches_created_count - v_m_dec),
      tokens_used_count = GREATEST(0, tokens_used_count - v_t_dec),
      updated_at = now()
  WHERE id = p_staff_id
  RETURNING * INTO v_row;

  RETURN jsonb_build_object(
    'id', v_row.id,
    'max_matches_limit', v_row.max_matches_limit,
    'matches_created_count', v_row.matches_created_count,
    'assigned_tokens_limit', v_row.assigned_tokens_limit,
    'tokens_used_count', v_row.tokens_used_count
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.refund_staff_admin_quota(uuid, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refund_staff_admin_quota(uuid, integer, integer) TO service_role;

-- ---------------------------------------------------------------------------
-- 4. Close paid-tournament bypass & paused/frozen gap on registration RPCs
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.register_team_for_tournament(
  p_tournament_id uuid,
  p_team_id uuid
)
 RETURNS registrations
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user_id UUID;
  v_tournament public.tournaments%ROWTYPE;
  v_team public.teams%ROWTYPE;
  v_required_size INTEGER;
  v_member_count INTEGER;
  v_invalid_members INTEGER;
  v_reserved_slots INTEGER;
  v_existing public.registrations%ROWTYPE;
  v_registration public.registrations%ROWTYPE;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED: Login required';
  END IF;

  IF NOT public.is_account_active(v_user_id) THEN
    RAISE EXCEPTION 'ACCOUNT_RESTRICTED: Your account is suspended or banned';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.user_admin_controls uac
    WHERE uac.user_id = v_user_id AND (uac.is_paused = true OR uac.is_frozen = true)
  ) THEN
    RAISE EXCEPTION 'ACCOUNT_RESTRICTED: Your account actions are currently paused or frozen';
  END IF;

  SELECT * INTO v_tournament
  FROM public.tournaments
  WHERE id = p_tournament_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'TOURNAMENT_NOT_FOUND: Tournament does not exist';
  END IF;

  IF v_tournament.entry_fee > 0 THEN
    RAISE EXCEPTION 'TOKEN_ENTRY_REQUIRED: Paid tournaments must be joined using A / AR Tokens via seat entry';
  END IF;

  IF v_tournament.status <> 'registration_open' THEN
    RAISE EXCEPTION 'REGISTRATION_CLOSED: Tournament registration is not open';
  END IF;

  IF (v_tournament.registration_start IS NOT NULL AND now() < v_tournament.registration_start)
     OR (v_tournament.registration_end IS NOT NULL AND now() > v_tournament.registration_end) THEN
    RAISE EXCEPTION 'REGISTRATION_DEADLINE_PASSED: Outside registration window';
  END IF;

  IF v_tournament.start_at IS NOT NULL AND now() >= v_tournament.start_at THEN
    RAISE EXCEPTION 'TOURNAMENT_ALREADY_STARTED: Tournament has already started';
  END IF;

  SELECT * INTO v_team
  FROM public.teams
  WHERE id = p_team_id AND tournament_id = p_tournament_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'TEAM_NOT_FOUND: Team does not belong to this tournament';
  END IF;

  IF v_team.captain_id <> v_user_id THEN
    RAISE EXCEPTION 'NOT_CAPTAIN: Only the team captain may submit tournament registration';
  END IF;

  v_required_size := CASE v_tournament.mode
    WHEN 'solo' THEN 1
    WHEN 'duo' THEN 2
    WHEN 'squad' THEN 4
    WHEN 'custom' THEN COALESCE(v_tournament.custom_team_size, 4)
  END;

  SELECT COUNT(*) INTO v_member_count
  FROM public.team_members tm
  WHERE tm.team_id = p_team_id AND tm.tournament_id = p_tournament_id;

  IF v_member_count <> v_required_size THEN
    RAISE EXCEPTION 'INVALID_TEAM_SIZE: Mode % requires exactly % player(s), found %',
      v_tournament.mode, v_required_size, v_member_count;
  END IF;

  SELECT COUNT(*) INTO v_invalid_members
  FROM public.team_members tm
  JOIN public.profiles p ON p.id = tm.user_id
  WHERE tm.team_id = p_team_id
    AND (
      p.account_status <> 'active'
      OR tm.freefire_uid_snapshot IS NULL
      OR tm.freefire_uid_snapshot !~ '^[0-9]{6,15}$'
      OR char_length(trim(tm.game_nickname_snapshot)) = 0
    );

  IF v_invalid_members > 0 THEN
    RAISE EXCEPTION 'INELIGIBLE_MEMBERS: All roster members must be active with a valid Free Fire UID and nickname';
  END IF;

  SELECT * INTO v_existing
  FROM public.registrations r
  WHERE r.tournament_id = p_tournament_id AND r.team_id = p_team_id;

  IF FOUND AND v_existing.status IN ('pending', 'approved') THEN
    RAISE EXCEPTION 'DUPLICATE_REGISTRATION: Team is already registered for this tournament';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.team_members tm_curr
    JOIN public.team_members tm_other
      ON tm_other.tournament_id = tm_curr.tournament_id
     AND tm_other.user_id = tm_curr.user_id
     AND tm_other.team_id <> tm_curr.team_id
    JOIN public.registrations r_other
      ON r_other.team_id = tm_other.team_id
     AND r_other.tournament_id = tm_other.tournament_id
     AND r_other.status IN ('pending', 'approved')
    WHERE tm_curr.team_id = p_team_id
  ) THEN
    RAISE EXCEPTION 'DUPLICATE_PLAYER_PARTICIPATION: A player in your lineup is already registered with another team';
  END IF;

  SELECT COUNT(*) INTO v_reserved_slots
  FROM public.registrations r
  WHERE r.tournament_id = p_tournament_id
    AND r.status IN ('pending', 'approved');

  IF v_reserved_slots >= v_tournament.maximum_slots THEN
    RAISE EXCEPTION 'TOURNAMENT_FULL: All % tournament slots are filled', v_tournament.maximum_slots;
  END IF;

  IF FOUND THEN
    UPDATE public.registrations
    SET status = 'pending',
        submitted_at = now(),
        approved_at = NULL,
        approved_by = NULL,
        rejection_reason = NULL
    WHERE id = v_existing.id
    RETURNING * INTO v_registration;
  ELSE
    INSERT INTO public.registrations (tournament_id, team_id, status)
    VALUES (p_tournament_id, p_team_id, 'pending')
    RETURNING * INTO v_registration;
  END IF;

  INSERT INTO public.notifications (
    user_id, type, title_en, title_hi, message_en, message_hi, reference_id, dedupe_key
  )
  VALUES (
    v_user_id,
    'registration_received',
    'Registration Submitted',
    'पंजीकरण प्राप्त हुआ',
    format('Your team "%s" has been submitted for %s.', v_team.team_name, v_tournament.title_en),
    format('आपकी टीम "%s" का पंजीकरण %s के लिए प्राप्त हो गया है।', v_team.team_name, v_tournament.title_hi),
    v_registration.id,
    format('reg_received_%s_%s', v_registration.id, extract(epoch FROM v_registration.submitted_at)::bigint)
  )
  ON CONFLICT (dedupe_key) DO NOTHING;

  RETURN v_registration;
END;
$function$;

CREATE OR REPLACE FUNCTION public.register_team_for_tournament(
  p_tournament_id uuid,
  p_team_id uuid,
  p_payment_reference text DEFAULT NULL::text,
  p_payment_proof_path text DEFAULT NULL::text
)
 RETURNS registrations
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user_id UUID;
  v_tournament public.tournaments%ROWTYPE;
  v_team public.teams%ROWTYPE;
  v_required_size INTEGER;
  v_member_count INTEGER;
  v_invalid_members INTEGER;
  v_reserved_slots INTEGER;
  v_existing public.registrations%ROWTYPE;
  v_registration public.registrations%ROWTYPE;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED: Login required';
  END IF;

  IF NOT public.is_account_active(v_user_id) THEN
    RAISE EXCEPTION 'ACCOUNT_RESTRICTED: Your account is suspended or banned';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.user_admin_controls uac
    WHERE uac.user_id = v_user_id AND (uac.is_paused = true OR uac.is_frozen = true)
  ) THEN
    RAISE EXCEPTION 'ACCOUNT_RESTRICTED: Your account actions are currently paused or frozen';
  END IF;

  SELECT * INTO v_tournament
  FROM public.tournaments
  WHERE id = p_tournament_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'TOURNAMENT_NOT_FOUND: Tournament does not exist';
  END IF;

  IF v_tournament.entry_fee > 0 THEN
    RAISE EXCEPTION 'TOKEN_ENTRY_REQUIRED: Paid tournaments must be joined using A / AR Tokens via seat entry';
  END IF;

  IF v_tournament.status <> 'registration_open' THEN
    RAISE EXCEPTION 'REGISTRATION_CLOSED: Tournament registration is not open';
  END IF;

  IF (v_tournament.registration_start IS NOT NULL AND now() < v_tournament.registration_start)
     OR (v_tournament.registration_end IS NOT NULL AND now() > v_tournament.registration_end) THEN
    RAISE EXCEPTION 'REGISTRATION_DEADLINE_PASSED: Outside registration window';
  END IF;

  IF v_tournament.start_at IS NOT NULL AND now() >= v_tournament.start_at THEN
    RAISE EXCEPTION 'TOURNAMENT_ALREADY_STARTED: Tournament has already started';
  END IF;

  SELECT * INTO v_team
  FROM public.teams
  WHERE id = p_team_id AND tournament_id = p_tournament_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'TEAM_NOT_FOUND: Team does not belong to this tournament';
  END IF;

  IF v_team.captain_id <> v_user_id THEN
    RAISE EXCEPTION 'NOT_CAPTAIN: Only the team captain may submit tournament registration';
  END IF;

  v_required_size := CASE v_tournament.mode
    WHEN 'solo' THEN 1
    WHEN 'duo' THEN 2
    WHEN 'squad' THEN 4
    WHEN 'custom' THEN COALESCE(v_tournament.custom_team_size, 4)
  END;

  SELECT COUNT(*) INTO v_member_count
  FROM public.team_members tm
  WHERE tm.team_id = p_team_id AND tm.tournament_id = p_tournament_id;

  IF v_member_count <> v_required_size THEN
    RAISE EXCEPTION 'INVALID_TEAM_SIZE: Mode % requires exactly % player(s), found %',
      v_tournament.mode, v_required_size, v_member_count;
  END IF;

  SELECT COUNT(*) INTO v_invalid_members
  FROM public.team_members tm
  JOIN public.profiles p ON p.id = tm.user_id
  WHERE tm.team_id = p_team_id
    AND (
      p.account_status <> 'active'
      OR tm.freefire_uid_snapshot IS NULL
      OR tm.freefire_uid_snapshot !~ '^[0-9]{6,15}$'
      OR char_length(trim(tm.game_nickname_snapshot)) = 0
    );

  IF v_invalid_members > 0 THEN
    RAISE EXCEPTION 'INELIGIBLE_MEMBERS: All roster members must be active with a valid Free Fire UID and nickname';
  END IF;

  SELECT * INTO v_existing
  FROM public.registrations r
  WHERE r.tournament_id = p_tournament_id AND r.team_id = p_team_id;

  IF FOUND AND v_existing.status IN ('pending', 'approved') THEN
    RAISE EXCEPTION 'DUPLICATE_REGISTRATION: Team is already registered for this tournament';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.team_members tm_curr
    JOIN public.team_members tm_other
      ON tm_other.tournament_id = tm_curr.tournament_id
     AND tm_other.user_id = tm_curr.user_id
     AND tm_other.team_id <> tm_curr.team_id
    JOIN public.registrations r_other
      ON r_other.team_id = tm_other.team_id
     AND r_other.tournament_id = tm_other.tournament_id
     AND r_other.status IN ('pending', 'approved')
    WHERE tm_curr.team_id = p_team_id
  ) THEN
    RAISE EXCEPTION 'DUPLICATE_PLAYER_PARTICIPATION: A player in your lineup is already registered with another team';
  END IF;

  SELECT COUNT(*) INTO v_reserved_slots
  FROM public.registrations r
  WHERE r.tournament_id = p_tournament_id
    AND r.status IN ('pending', 'approved');

  IF v_reserved_slots >= v_tournament.maximum_slots THEN
    RAISE EXCEPTION 'TOURNAMENT_FULL: All % tournament slots are filled', v_tournament.maximum_slots;
  END IF;

  IF FOUND THEN
    UPDATE public.registrations
    SET status = 'pending',
        submitted_at = now(),
        approved_at = NULL,
        approved_by = NULL,
        rejection_reason = NULL,
        payment_status = 'not_required',
        payment_amount = 0,
        payment_reference = NULL,
        payment_proof_path = NULL
    WHERE id = v_existing.id
    RETURNING * INTO v_registration;
  ELSE
    INSERT INTO public.registrations (
      tournament_id, team_id, status, payment_status, payment_amount, payment_reference, payment_proof_path
    )
    VALUES (
      p_tournament_id, p_team_id, 'pending', 'not_required', 0, NULL, NULL
    )
    RETURNING * INTO v_registration;
  END IF;

  INSERT INTO public.notifications (
    user_id, type, title_en, title_hi, message_en, message_hi, reference_id, dedupe_key
  )
  VALUES (
    v_user_id,
    'registration_received',
    'Registration Submitted',
    'पंजीकरण प्राप्त हुआ',
    format('Your team "%s" has been submitted for %s.', v_team.team_name, v_tournament.title_en),
    format('आपकी टीम "%s" का पंजीकरण %s के लिए प्राप्त हो गया है।', v_team.team_name, v_tournament.title_hi),
    v_registration.id,
    format('reg_received_%s_%s', v_registration.id, extract(epoch FROM v_registration.submitted_at)::bigint)
  )
  ON CONFLICT (dedupe_key) DO NOTHING;

  RETURN v_registration;
END;
$function$;

-- ---------------------------------------------------------------------------
-- 5. Enforce user_admin_controls & registration deadline in quick entry RPC
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.submit_quick_tournament_entry(
  p_tournament_id uuid,
  p_ff_ign text,
  p_ff_uid text,
  p_payment_reference text DEFAULT NULL::text,
  p_payment_proof_path text DEFAULT NULL::text,
  p_team_name text DEFAULT NULL::text,
  p_token_currency text DEFAULT NULL::text,
  p_idempotency_key text DEFAULT NULL::text,
  p_roster_players jsonb DEFAULT '[]'::jsonb,
  p_seat_number integer DEFAULT NULL::integer,
  p_ff_level integer DEFAULT NULL::integer
)
 RETURNS registrations
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user_id UUID;
  v_profile RECORD;
  v_tournament public.tournaments%ROWTYPE;
  v_team public.teams%ROWTYPE;
  v_wallet public.token_wallets%ROWTYPE;
  v_existing_reg public.registrations%ROWTYPE;
  v_registration public.registrations%ROWTYPE;
  v_reserved_slots INTEGER;
  v_clean_ign TEXT;
  v_clean_uid TEXT;
  v_clean_level INTEGER := p_ff_level;
  v_clean_idem TEXT;
  v_team_label TEXT;
  v_paid_by_tokens BOOLEAN := false;
  v_pay_status TEXT := 'not_required';
  v_reg_status TEXT := 'approved';
  v_pay_ref TEXT;
  v_bal_before INTEGER := 0;
  v_available_a INTEGER := 0;
  v_tx_idem TEXT;
  v_roster JSONB := COALESCE(p_roster_players, '[]'::jsonb);
  v_seat INTEGER := p_seat_number;
  v_candidate INTEGER;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED: Login required';
  END IF;

  IF NOT public.is_account_active(v_user_id) THEN
    RAISE EXCEPTION 'ACCOUNT_RESTRICTED: Your account is suspended or banned';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.user_admin_controls uac
    WHERE uac.user_id = v_user_id AND (uac.is_paused = true OR uac.is_frozen = true)
  ) THEN
    RAISE EXCEPTION 'ACCOUNT_RESTRICTED: Your account actions are currently paused or frozen';
  END IF;

  v_clean_ign := trim(COALESCE(p_ff_ign, ''));
  v_clean_uid := trim(COALESCE(p_ff_uid, ''));
  v_clean_idem := NULLIF(trim(COALESCE(p_idempotency_key, '')), '');

  IF v_clean_level IS NOT NULL AND (v_clean_level < 1 OR v_clean_level > 200) THEN
    v_clean_level := NULL;
  END IF;

  SELECT freefire_uid, game_nickname, ff_level
  INTO v_profile
  FROM public.profiles
  WHERE id = v_user_id
  FOR UPDATE;

  IF COALESCE(trim(v_profile.freefire_uid), '') <> '' THEN
    v_clean_uid := trim(v_profile.freefire_uid);
    IF COALESCE(trim(v_profile.game_nickname), '') <> '' THEN
      v_clean_ign := trim(v_profile.game_nickname);
    END IF;
    IF jsonb_typeof(v_roster) = 'array' AND jsonb_array_length(v_roster) > 0 THEN
      v_roster := jsonb_set(
        v_roster,
        '{0}',
        jsonb_build_object('ign', v_clean_ign, 'uid', v_clean_uid),
        true
      );
    END IF;
  END IF;

  IF char_length(v_clean_ign) < 2 OR char_length(v_clean_ign) > 40 THEN
    RAISE EXCEPTION 'INVALID_IGN: Enter your valid Free Fire Name (2-40 chars)';
  END IF;

  IF v_clean_uid !~ '^[0-9]{6,15}$' THEN
    RAISE EXCEPTION 'INVALID_UID: Enter a valid Free Fire UID (6-15 digits)';
  END IF;

  IF COALESCE(trim(v_profile.freefire_uid), '') = '' THEN
    IF EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.freefire_uid = v_clean_uid AND p.id <> v_user_id
    ) THEN
      RAISE EXCEPTION 'UID_ALREADY_IN_USE: This Free Fire UID is already linked to another Squad War account.';
    END IF;
  END IF;

  IF v_clean_idem IS NOT NULL THEN
    SELECT r.* INTO v_existing_reg
    FROM public.token_transactions tx
    JOIN public.registrations r ON r.id = tx.registration_id
    WHERE tx.idempotency_key = ('join_' || v_clean_idem) AND tx.user_id = v_user_id
    LIMIT 1;
    IF FOUND THEN
      RETURN v_existing_reg;
    END IF;
  END IF;

  SELECT * INTO v_tournament FROM public.tournaments WHERE id = p_tournament_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'TOURNAMENT_NOT_FOUND';
  END IF;

  IF v_tournament.status <> 'registration_open' THEN
    RAISE EXCEPTION 'REGISTRATION_CLOSED: Tournament registration is not open';
  END IF;

  IF v_tournament.registration_end IS NOT NULL AND now() > v_tournament.registration_end THEN
    RAISE EXCEPTION 'REGISTRATION_DEADLINE_PASSED: Tournament registration deadline has passed';
  END IF;

  IF v_tournament.start_at IS NOT NULL AND now() >= v_tournament.start_at THEN
    RAISE EXCEPTION 'TOURNAMENT_ALREADY_STARTED: Tournament has already started';
  END IF;

  IF v_tournament.is_team_vs_team AND char_length(trim(COALESCE(p_team_name, ''))) < 2 THEN
    RAISE EXCEPTION 'TEAM_NAME_REQUIRED: Enter your Team Name to book a full Team vs Team slot';
  END IF;

  SELECT r.* INTO v_existing_reg
  FROM public.registrations r
  JOIN public.team_members tm ON tm.team_id = r.team_id
  WHERE r.tournament_id = p_tournament_id
    AND tm.user_id = v_user_id
    AND r.status IN ('pending', 'approved')
  LIMIT 1;

  IF FOUND THEN
    RAISE EXCEPTION 'ALREADY_JOINED: You already locked Seat #% in this match room. Tap an empty seat to switch.', COALESCE(v_existing_reg.seat_number, 1);
  END IF;

  SELECT COUNT(*) INTO v_reserved_slots
  FROM public.registrations r
  WHERE r.tournament_id = p_tournament_id AND r.status IN ('pending', 'approved');

  IF v_reserved_slots >= v_tournament.maximum_slots THEN
    RAISE EXCEPTION 'TOURNAMENT_FULL: All slots are filled';
  END IF;

  IF v_seat IS NOT NULL THEN
    IF v_seat < 1 OR v_seat > v_tournament.maximum_slots THEN
      RAISE EXCEPTION 'INVALID_SEAT: Choose a valid seat between 1 and %', v_tournament.maximum_slots;
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.registrations r
      WHERE r.tournament_id = p_tournament_id
        AND r.status IN ('pending', 'approved')
        AND r.seat_number = v_seat
    ) OR EXISTS (
      SELECT 1 FROM public.match_room_seat_overrides o
      WHERE o.tournament_id = p_tournament_id
        AND o.seat_number = v_seat
    ) THEN
      RAISE EXCEPTION 'SEAT_TAKEN: Seat #% is already occupied. Choose an open seat.', v_seat;
    END IF;
  ELSE
    SELECT s INTO v_candidate
    FROM generate_series(1, v_tournament.maximum_slots) AS s
    WHERE NOT EXISTS (
      SELECT 1 FROM public.registrations r
      WHERE r.tournament_id = p_tournament_id
        AND r.status IN ('pending', 'approved')
        AND r.seat_number = s
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.match_room_seat_overrides o
      WHERE o.tournament_id = p_tournament_id
        AND o.seat_number = s
    )
    ORDER BY s ASC
    LIMIT 1;

    IF v_candidate IS NULL THEN
      RAISE EXCEPTION 'TOURNAMENT_FULL: No empty seats remaining';
    END IF;
    v_seat := v_candidate;
  END IF;

  IF v_tournament.entry_fee > 0 THEN
    IF COALESCE(p_token_currency, '') NOT IN ('AR', 'A') THEN
      RAISE EXCEPTION 'TOKEN_ENTRY_REQUIRED: Paid tournaments deduct % Tokens directly from your Wallet.', v_tournament.entry_fee;
    END IF;

    IF NOT public.has_verified_mfa_aal2() THEN
      RAISE EXCEPTION 'MFA_AAL2_REQUIRED: Verify Google Authenticator code before spending Wallet Tokens';
    END IF;

    SELECT * INTO v_wallet FROM public.token_wallets WHERE user_id = v_user_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'INSUFFICIENT_WALLET_TOKENS: Need % % Tokens in Wallet', v_tournament.entry_fee, p_token_currency;
    END IF;

    IF p_token_currency = 'AR' THEN
      IF v_wallet.ar_balance < v_tournament.entry_fee THEN
        RAISE EXCEPTION 'INSUFFICIENT_AR_TOKENS: Need % AR Tokens (Available: %)', v_tournament.entry_fee, COALESCE(v_wallet.ar_balance, 0);
      END IF;
      v_bal_before := v_wallet.ar_balance;
      UPDATE public.token_wallets
      SET ar_balance = ar_balance - v_tournament.entry_fee,
          total_spent = total_spent + v_tournament.entry_fee,
          updated_at = now()
      WHERE user_id = v_user_id AND ar_balance >= v_tournament.entry_fee
      RETURNING * INTO v_wallet;
      v_pay_ref := 'AR-TOKEN-ENTRY';
    ELSE
      v_available_a := GREATEST(0, COALESCE(v_wallet.balance, 0) - COALESCE(v_wallet.reserved_balance, 0));
      IF v_available_a < v_tournament.entry_fee THEN
        RAISE EXCEPTION 'INSUFFICIENT_A_TOKENS: Need % available A Tokens (Available: %)', v_tournament.entry_fee, v_available_a;
      END IF;
      v_bal_before := v_wallet.balance;
      UPDATE public.token_wallets
      SET balance = balance - v_tournament.entry_fee,
          total_spent = total_spent + v_tournament.entry_fee,
          updated_at = now()
      WHERE user_id = v_user_id
        AND (balance - COALESCE(reserved_balance, 0)) >= v_tournament.entry_fee
      RETURNING * INTO v_wallet;
      v_pay_ref := 'A-TOKEN-ENTRY';
    END IF;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'CONCURRENT_BALANCE_ERROR: Could not debit tokens atomically';
    END IF;

    v_paid_by_tokens := true;
    v_pay_status := 'verified';
  END IF;

  IF COALESCE(trim(v_profile.freefire_uid), '') = '' THEN
    PERFORM set_config('app.bypass_profile_lock', 'on', true);
    UPDATE public.profiles
    SET freefire_uid = v_clean_uid,
        game_nickname = v_clean_ign,
        ff_level = COALESCE(v_clean_level, ff_level),
        updated_at = now()
    WHERE id = v_user_id;
    PERFORM set_config('app.bypass_profile_lock', 'off', true);
  ELSIF COALESCE(trim(v_profile.game_nickname), '') = '' OR (v_profile.ff_level IS NULL AND v_clean_level IS NOT NULL) THEN
    PERFORM set_config('app.bypass_profile_lock', 'on', true);
    UPDATE public.profiles
    SET game_nickname = COALESCE(NULLIF(trim(game_nickname), ''), v_clean_ign),
        ff_level = COALESCE(ff_level, v_clean_level),
        updated_at = now()
    WHERE id = v_user_id;
    PERFORM set_config('app.bypass_profile_lock', 'off', true);
  END IF;

  SELECT * INTO v_team
  FROM public.teams
  WHERE tournament_id = p_tournament_id AND captain_id = v_user_id
  LIMIT 1;

  IF NOT FOUND THEN
    v_team_label := COALESCE(NULLIF(trim(COALESCE(p_team_name, '')), ''), v_clean_ign);
    INSERT INTO public.teams (tournament_id, team_name, team_tag, captain_id)
    VALUES (p_tournament_id, left(v_team_label, 48), upper(left(regexp_replace(v_clean_ign, '[^A-Za-z0-9]', '', 'g'), 4)), v_user_id)
    RETURNING * INTO v_team;

    INSERT INTO public.team_members (
      tournament_id, team_id, user_id, role, freefire_uid_snapshot, game_nickname_snapshot
    )
    VALUES (p_tournament_id, v_team.id, v_user_id, 'captain', v_clean_uid, v_clean_ign)
    ON CONFLICT DO NOTHING;
  ELSE
    UPDATE public.team_members
    SET freefire_uid_snapshot = v_clean_uid,
        game_nickname_snapshot = v_clean_ign
    WHERE team_id = v_team.id AND user_id = v_user_id;
  END IF;

  INSERT INTO public.registrations (
    tournament_id, team_id, status, approved_at, payment_status, payment_amount,
    payment_reference, payment_proof_path, submitted_ff_ign, submitted_ff_uid, bot_check_status, roster_players, seat_number
  )
  VALUES (
    p_tournament_id, v_team.id, v_reg_status, now(), v_pay_status, v_tournament.entry_fee,
    NULLIF(v_pay_ref, ''), NULL,
    v_clean_ign, v_clean_uid, 'pending', v_roster, v_seat
  )
  ON CONFLICT (tournament_id, team_id) DO UPDATE
  SET status = v_reg_status,
      approved_at = now(),
      submitted_at = now(),
      rejection_reason = NULL,
      payment_status = v_pay_status,
      payment_amount = v_tournament.entry_fee,
      payment_reference = NULLIF(v_pay_ref, ''),
      submitted_ff_ign = v_clean_ign,
      submitted_ff_uid = v_clean_uid,
      bot_check_status = 'pending',
      roster_players = v_roster,
      seat_number = v_seat
  RETURNING * INTO v_registration;

  INSERT INTO public.match_teams (match_id, team_id)
  SELECT m.id, v_team.id
  FROM public.matches m
  WHERE m.tournament_id = p_tournament_id
    AND m.status IN ('scheduled', 'room_released', 'live')
  ON CONFLICT DO NOTHING;

  IF v_paid_by_tokens THEN
    v_tx_idem := COALESCE(CASE WHEN v_clean_idem IS NOT NULL THEN 'join_' || v_clean_idem END, 'join_reg_' || v_registration.id::text || '_' || extract(epoch FROM now())::bigint);

    INSERT INTO public.token_transactions (
      user_id, tx_type, token_currency, direction, amount, balance_after,
      reference_code, tournament_id, registration_id, idempotency_key, status, note
    )
    VALUES (
      v_user_id,
      CASE WHEN p_token_currency = 'AR' THEN 'ar_entry_fee_spent' ELSE 'match_entry' END,
      p_token_currency,
      'debit',
      v_tournament.entry_fee,
      CASE WHEN p_token_currency = 'AR' THEN v_wallet.ar_balance ELSE v_wallet.balance END,
      v_pay_ref,
      p_tournament_id,
      v_registration.id,
      v_tx_idem,
      'completed',
      CASE
        WHEN v_tournament.is_team_vs_team THEN format('Team vs Team Seat #%s: %s (%s %s Tokens • 1-Pay)', v_seat, v_tournament.title_en, v_tournament.entry_fee, p_token_currency)
        ELSE format('Match Seat #%s: %s (%s %s Tokens)', v_seat, v_tournament.title_en, v_tournament.entry_fee, p_token_currency)
      END
    );

    INSERT INTO public.wallet_audit_logs (
      user_id, actor_id, actor_label, action, token_currency, amount,
      balance_before, balance_after, reserved_before, reserved_after,
      reference_id, reason
    )
    VALUES (
      v_user_id, v_user_id, 'player', 'match_entry_debit', p_token_currency, v_tournament.entry_fee,
      v_bal_before, CASE WHEN p_token_currency = 'AR' THEN v_wallet.ar_balance ELSE v_wallet.balance END,
      COALESCE(v_wallet.reserved_balance, 0), COALESCE(v_wallet.reserved_balance, 0),
      v_registration.id::text,
      format('Confirmed Seat #%s in tournament %s', v_seat, v_tournament.title_en)
    );
  END IF;

  INSERT INTO public.notifications (
    user_id, type, title_en, title_hi, message_en, message_hi, reference_id, dedupe_key
  )
  VALUES (
    v_user_id,
    'registration_received',
    format('Seat #%s Joined — %s', v_seat, v_tournament.title_en),
    format('सीट #%s कन्फर्म — %s', v_seat, v_tournament.title_hi),
    format('Confirmed Seat #%s in %s (FF IGN: %s • UID: %s). Room ID & Password will unlock here automatically when released.', v_seat, v_tournament.title_en, v_clean_ign, v_clean_uid),
    format('%s में आपकी सीट #%s (FF ID: %s) कन्फर्म हो गई है।', v_tournament.title_hi, v_seat, v_clean_ign),
    v_registration.id,
    format('quick_entry_%s_%s', v_registration.id, extract(epoch FROM now())::bigint)
  )
  ON CONFLICT (dedupe_key) DO NOTHING;

  RETURN v_registration;
END;
$function$;

-- ---------------------------------------------------------------------------
-- 6. Restrict anon column privileges on registrations and profiles
-- ---------------------------------------------------------------------------
REVOKE SELECT ON public.registrations FROM anon;
GRANT SELECT (id, tournament_id, team_id, status, submitted_at, seat_number)
  ON public.registrations TO anon;

REVOKE SELECT ON public.profiles FROM anon;
GRANT SELECT (id, username, game_nickname, avatar_url, freefire_uid, ff_level, account_status, created_at)
  ON public.profiles TO anon;

-- ---------------------------------------------------------------------------
-- 7. Isolate internal __ARENAX_* marker rows in announcements to super_admin
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS announcements_select_published_or_admin ON public.announcements;
CREATE POLICY announcements_select_published_or_admin
  ON public.announcements
  FOR SELECT
  USING (
    (
      (
        is_published = true
        AND publish_at <= now()
        AND COALESCE(title_en, '') NOT LIKE '\_\_ARENAX%' ESCAPE '\'
        AND COALESCE(title_hi, '') NOT LIKE '\_\_ARENAX%' ESCAPE '\'
      )
      OR (
        public.is_admin()
        AND COALESCE(title_en, '') NOT LIKE '\_\_ARENAX%' ESCAPE '\'
        AND COALESCE(title_hi, '') NOT LIKE '\_\_ARENAX%' ESCAPE '\'
      )
    )
    OR public.has_role('super_admin'::text)
  );

DROP POLICY IF EXISTS announcements_insert_admin ON public.announcements;
CREATE POLICY announcements_insert_admin
  ON public.announcements
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.has_role('super_admin'::text)
    OR (
      (public.has_role('tournament_manager'::text) OR public.has_role('moderator'::text))
      AND COALESCE(title_en, '') NOT LIKE '\_\_ARENAX%' ESCAPE '\'
      AND COALESCE(title_hi, '') NOT LIKE '\_\_ARENAX%' ESCAPE '\'
    )
  );

DROP POLICY IF EXISTS announcements_update_admin ON public.announcements;
CREATE POLICY announcements_update_admin
  ON public.announcements
  FOR UPDATE
  TO authenticated
  USING (
    public.has_role('super_admin'::text)
    OR (
      (public.has_role('tournament_manager'::text) OR public.has_role('moderator'::text))
      AND COALESCE(title_en, '') NOT LIKE '\_\_ARENAX%' ESCAPE '\'
      AND COALESCE(title_hi, '') NOT LIKE '\_\_ARENAX%' ESCAPE '\'
    )
  )
  WITH CHECK (
    public.has_role('super_admin'::text)
    OR (
      (public.has_role('tournament_manager'::text) OR public.has_role('moderator'::text))
      AND COALESCE(title_en, '') NOT LIKE '\_\_ARENAX%' ESCAPE '\'
      AND COALESCE(title_hi, '') NOT LIKE '\_\_ARENAX%' ESCAPE '\'
    )
  );

DROP POLICY IF EXISTS announcements_delete_admin ON public.announcements;
CREATE POLICY announcements_delete_admin
  ON public.announcements
  FOR DELETE
  TO authenticated
  USING (
    public.has_role('super_admin'::text)
    OR (
      (public.has_role('tournament_manager'::text) OR public.has_role('moderator'::text))
      AND COALESCE(title_en, '') NOT LIKE '\_\_ARENAX%' ESCAPE '\'
      AND COALESCE(title_hi, '') NOT LIKE '\_\_ARENAX%' ESCAPE '\'
    )
  );
