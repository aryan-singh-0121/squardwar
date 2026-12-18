import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Trophy, Radio, CalendarDays } from 'lucide-react';
import { getDailyAllPlayersLeaderboard, getGlobalLeaderboards } from '@/features/results/service';
import { pickLocalized } from '@/lib/utilities/cn';
import { buildPageMetadata, getSiteUrl } from '@/lib/seo/metadata';
import { JsonLd } from '@/components/seo/json-ld';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { RealtimeLeaderboardListener } from '@/components/tournament/realtime-leaderboard';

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
    pathname: '/leaderboard',
    title: isHi
      ? 'दैनिक खिलाड़ी रैंकिंग और लीडरबोर्ड'
      : 'Daily Player Rankings & Standings',
    description: isHi
      ? 'Squad War पर आज की दैनिक फ्री फायर रैंकिंग और सभी खिलाड़ियों के आज के जीत व पॉइंट्स देखें।'
      : 'Live daily Free Fire custom tournament player rankings on Squad War, refreshed daily with today matches and verified wins.',
  });
}

export default async function LeaderboardPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const tNav = await getTranslations('nav');
  const tCommon = await getTranslations('common');
  const [{ players: dailyPlayers, dateLabelIst }, { teams }] = await Promise.all([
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
            { '@type': 'ListItem', position: 2, name: tNav('leaderboard'), item: `${siteUrl}/${locale}/leaderboard` },
          ],
        }}
      />
      <RealtimeLeaderboardListener />
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-white sm:text-3xl">
            Daily Rankings ({dateLabelIst})
          </h1>
          <p className="mt-1 text-xs text-slate-400 sm:text-sm">
            All players&apos; live daily standings • resets daily at 12:00 AM IST.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="warning">
            <CalendarDays className="h-3.5 w-3.5" />
            <span>Today (IST)</span>
          </Badge>
          <Badge variant="success">
            <Radio className="h-3.5 w-3.5" />
            <span>Live Sync</span>
          </Badge>
        </div>
      </div>

      <Tabs defaultValue="players">
        <TabsList>
          <TabsTrigger value="players">Daily Players ({dailyPlayers.length})</TabsTrigger>
          <TabsTrigger value="teams">Teams ({teams.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="players">
          <Card>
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
                        <th className="py-2.5">Wins Today</th>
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

        <TabsContent value="teams">
          <Card>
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
