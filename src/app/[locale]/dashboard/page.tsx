import { unstable_cache } from 'next/cache';
import { getTranslations } from 'next-intl/server';
import { Trophy, Crosshair, Flame, Award, Hash, Wallet, Ticket, Users, Settings, History, ShieldCheck } from 'lucide-react';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createPublicSupabaseClient } from '@/lib/supabase/public';
import { CACHE_TAGS } from '@/lib/cache/tags';
import { getAuthSessionContext } from '@/features/auth/session';
import { formatDateTime, pickLocalized } from '@/lib/utilities/cn';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Link } from '@/i18n/navigation';
import { Button } from '@/components/ui/button';
import { AccountReadinessChecklist } from '@/components/dashboard/account-readiness';
import { DashboardOverviewExtras } from '@/components/dashboard/dashboard-overview-extras';

export const dynamic = 'force-dynamic';

const getCachedLeaderboardOrder = unstable_cache(
  async () => {
    const pub = createPublicSupabaseClient();
    if (!pub) return [] as Array<{ player_id: string }>;
    const { data } = await pub
      .from('leaderboard_player_view')
      .select('player_id')
      .order('total_points', { ascending: false })
      .limit(250);
    return (data ?? []) as Array<{ player_id: string }>;
  },
  ['arenax-dashboard-rank-order-v1'],
  { revalidate: 30, tags: [CACHE_TAGS.tournaments] }
);

export default async function DashboardOverviewPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const session = await getAuthSessionContext();
  const supabase = await createServerSupabaseClient();
  const t = await getTranslations('dashboard');

  if (!session.user || !supabase) return null;

  const [{ data: playerRankRow }, allPlayers, { data: historyRows }, { data: wallet }, { count: ticketCount }] =
    await Promise.all([
      supabase
        .from('leaderboard_player_view')
        .select('*')
        .eq('player_id', session.user.id)
        .maybeSingle(),
      getCachedLeaderboardOrder(),
      supabase
        .from('team_members')
        .select('id, joined_at, teams(team_name, registrations(status)), tournaments(title_en, title_hi, slug, status, start_at)')
        .eq('user_id', session.user.id)
        .order('joined_at', { ascending: false })
        .limit(10),
      supabase.from('token_wallets').select('balance, ar_balance, total_earned, total_withdrawn').eq('user_id', session.user.id).maybeSingle(),
      supabase.from('match_tickets').select('id', { count: 'exact', head: true }).eq('user_id', session.user.id).eq('status', 'active'),
    ]);

  const rankIndex = (allPlayers ?? []).findIndex((r) => r.player_id === session.user!.id);
  const rankDisplay = rankIndex >= 0 ? `#${rankIndex + 1}` : 'Unranked';

  const stats = [
    { label: t('stats.tournaments'), value: playerRankRow?.tournaments_joined ?? 0, icon: Trophy, color: 'text-cyan-400' },
    { label: t('stats.matches'), value: playerRankRow?.matches_played ?? 0, icon: Flame, color: 'text-violet-400' },
    { label: t('stats.wins'), value: playerRankRow?.wins ?? 0, icon: Award, color: 'text-emerald-400' },
    { label: t('stats.kills'), value: playerRankRow?.team_kills ?? 0, icon: Crosshair, color: 'text-rose-400' },
    { label: t('stats.ranking'), value: rankDisplay, icon: Hash, color: 'text-amber-400' },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-white sm:text-3xl">{t('title')}</h1>
          <p className="text-xs text-slate-400 sm:text-sm">
            FF UID:{' '}
            <strong className="font-mono text-cyan-300">
              {session.profile?.freefire_uid || 'Not configured'}
            </strong>
          </p>
        </div>
        {!session.profile?.freefire_uid && (
          <Button size="sm" asChild>
            <Link href="/dashboard/profile">Add Free Fire UID</Link>
          </Button>
        )}
      </div>

      {/* Essential Dual-Card Hub */}
      <div className="grid gap-4 sm:grid-cols-2">
        <Card className="ax-glow-border">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-5">
            <div>
              <p className="text-xs font-bold uppercase text-slate-400">Wallet Balance</p>
              <p className="mt-1 font-display text-3xl font-bold text-amber-300 tabular-nums">
                {wallet?.balance ?? 0} A{' '}
                <span className="text-base font-semibold text-cyan-300">&bull; {wallet?.ar_balance ?? 0} AR</span>
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" asChild>
                <Link href="/dashboard/wallet?tab=buy">Add Money</Link>
              </Button>
              <Button size="sm" variant="outline" asChild>
                <Link href="/dashboard/wallet?tab=withdraw">
                  <Wallet className="h-4 w-4 text-amber-400" /> Withdraw
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card className="ax-glow-border">
          <CardContent className="flex items-center justify-between gap-3 p-5">
            <div>
              <p className="text-xs font-bold uppercase text-slate-400">Active Match Tickets</p>
              <p className="mt-1 font-display text-3xl font-bold text-cyan-300 tabular-nums">
                {ticketCount ?? 0} Tickets
              </p>
              <p className="text-xs text-slate-400">Room ID &amp; Password access</p>
            </div>
            <Button size="sm" asChild>
              <Link href="/dashboard/tickets">
                <Ticket className="h-4 w-4" /> Open Rooms
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Organized Function Directory */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Link
          href="/dashboard/teams"
          className="ax-glass-card flex items-center gap-3 rounded-2xl border border-slate-800/90 p-4 transition hover:border-cyan-400/50"
        >
          <Users className="h-5 w-5 shrink-0 text-cyan-400" />
          <div>
            <p className="text-sm font-bold text-white">My Teams</p>
            <p className="text-[11px] text-slate-400">Solo / Duo / Squad</p>
          </div>
        </Link>
        <Link
          href="/dashboard/history"
          className="ax-glass-card flex items-center gap-3 rounded-2xl border border-slate-800/90 p-4 transition hover:border-amber-400/50"
        >
          <History className="h-5 w-5 shrink-0 text-amber-400" />
          <div>
            <p className="text-sm font-bold text-white">History</p>
            <p className="text-[11px] text-slate-400">Matches &amp; Results</p>
          </div>
        </Link>
        <Link
          href="/dashboard/profile"
          className="ax-glass-card flex items-center gap-3 rounded-2xl border border-slate-800/90 p-4 transition hover:border-emerald-400/50"
        >
          <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-400" />
          <div>
            <p className="text-sm font-bold text-white">FF Profile</p>
            <p className="text-[11px] text-slate-400">UID &amp; Verification</p>
          </div>
        </Link>
        <Link
          href="/dashboard/settings"
          className="ax-glass-card flex items-center gap-3 rounded-2xl border border-slate-800/90 p-4 transition hover:border-violet-400/50"
        >
          <Settings className="h-5 w-5 shrink-0 text-violet-400" />
          <div>
            <p className="text-sm font-bold text-white">Settings</p>
            <p className="text-[11px] text-slate-400">Refer, 2FA &amp; Support</p>
          </div>
        </Link>
      </div>

      {/* Secondary Stats, Checklist & Activity grouped neatly inside collapsible drawer */}
      <DashboardOverviewExtras statsCountLabel={`${rankDisplay} • ${(historyRows ?? []).length} matches`}>
        <AccountReadinessChecklist
          hasEmail={Boolean(session.user.email)}
          hasPhone={Boolean(session.user.phone)}
          hasUid={Boolean(session.profile?.freefire_uid && session.profile?.game_nickname)}
          hasTeams={(historyRows ?? []).length > 0}
        />

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {stats.map((s) => (
            <Card key={s.label}>
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-400">{s.label}</span>
                  <s.icon className={`h-4 w-4 ${s.color}`} />
                </div>
                <p className="mt-2 font-display text-2xl font-bold text-white">{s.value}</p>
              </CardContent>
            </Card>
          ))}
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Tournament History</CardTitle>
          </CardHeader>
          <CardContent>
            {(historyRows ?? []).length === 0 ? (
              <p className="text-sm text-slate-400">
                No tournament history yet.{' '}
                <Link href="/tournaments" className="text-cyan-300 underline">
                  Browse open tournaments
                </Link>
              </p>
            ) : (
              <div className="space-y-3">
                {(historyRows ?? []).map((item) => {
                  const tr = Array.isArray(item.tournaments) ? item.tournaments[0] : item.tournaments;
                  const tm = Array.isArray(item.teams) ? item.teams[0] : item.teams;
                  const reg = Array.isArray(tm?.registrations) ? tm?.registrations[0] : tm?.registrations;
                  return (
                    <div
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-4"
                    >
                      <div>
                        <p className="font-semibold text-white">
                          {tr ? pickLocalized(locale, tr.title_en, tr.title_hi) : 'Tournament'}
                        </p>
                        <p className="text-xs text-slate-400">
                          Team: {tm?.team_name} • {tr?.start_at ? formatDateTime(tr.start_at, locale) : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge>{reg?.status ?? 'roster_draft'}</Badge>
                        {tr?.slug && (
                          <Button variant="outline" size="sm" asChild>
                            <Link href={`/tournaments/${tr.slug}`}>View</Link>
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </DashboardOverviewExtras>
    </div>
  );
}
