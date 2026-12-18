import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { CalendarDays, Crown, Flame, Radio, Trophy } from 'lucide-react';
import { getPlatformPublicTelemetry } from '@/features/tournaments/service';
import { getDailyAllPlayersLeaderboard, getGlobalLeaderboards } from '@/features/results/service';
import { pickLocalized } from '@/lib/utilities/cn';
import { ARENAX_CHARACTERS } from '@/lib/utilities/posters';
import { buildPageMetadata, getSiteUrl } from '@/lib/seo/metadata';
import { JsonLd } from '@/components/seo/json-ld';
import { RealtimeLeaderboardListener } from '@/components/tournament/realtime-leaderboard';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

export const revalidate = 60;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const isHi = locale === 'hi';
  return buildPageMetadata({
    locale,
    pathname: '/winners',
    title: isHi
      ? 'टूर्नामेंट विजेता और दैनिक रैंकिंग'
      : 'Tournament Winners & Daily Player Ranks',
    description: isHi
      ? 'Squad War फ्री फायर कस्टम टूर्नामेंट के सत्यापित विजेता, बूयाह चैंपियन और आज की दैनिक खिलाड़ी रैंकिंग देखें।'
      : 'View daily Squad War player rankings, verified Free Fire custom tournament champions, Booyah wins, and team standings.',
  });
}

export default async function WinnersPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const tNav = await getTranslations('nav');
  const tCommon = await getTranslations('common');
  const [{ champions }, { players: dailyPlayers, dateLabelIst }, { teams }] = await Promise.all([
    getPlatformPublicTelemetry(),
    getDailyAllPlayersLeaderboard(200),
    getGlobalLeaderboards(),
  ]);
  const siteUrl = getSiteUrl();

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: `${siteUrl}/${locale}` },
            { '@type': 'ListItem', position: 2, name: tNav('winners'), item: `${siteUrl}/${locale}/winners` },
          ],
        }}
      />
      <RealtimeLeaderboardListener />

      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/[0.07] bg-[#0B101C]/95 p-5 sm:p-6">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
            <Flame className="h-3.5 w-3.5 text-orange-400" /> Winners &amp; Daily Standings
          </div>
          <h1 className="font-display text-2xl font-bold text-white sm:text-3xl">
            Winners &amp; Daily Ranks ({dateLabelIst})
          </h1>
          <p className="text-xs text-slate-400 sm:text-sm">
            Today&apos;s top ranked players (resets daily 12 AM IST), tournament champions &amp; squad standings.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Badge variant="warning">
            <CalendarDays className="h-3.5 w-3.5" />
            <span>Today (IST)</span>
          </Badge>
          <Badge variant="success">
            <Radio className="h-3.5 w-3.5" />
            <span>Live</span>
          </Badge>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={ARENAX_CHARACTERS.captain}
            alt="Squad Captain"
            width={48}
            height={48}
            className="hidden h-12 w-12 rounded-xl border border-amber-400/40 bg-slate-950 object-cover sm:block"
          />
        </div>
      </div>

      <Tabs defaultValue="daily-players">
        <TabsList>
          <TabsTrigger value="daily-players">Daily Ranks ({dailyPlayers.length})</TabsTrigger>
          <TabsTrigger value="champions">Champions ({champions.length})</TabsTrigger>
          <TabsTrigger value="teams">Teams ({teams.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="daily-players">
          <Card className="border-white/[0.07] bg-[#0B101C]/95">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-lg">
                <Trophy className="h-5 w-5 text-amber-400" />
                <span>Today&apos;s Player Standings</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {dailyPlayers.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-400">{tCommon('noResults')}</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-800 text-xs uppercase text-slate-400">
                        <th className="py-2.5">Rank</th>
                        <th className="py-2.5">Player</th>
                        <th className="py-2.5">Matches</th>
                        <th className="py-2.5">Wins</th>
                        <th className="py-2.5">Kills</th>
                        <th className="py-2.5 text-right">Points</th>
                      </tr>
                    </thead>
                    <tbody>
                      {dailyPlayers.map((p, idx) => (
                        <tr key={p.player_id} className="border-b border-slate-800/60">
                          <td className={`py-2.5 font-bold tabular-nums ${idx < 3 && p.wins > 0 ? 'text-amber-300' : 'text-cyan-300'}`}>
                            #{idx + 1}
                          </td>
                          <td className="py-2.5">
                            <p className="font-semibold text-white">{p.game_nickname || p.username}</p>
                            <p className="text-xs text-slate-400">@{p.username}</p>
                          </td>
                          <td className="py-2.5 text-slate-300 tabular-nums">{p.matches_played}</td>
                          <td className="py-2.5 font-semibold text-emerald-300 tabular-nums">{p.wins}</td>
                          <td className="py-2.5 text-slate-300 tabular-nums">{p.team_kills}</td>
                          <td className="py-2.5 text-right font-display text-base font-bold text-white tabular-nums">
                            {p.total_points}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="champions">
          {champions.length === 0 ? (
            <Card className="border-white/[0.07] bg-[#0B101C]/95">
              <CardContent className="py-12 text-center text-sm text-slate-400">
                {tCommon('noResults')}
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {champions.map((c) => (
                <Card key={`${c.tournament_id}-${c.team_id}`} className="border-white/[0.07] bg-[#0B101C]/95">
                  <CardHeader className="flex flex-row items-center justify-between pb-2">
                    <CardTitle className="flex items-center gap-2 text-base">
                      <Crown className="h-4 w-4 text-amber-400" />
                      <span>{c.team_name}</span>
                    </CardTitle>
                    <Badge variant="purple">{c.booyahs} Booyah</Badge>
                  </CardHeader>
                  <CardContent className="text-xs text-slate-300">
                    Points: <strong className="text-cyan-300">{c.total_points}</strong>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="teams">
          <Card className="border-white/[0.07] bg-[#0B101C]/95">
            <CardHeader>
              <CardTitle>Team Leaderboard</CardTitle>
            </CardHeader>
            <CardContent>
              {teams.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-400">{tCommon('noResults')}</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-800 text-xs uppercase text-slate-400">
                        <th className="py-3">Rank</th>
                        <th className="py-3">Team</th>
                        <th className="py-3">Tournament</th>
                        <th className="py-3">Booyahs</th>
                        <th className="py-3">Kills</th>
                        <th className="py-3 text-right">Points</th>
                      </tr>
                    </thead>
                    <tbody>
                      {teams.map((row, idx) => {
                        const tr = Array.isArray(row.tournaments) ? row.tournaments[0] : row.tournaments;
                        return (
                          <tr key={`${row.tournament_id}-${row.team_id}`} className="border-b border-slate-800/60">
                            <td className="py-3 font-bold text-violet-300">#{idx + 1}</td>
                            <td className="py-3 font-semibold text-white">
                              {row.team_name} {row.team_tag ? `[${row.team_tag}]` : ''}
                            </td>
                            <td className="py-3 text-slate-300">
                              {tr ? pickLocalized(locale, tr.title_en, tr.title_hi) : '-'}
                            </td>
                            <td className="py-3 text-amber-300">{row.booyahs}</td>
                            <td className="py-3 text-slate-300">{row.total_kills}</td>
                            <td className="py-3 text-right font-display text-lg font-bold text-white">
                              {row.total_points}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
