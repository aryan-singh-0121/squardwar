/**
 * File: src/app/api/v1/admin/registrations/export/route.ts
 * Purpose: Next.js App Router API handler serving GET requests at /api/v1/admin/registrations/export.
 * Exports: GET.
 * DB tables: registrations.
 * Security: getAuthorizedAdminContext.
 * Scope: Called by client components, middleware/cron jobs, or external consumers targeting /api/v1/admin/regi...
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { getAuthorizedAdminContext } from '@/features/auth/admin-access';
import { escapeCsvCell, isUuid } from '@/lib/utilities/upload-security';

export async function GET(request: NextRequest) {
  const ctx = await getAuthorizedAdminContext('manage_registrations');
  if (!ctx.authorized) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  if (!ctx.client) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const tournamentId = request.nextUrl.searchParams.get('tournamentId');
  if (tournamentId && !isUuid(tournamentId)) {
    return NextResponse.json({ error: 'Invalid tournamentId format' }, { status: 400 });
  }
  let query = ctx.client
    .from('registrations')
    .select('id, status, submitted_at, teams(team_name, team_tag), tournaments(title_en)')
    .order('submitted_at', { ascending: false });

  if (tournamentId) query = query.eq('tournament_id', tournamentId);

  const { data } = await query;
  const header = ['Registration ID', 'Tournament', 'Team Name', 'Tag', 'Status', 'Submitted At'];
  const lines = [header.join(',')];

  for (const row of data ?? []) {
    const tr = Array.isArray(row.tournaments) ? row.tournaments[0] : row.tournaments;
    const tm = Array.isArray(row.teams) ? row.teams[0] : row.teams;
    lines.push(
      [
        escapeCsvCell(row.id),
        escapeCsvCell(tr?.title_en),
        escapeCsvCell(tm?.team_name),
        escapeCsvCell(tm?.team_tag),
        escapeCsvCell(row.status),
        escapeCsvCell(row.submitted_at),
      ].join(',')
    );
  }

  return new NextResponse(lines.join('\n'), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="squadwar-registrations.csv"',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
