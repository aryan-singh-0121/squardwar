/**
 * File: src/app/[locale]/admin/results/page.tsx
 * Kya Kam Hai (Job): Next.js Server page rendering view & SEO metadata for /[locale]/admin/results.
 * Controls Features: Super-Admin & Staff-Admin RBAC access control.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: dynamic, AdminResultsPage.
 * Tables: tournaments, matches, teams, match_results, match_result_history.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { redirect } from 'next/navigation';
import { getAuthorizedAdminContext } from '@/features/auth/admin-access';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { AdminResultsManager } from '@/components/admin/results-manager';

export const dynamic = 'force-dynamic';

export default async function AdminResultsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const [{ locale }, ctx] = await Promise.all([
    params,
    getAuthorizedAdminContext('manage_results'),
  ]);
  if (!ctx.authorized) redirect(`/${locale}/admin`);
  const supabase = createServiceRoleSupabaseClient() ?? ctx.client ?? (await createServerSupabaseClient());

  const [{ data: tournaments }, { data: matches }, { data: teams }, { data: results }, { data: history }] =
    supabase
      ? await Promise.all([
          supabase.from('tournaments').select('id, title_en').order('created_at', { ascending: false }).limit(30),
          supabase.from('matches').select('*, tournaments(title_en)').order('scheduled_at', { ascending: false }).limit(40),
          supabase.from('teams').select('id, team_name, tournament_id').order('team_name').limit(100),
          supabase
            .from('match_results')
            .select('*, teams(team_name), matches(match_number)')
            .order('updated_at', { ascending: false })
            .limit(50),
          supabase
            .from('match_result_history')
            .select('*, teams(team_name)')
            .order('created_at', { ascending: false })
            .limit(30),
        ])
      : [{ data: [] }, { data: [] }, { data: [] }, { data: [] }, { data: [] }];

  return (
    <AdminResultsManager
      tournaments={tournaments ?? []}
      matches={(matches ?? []) as never[]}
      teams={teams ?? []}
      results={(results ?? []) as never[]}
      history={(history ?? []) as never[]}
    />
  );
}
