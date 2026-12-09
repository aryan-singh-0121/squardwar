import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Trophy, Radio } from 'lucide-react';
import { getGlobalLeaderboards } from '@/features/results/service';
import { pickLocalized } from '@/lib/utilities/cn';
import { buildPageMetadata, getSiteUrl } from '@/lib/seo/metadata';
import { JsonLd } from '@/components/seo/json-ld';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { RealtimeLeaderboardListener } from '@/components/tournament/realtime-leaderboard';

export const dynamic = 'force-dynamic';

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
      ? 'सत्यापित खिलाड़ी और टीम लीडरबोर्ड रैंकिंग'
      : 'Verified Free Fire Rankings & Standings',
    description: isHi
      ? 'Squad War के सत्यापित फ्री फायर खिलाड़ी और टीम लीडरबोर्ड, कुल पॉइंट्स, जीत और लाइव मैच स्टैंडिंग देखें।'
      : 'Track verified Free Fire custom tournament player rankings, squad standings, wins, and Booyah points updated in real time on Squad War.',
  });
}

export default async function LeaderboardPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const tNav = await getTranslations('nav');
  const tCommon = await getTranslations('common');
  const { players, teams } = await getGlobalLeaderboards();

  const siteUrl = getSiteUrl();

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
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
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-white sm:text-4xl">
            {tNav('leaderboard')}
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Verified Free Fire custom tournament standings powered by server-side scoring.
          </p>
        </div>
        <Badge variant="success">
          <Radio className="h-3.5 w-3.5" />
          <span>Realtime Sync</span>
        </Badge>
      </div>

      <Tabs defaultValue="players">
        <TabsList>
          <TabsTrigger value="players">Player Rankings</TabsTrigger>
          <TabsTrigger value="teams">Team Standings</TabsTrigger>
        </TabsList>

        <TabsContent value="players">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Trophy className="h-5 w-5 text-cyan-400" />
                <span>Player Leaderboard</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {players.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-400">{tCommon('noResults')}</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-800 text-xs uppercase text-slate-400">
                        <th className="py-3">Rank</th>
                        <th className="py-3">Player</th>
                        <th className="py-3">Tournaments</th>
                        <th className="py-3">Matches</th>
                        <th className="py-3">Wins</th>
                        <th className="py-3 text-right">Points</th>
                      </tr>
                    </thead>
                    <tbody>
                      {players.map((p, idx) => (
                        <tr key={p.player_id} className="border-b border-slate-800/60">
                          <td className="py-3 font-bold text-cyan-300">#{idx + 1}</td>
                          <td className="py-3">
                            <p className="font-semibold text-white">{p.game_nickname || p.username}</p>
                            <p className="text-xs text-slate-400">@{p.username}</p>
                          </td>
                          <td className="py-3 text-slate-300">{p.tournaments_joined}</td>
                          <td className="py-3 text-slate-300">{p.matches_played}</td>
                          <td className="py-3 text-emerald-300">{p.wins}</td>
                          <td className="py-3 text-right font-display text-lg font-bold text-white">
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
