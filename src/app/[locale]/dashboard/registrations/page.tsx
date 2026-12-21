/**
 * File: src/app/[locale]/dashboard/registrations/page.tsx
 * Kya Kam Hai (Job): Next.js Server page rendering view & SEO metadata for /[locale]/dashboard/registrations.
 * Controls Features: @/lib/supabase/server, @/features/auth/session, @/components/dashboard/registration-list.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: dynamic, DashboardRegistrationsPage.
 * Tables: team_members, registrations.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getAuthSessionContext } from '@/features/auth/session';
import { RegistrationList } from '@/components/dashboard/registration-list';

export const dynamic = 'force-dynamic';

export default async function DashboardRegistrationsPage() {
  const session = await getAuthSessionContext();
  const supabase = await createServerSupabaseClient();
  if (!session.user || !supabase) return null;

  const { data: memberRows } = await supabase
    .from('team_members')
    .select('team_id')
    .eq('user_id', session.user.id);

  const teamIds = (memberRows ?? []).map((r) => r.team_id);
  const { data: regs } =
    teamIds.length > 0
      ? await supabase
          .from('registrations')
          .select('id, status, submitted_at, rejection_reason, teams(id, team_name, captain_id), tournaments(title_en, title_hi, slug, start_at)')
          .in('team_id', teamIds)
          .order('submitted_at', { ascending: false })
      : { data: [] };

  return <RegistrationList items={(regs ?? []) as never[]} userId={session.user.id} />;
}
