-- =============================================================================
-- File: supabase/migrations/0003_functions_and_rpcs.sql
-- Kya Kam Hai (Job): ArenaX Migration 0003: Security Helper Functions, Atomic RPCs, Views & Auth Trigger 1. Role & Account Status Helpers (never reads editable user_metadata)
-- Features Controlled: Free Fire UID lock & profile identity columns, Private room credential storage & scheduled release, Atomic seat booking, switch-seat & cancellation refunds
-- Tables: Core schema helpers/seed
-- Logic: RPCs/Functions: public.is_account_active, public.has_role, public.is_admin, public.handle_new_user (+5 more)
-- Security/Perf: Transaction-safe least-privilege execution
-- Engine: Supabase PostgreSQL (PL/pgSQL + RLS)
-- =============================================================================

-- ArenaX Migration 0003: Security Helper Functions, Atomic RPCs, Views & Auth Trigger

-- 1. Role & Account Status Helpers (never reads editable user_metadata)
CREATE OR REPLACE FUNCTION public.is_account_active(p_user_id UUID DEFAULT auth.uid())
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = p_user_id AND account_status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.has_role(p_role TEXT, p_user_id UUID DEFAULT auth.uid())
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.profiles p ON p.id = ur.user_id
    WHERE ur.user_id = p_user_id
      AND ur.role = p_role
      AND p.account_status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_admin(p_user_id UUID DEFAULT auth.uid())
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.profiles p ON p.id = ur.user_id
    WHERE ur.user_id = p_user_id
      AND ur.role IN ('super_admin', 'tournament_manager', 'moderator')
      AND p.account_status = 'active'
  );
$$;

-- 2. Auto-create profile when a new auth user signs up
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_base_username TEXT;
  v_username TEXT;
  v_full_name TEXT;
  v_lang TEXT;
BEGIN
  v_base_username := regexp_replace(
    lower(COALESCE(NEW.raw_user_meta_data ->> 'username', split_part(COALESCE(NEW.email, 'player'), '@', 1), 'player')),
    '[^a-z0-9_]',
    '_',
    'g'
  );
  IF char_length(v_base_username) < 3 THEN
    v_base_username := 'player_' || substring(replace(NEW.id::text, '-', '') FROM 1 FOR 6);
  END IF;
  v_base_username := left(v_base_username, 24);
  v_username := v_base_username || '_' || substring(replace(NEW.id::text, '-', '') FROM 1 FOR 6);

  v_full_name := COALESCE(NEW.raw_user_meta_data ->> 'full_name', '');
  v_lang := CASE
    WHEN NEW.raw_user_meta_data ->> 'preferred_language' IN ('en', 'hi')
      THEN NEW.raw_user_meta_data ->> 'preferred_language'
    ELSE 'en'
  END;

  INSERT INTO public.profiles (id, username, full_name, preferred_language)
  VALUES (NEW.id, v_username, v_full_name, v_lang)
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 3. Enforce roster lock on team_members unless tournament is open/unlocked or admin
CREATE OR REPLACE FUNCTION public.enforce_roster_lock()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tournament RECORD;
  v_team RECORD;
  v_uid UUID;
BEGIN
  v_uid := auth.uid();
  IF public.has_role('super_admin', v_uid) OR public.has_role('tournament_manager', v_uid) THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  SELECT * INTO v_tournament
  FROM public.tournaments
  WHERE id = COALESCE(NEW.tournament_id, OLD.tournament_id);

  SELECT * INTO v_team
  FROM public.teams
  WHERE id = COALESCE(NEW.team_id, OLD.team_id);

  IF v_team.roster_unlocked_by_admin THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF now() > COALESCE(v_tournament.roster_lock_at, v_tournament.registration_end) THEN
    RAISE EXCEPTION 'ROSTER_LOCKED: Roster changes are closed after the roster-lock deadline without admin approval';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.registrations r
    WHERE r.team_id = v_team.id
      AND r.status IN ('pending', 'approved')
  ) THEN
    RAISE EXCEPTION 'ROSTER_LOCKED_REGISTERED: Cannot modify lineup while registration is active';
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE TRIGGER trg_team_members_roster_lock
  BEFORE INSERT OR UPDATE OR DELETE ON public.team_members
  FOR EACH ROW EXECUTE FUNCTION public.enforce_roster_lock();

-- 4. Atomic Tournament Registration RPC (row lock, slot check, eligibility check)
CREATE OR REPLACE FUNCTION public.register_team_for_tournament(
  p_tournament_id UUID,
  p_team_id UUID
)
RETURNS public.registrations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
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

  -- Lock the tournament row to prevent concurrent oversubscription
  SELECT * INTO v_tournament
  FROM public.tournaments
  WHERE id = p_tournament_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'TOURNAMENT_NOT_FOUND: Tournament does not exist';
  END IF;

  IF v_tournament.status <> 'registration_open' THEN
    RAISE EXCEPTION 'REGISTRATION_CLOSED: Tournament registration is not open';
  END IF;

  IF now() < v_tournament.registration_start OR now() > v_tournament.registration_end THEN
    RAISE EXCEPTION 'REGISTRATION_DEADLINE_PASSED: Outside registration window';
  END IF;

  -- Verify team & captain
  SELECT * INTO v_team
  FROM public.teams
  WHERE id = p_team_id AND tournament_id = p_tournament_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'TEAM_NOT_FOUND: Team does not belong to this tournament';
  END IF;

  IF v_team.captain_id <> v_user_id THEN
    RAISE EXCEPTION 'NOT_CAPTAIN: Only the team captain may submit tournament registration';
  END IF;

  -- Required team size by mode
  v_required_size := CASE v_tournament.mode
    WHEN 'solo' THEN 1
    WHEN 'duo' THEN 2
    WHEN 'squad' THEN 4
  END;

  SELECT COUNT(*) INTO v_member_count
  FROM public.team_members tm
  WHERE tm.team_id = p_team_id AND tm.tournament_id = p_tournament_id;

  IF v_member_count <> v_required_size THEN
    RAISE EXCEPTION 'INVALID_TEAM_SIZE: Mode % requires exactly % player(s), found %',
      v_tournament.mode, v_required_size, v_member_count;
  END IF;

  -- Verify every member is active and has valid Free Fire UID & nickname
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

  -- Check if this team already has a non-cancelled/non-rejected registration
  SELECT * INTO v_existing
  FROM public.registrations r
  WHERE r.tournament_id = p_tournament_id AND r.team_id = p_team_id;

  IF FOUND AND v_existing.status IN ('pending', 'approved') THEN
    RAISE EXCEPTION 'DUPLICATE_REGISTRATION: Team is already registered for this tournament';
  END IF;

  -- Check if any member in this team belongs to another active registration in same tournament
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

  -- Count reserved slots (pending + approved)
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

  -- Notify captain (deduplicated per registration submission timestamp)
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
$$;

-- 5. Secure Private Room Credential RPC
CREATE OR REPLACE FUNCTION public.get_match_room_credentials(p_match_id UUID)
RETURNS TABLE (
  match_id UUID,
  room_id TEXT,
  room_password TEXT,
  release_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, internal
AS $$
DECLARE
  v_user_id UUID;
  v_match public.matches%ROWTYPE;
  v_secret internal.match_room_secrets%ROWTYPE;
  v_is_admin BOOLEAN;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED: Authentication required to view room credentials';
  END IF;

  IF NOT public.is_account_active(v_user_id) THEN
    RAISE EXCEPTION 'ACCOUNT_RESTRICTED: Account is suspended or banned';
  END IF;

  SELECT * INTO v_match FROM public.matches WHERE id = p_match_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'MATCH_NOT_FOUND: Match not found';
  END IF;

  v_is_admin := public.has_role('super_admin', v_user_id) OR public.has_role('tournament_manager', v_user_id);

  IF NOT v_is_admin THEN
    IF v_match.status IN ('cancelled', 'completed') THEN
      RAISE EXCEPTION 'MATCH_CLOSED: Room credentials are no longer accessible for this match';
    END IF;

    -- Must be a member of an approved team assigned to this match
    IF NOT EXISTS (
      SELECT 1
      FROM public.match_teams mt
      JOIN public.registrations r
        ON r.team_id = mt.team_id
       AND r.tournament_id = v_match.tournament_id
       AND r.status = 'approved'
      JOIN public.team_members tm
        ON tm.team_id = mt.team_id
       AND tm.user_id = v_user_id
      WHERE mt.match_id = p_match_id
    ) THEN
      RAISE EXCEPTION 'FORBIDDEN: You are not an approved participant in this match';
    END IF;
  END IF;

  SELECT * INTO v_secret
  FROM internal.match_room_secrets mrs
  WHERE mrs.match_id = p_match_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ROOM_NOT_CONFIGURED: Room details have not been configured yet';
  END IF;

  IF NOT v_is_admin AND now() < LEAST(v_match.room_release_at, v_secret.release_at) THEN
    RAISE EXCEPTION 'ROOM_NOT_RELEASED: Room credentials will unlock at %', v_secret.release_at;
  END IF;

  IF NOT v_is_admin AND now() < v_match.room_release_at THEN
    RAISE EXCEPTION 'ROOM_NOT_RELEASED: Room credentials will unlock at %', v_match.room_release_at;
  END IF;

  RETURN QUERY SELECT v_secret.match_id, v_secret.room_id, v_secret.room_password, v_secret.release_at;
END;
$$;

-- 6. Admin-only Room Secret Upsert RPC (keeps secrets out of public PostgREST tables)
CREATE OR REPLACE FUNCTION public.upsert_match_room_secret(
  p_match_id UUID,
  p_room_id TEXT,
  p_room_password TEXT,
  p_release_at TIMESTAMPTZ
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, internal
AS $$
DECLARE
  v_user_id UUID;
BEGIN
  v_user_id := auth.uid();
  IF NOT (public.has_role('super_admin', v_user_id) OR public.has_role('tournament_manager', v_user_id)) THEN
    RAISE EXCEPTION 'FORBIDDEN: Only Super Admin or Tournament Manager can set room credentials';
  END IF;

  INSERT INTO internal.match_room_secrets (match_id, room_id, room_password, release_at, updated_by)
  VALUES (p_match_id, trim(p_room_id), trim(p_room_password), p_release_at, v_user_id)
  ON CONFLICT (match_id) DO UPDATE
  SET room_id = EXCLUDED.room_id,
      room_password = EXCLUDED.room_password,
      release_at = EXCLUDED.release_at,
      updated_by = v_user_id,
      updated_at = now();

  UPDATE public.matches
  SET room_release_at = p_release_at
  WHERE id = p_match_id;

  INSERT INTO public.admin_activity_logs (admin_id, action, target_type, target_id, reason)
  VALUES (v_user_id, 'upsert_room_credentials', 'match', p_match_id::text, 'Room credentials configured');

  RETURN true;
END;
$$;

-- 7. Server-side Scoring & Immutable Result Correction RPC
CREATE OR REPLACE FUNCTION public.submit_or_correct_match_result(
  p_match_id UUID,
  p_team_id UUID,
  p_placement INTEGER,
  p_kills INTEGER,
  p_reason TEXT DEFAULT 'Initial verified score entry'
)
RETURNS public.match_results
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID;
  v_match public.matches%ROWTYPE;
  v_rule public.scoring_rules%ROWTYPE;
  v_placement_pts NUMERIC(8,2);
  v_kill_pts NUMERIC(8,2);
  v_total_pts NUMERIC(8,2);
  v_existing public.match_results%ROWTYPE;
  v_result public.match_results%ROWTYPE;
BEGIN
  v_user_id := auth.uid();
  IF NOT (public.has_role('super_admin', v_user_id) OR public.has_role('tournament_manager', v_user_id)) THEN
    RAISE EXCEPTION 'FORBIDDEN: Only authorized tournament admins can submit or correct scores';
  END IF;

  SELECT * INTO v_match FROM public.matches WHERE id = p_match_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'MATCH_NOT_FOUND: Match does not exist';
  END IF;

  SELECT * INTO v_rule FROM public.scoring_rules WHERE tournament_id = v_match.tournament_id;
  IF NOT FOUND THEN
    v_placement_pts := CASE p_placement
      WHEN 1 THEN 12 WHEN 2 THEN 9 WHEN 3 THEN 8 WHEN 4 THEN 7 WHEN 5 THEN 6
      WHEN 6 THEN 5 WHEN 7 THEN 4 WHEN 8 THEN 3 WHEN 9 THEN 2 WHEN 10 THEN 1
      ELSE 0
    END;
    v_kill_pts := p_kills * 1.00;
  ELSE
    v_placement_pts := COALESCE((v_rule.placement_points ->> p_placement::text)::numeric, 0);
    v_kill_pts := p_kills * v_rule.kill_point_value;
  END IF;

  v_total_pts := v_placement_pts + v_kill_pts;

  SELECT * INTO v_existing
  FROM public.match_results
  WHERE match_id = p_match_id AND team_id = p_team_id;

  IF FOUND THEN
    IF char_length(trim(COALESCE(p_reason, ''))) < 3 THEN
      RAISE EXCEPTION 'REASON_REQUIRED: Score corrections require an audit reason';
    END IF;

    UPDATE public.match_results
    SET placement = p_placement,
        kills = p_kills,
        placement_points = v_placement_pts,
        kill_points = v_kill_pts,
        total_points = v_total_pts,
        verification_status = 'corrected',
        verified_by = v_user_id,
        verified_at = now()
    WHERE id = v_existing.id
    RETURNING * INTO v_result;

    INSERT INTO public.match_result_history (
      match_result_id, match_id, team_id,
      previous_placement, previous_kills, previous_total_points,
      new_placement, new_kills, new_total_points,
      changed_by, reason
    ) VALUES (
      v_result.id, p_match_id, p_team_id,
      v_existing.placement, v_existing.kills, v_existing.total_points,
      p_placement, p_kills, v_total_pts,
      v_user_id, trim(p_reason)
    );
  ELSE
    INSERT INTO public.match_results (
      match_id, team_id, placement, kills,
      placement_points, kill_points, total_points,
      verification_status, verified_by, verified_at
    ) VALUES (
      p_match_id, p_team_id, p_placement, p_kills,
      v_placement_pts, v_kill_pts, v_total_pts,
      'verified', v_user_id, now()
    )
    RETURNING * INTO v_result;

    INSERT INTO public.match_result_history (
      match_result_id, match_id, team_id,
      previous_placement, previous_kills, previous_total_points,
      new_placement, new_kills, new_total_points,
      changed_by, reason
    ) VALUES (
      v_result.id, p_match_id, p_team_id,
      NULL, NULL, NULL,
      p_placement, p_kills, v_total_pts,
      v_user_id, COALESCE(NULLIF(trim(p_reason), ''), 'Initial verified score entry')
    );
  END IF;

  INSERT INTO public.admin_activity_logs (
    admin_id, action, target_type, target_id, reason, previous_data, new_data
  ) VALUES (
    v_user_id,
    CASE WHEN v_existing.id IS NULL THEN 'publish_match_result' ELSE 'correct_match_result' END,
    'match_result',
    v_result.id::text,
    p_reason,
    CASE WHEN v_existing.id IS NULL THEN NULL ELSE to_jsonb(v_existing) END,
    to_jsonb(v_result)
  );

  RETURN v_result;
END;
$$;

-- 8. Leaderboard Aggregation Views
CREATE OR REPLACE VIEW public.leaderboard_tournament_view AS
SELECT
  t.tournament_id,
  t.id AS team_id,
  t.team_name,
  t.team_tag,
  t.logo_url,
  COUNT(mr.id)::int AS matches_played,
  COALESCE(SUM(mr.kills), 0)::int AS total_kills,
  COALESCE(SUM(mr.placement_points), 0)::numeric(10,2) AS placement_points,
  COALESCE(SUM(mr.kill_points), 0)::numeric(10,2) AS kill_points,
  COALESCE(SUM(mr.total_points), 0)::numeric(10,2) AS total_points,
  MIN(mr.placement)::int AS best_placement,
  COUNT(*) FILTER (WHERE mr.placement = 1)::int AS booyahs
FROM public.teams t
JOIN public.registrations reg
  ON reg.team_id = t.id AND reg.tournament_id = t.tournament_id AND reg.status = 'approved'
LEFT JOIN public.match_results mr
  ON mr.team_id = t.id AND mr.verification_status IN ('verified', 'corrected')
GROUP BY t.tournament_id, t.id, t.team_name, t.team_tag, t.logo_url;

CREATE OR REPLACE VIEW public.leaderboard_player_view AS
SELECT
  p.id AS player_id,
  p.username,
  p.full_name,
  p.avatar_url,
  p.freefire_uid,
  p.game_nickname,
  COUNT(DISTINCT tm.tournament_id)::int AS tournaments_joined,
  COUNT(DISTINCT mr.match_id)::int AS matches_played,
  COUNT(DISTINCT mr.match_id) FILTER (WHERE mr.placement = 1)::int AS wins,
  COALESCE(SUM(mr.kills), 0)::int AS team_kills,
  COALESCE(SUM(mr.total_points), 0)::numeric(12,2) AS total_points
FROM public.profiles p
LEFT JOIN public.team_members tm ON tm.user_id = p.id
LEFT JOIN public.registrations reg
  ON reg.team_id = tm.team_id AND reg.tournament_id = tm.tournament_id AND reg.status = 'approved'
LEFT JOIN public.match_results mr
  ON mr.team_id = reg.team_id AND mr.verification_status IN ('verified', 'corrected')
WHERE p.account_status = 'active'
GROUP BY p.id, p.username, p.full_name, p.avatar_url, p.freefire_uid, p.game_nickname;

-- Public tournament slot counts view (safe read without exposing private registrations)
CREATE OR REPLACE VIEW public.tournament_slot_counts AS
SELECT
  tr.id AS tournament_id,
  tr.maximum_slots,
  COUNT(r.id) FILTER (WHERE r.status IN ('pending', 'approved'))::int AS reserved_slots,
  GREATEST(tr.maximum_slots - COUNT(r.id) FILTER (WHERE r.status IN ('pending', 'approved'))::int, 0)::int AS remaining_slots
FROM public.tournaments tr
LEFT JOIN public.registrations r ON r.tournament_id = tr.id
GROUP BY tr.id, tr.maximum_slots;

GRANT SELECT ON public.leaderboard_tournament_view TO anon, authenticated;
GRANT SELECT ON public.leaderboard_player_view TO anon, authenticated;
GRANT SELECT ON public.tournament_slot_counts TO anon, authenticated;
