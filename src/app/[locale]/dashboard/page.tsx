/**
 * File: src/app/[locale]/dashboard/page.tsx
 * Kya Kam Hai (Job): Next.js Server page rendering view & SEO metadata for /[locale]/dashboard.
 * Controls Features: Dual-Token (A win / AR entry) balance & rules, L1 + Cloudflare D1 + Next.js ISR caching.
 * Key UI Sections: Recent Matches.
 * Exports: dynamic, DashboardOverviewPage.
 * Tables: leaderboard_player_view, team_members, token_wallets, match_tickets.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { unstable_cache } from 'next/cache';
import { getTranslations } from 'next-intl/server';
import { Trophy, Crosshair, Flame, Award, Hash, Wallet, Ticket, Settings, History, ShieldCheck } from 'lucide-react';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createPublicSupabaseClient } from '@/lib/supabase/public';
import { CACHE_TAGS } from '@/lib/cache/tags';
import { getAuthSessionContext } from '@/features/auth/session';
import { formatDateTime, pickLocalized } from '@/lib/utilities/cn';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Link } from '@/i18n/navigation';
import { Button } from '@/components/ui/button';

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
  { revalidate: 300, tags: [CACHE_TAGS.tournaments] }
);

export default async function DashboardOverviewPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const [{ locale }, session, supabase, t] = await Promise.all([
    params,
    getAuthSessionContext(),
    createServerSupabaseClient(),
    getTranslations('dashboard'),
  ]);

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
            {session.profile?.game_nickname ? (
              <>
                <strong className="text-white">{session.profile.game_nickname}</strong> &bull;{' '}
              </>
            ) : null}
            FF UID:{' '}
            <strong className="font-mono text-cyan-300">
              {session.profile?.freefire_uid || 'Not configured'}
            </strong>
            {session.profile?.ff_level ? (
              <span className="ml-2 rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[11px] font-bold text-amber-300">
                Lv.{session.profile.ff_level}
              </span>
            ) : null}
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
          <CardContent className="space-y-3 p-5">
            <p className="text-xs font-bold uppercase text-slate-400">Wallet Balances</p>
            <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-500/25 bg-slate-950/60 px-3 py-2">
              <div>
                <p className="text-[11px] font-semibold uppercase text-amber-300">A Tokens</p>
                <p className="font-display text-2xl font-bold text-amber-300 tabular-nums">
                  {wallet?.balance ?? 0} A
                </p>
              </div>
              <Button size="sm" variant="outline" asChild className="border-amber-400/40 text-amber-200 hover:text-white">
                <Link href="/dashboard/wallet?tab=withdraw">
                  <Wallet className="h-3.5 w-3.5 text-amber-400" /> Withdraw
                </Link>
              </Button>
            </div>
            <div className="flex items-center justify-between gap-3 rounded-xl border border-cyan-500/25 bg-slate-950/60 px-3 py-2">
              <div>
                <p className="text-[11px] font-semibold uppercase text-cyan-300">AR Tokens</p>
                <p className="font-display text-2xl font-bold text-cyan-300 tabular-nums">
                  {wallet?.ar_balance ?? 0} AR
                </p>
              </div>
              <Button size="sm" asChild>
                <Link href="/dashboard/wallet?tab=buy">Add Money</Link>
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

      {/* Essential Function Directory */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
        <Link
          href="/tournaments"
          className="ax-glass-card flex items-center gap-2.5 rounded-2xl border border-slate-800/90 p-3.5 transition hover:border-cyan-400/50 sm:gap-3 sm:p-4"
        >
          <Trophy className="h-5 w-5 shrink-0 text-cyan-400" />
          <div>
            <p className="text-sm font-bold text-white">Join Matches</p>
            <p className="text-[11px] text-slate-400">1v1 / 2v2 / 4v4</p>
          </div>
        </Link>
        <Link
          href="/dashboard/history"
          className="ax-glass-card flex items-center gap-2.5 rounded-2xl border border-slate-800/90 p-3.5 transition hover:border-amber-400/50 sm:gap-3 sm:p-4"
        >
          <History className="h-5 w-5 shrink-0 text-amber-400" />
          <div>
            <p className="text-sm font-bold text-white">Match History</p>
            <p className="text-[11px] text-slate-400">Results &amp; Points</p>
          </div>
        </Link>
        <Link
          href="/dashboard/profile"
          className="ax-glass-card flex items-center gap-2.5 rounded-2xl border border-slate-800/90 p-3.5 transition hover:border-emerald-400/50 sm:gap-3 sm:p-4"
        >
          <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-400" />
          <div>
            <p className="text-sm font-bold text-white">FF Profile</p>
            <p className="text-[11px] text-slate-400">IGN &amp; FF UID</p>
          </div>
        </Link>
        <Link
          href="/dashboard/settings"
          className="ax-glass-card flex items-center gap-2.5 rounded-2xl border border-slate-800/90 p-3.5 transition hover:border-violet-400/50 sm:gap-3 sm:p-4"
        >
          <Settings className="h-5 w-5 shrink-0 text-violet-400" />
          <div>
            <p className="text-sm font-bold text-white">Settings</p>
            <p className="text-[11px] text-slate-400">Password, Security &amp; Support</p>
          </div>
        </Link>
      </div>

      {/* Player Stats Strip */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 lg:grid-cols-5">
        {stats.map((s, idx) => (
          <Card key={s.label} className={idx === 4 ? 'col-span-2 sm:col-span-1' : ''}>
            <CardContent className="p-3.5 sm:p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400">{s.label}</span>
                <s.icon className={`h-4 w-4 ${s.color}`} />
              </div>
              <p className="mt-1.5 font-display text-2xl font-bold text-white sm:mt-2">{s.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Recent Match Log */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
          <CardTitle className="text-lg">Recent Matches</CardTitle>
          <Button size="sm" variant="outline" asChild>
            <Link href="/dashboard/history">View All</Link>
          </Button>
        </CardHeader>
        <CardContent>
          {(historyRows ?? []).length === 0 ? (
            <p className="text-sm text-slate-400">
              No matches joined yet.{' '}
              <Link href="/tournaments" className="text-cyan-300 underline">
                Browse open matches
              </Link>
            </p>
          ) : (
            <div className="space-y-2.5">
              {(historyRows ?? []).slice(0, 5).map((item) => {
                const tr = Array.isArray(item.tournaments) ? item.tournaments[0] : item.tournaments;
                const tm = Array.isArray(item.teams) ? item.teams[0] : item.teams;
                const reg = Array.isArray(tm?.registrations) ? tm?.registrations[0] : tm?.registrations;
                return (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5"
                  >
                    <div>
                      <p className="text-sm font-semibold text-white">
                        {tr ? pickLocalized(locale, tr.title_en, tr.title_hi) : 'Tournament'}
                      </p>
                      <p className="text-xs text-slate-400">
                        {tm?.team_name} &bull; {tr?.start_at ? formatDateTime(tr.start_at, locale) : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge>{reg?.status ?? 'joined'}</Badge>
                      {tr?.slug && (
                        <Button variant="outline" size="sm" asChild>
                          <Link href={`/tournaments/${tr.slug}`}>Room</Link>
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
    </div>
  );
}
