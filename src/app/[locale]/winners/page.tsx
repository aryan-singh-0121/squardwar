/**
 * File: src/app/[locale]/winners/page.tsx
 * Kya Kam Hai (Job): Next.js Server page rendering view & SEO metadata for /[locale]/winners.
 * Controls Features: SEO/SXO canonical metadata, JSON-LD & AI crawler headers, Rolling 7-day winners & daily IST leaderboard standings.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: revalidate, generateMetadata, WinnersPage.
 * Schemas: CollectionPage, BreadcrumbList, ListItem, ItemList.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Crown, Radio } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { getWeeklyWinnersLeaderboard } from '@/features/results/service';
import { buildPageMetadata, getSiteUrl } from '@/lib/seo/metadata';
import { JsonLd } from '@/components/seo/json-ld';
import { RealtimeLeaderboardListener } from '@/components/tournament/realtime-leaderboard';
import { DailyPlayerRankingsTable, TeamRankingsTable } from '@/components/tournament/rankings-tables';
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
  const {
    players: weeklyPlayers,
    champions,
    teams,
    rangeLabelIst,
  } = await getWeeklyWinnersLeaderboard(50);
  const siteUrl = getSiteUrl();

  return (
    <div className="mx-auto max-w-5xl px-3 py-4 sm:px-6 sm:py-8 lg:px-8">
      <JsonLd
        data={[
          {
            '@context': 'https://schema.org',
            '@type': 'CollectionPage',
            name: 'Tournament Winners & 7-Day Ranks',
            url: `${siteUrl}/${locale}/winners`,
            description: `Last 7 days (${rangeLabelIst}) verified Free Fire custom tournament winners on Squad War.`,
          },
          {
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Home', item: `${siteUrl}/${locale}` },
              { '@type': 'ListItem', position: 2, name: tNav('winners'), item: `${siteUrl}/${locale}/winners` },
            ],
          },
          ...(weeklyPlayers.length > 0
            ? [
                {
                  '@context': 'https://schema.org',
                  '@type': 'ItemList',
                  name: '7-Day Verified Winners',
                  numberOfItems: weeklyPlayers.length,
                  itemListElement: weeklyPlayers.slice(0, 15).map((p, idx) => ({
                    '@type': 'ListItem',
                    position: idx + 1,
                    name: `${p.game_nickname || p.username} (${p.wins} Wins, ${p.total_points} Pts)`,
                  })),
                },
              ]
            : []),
        ]}
      />
      <RealtimeLeaderboardListener />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-semibold text-white sm:text-2xl">
            Winners &amp; Ranks
          </h1>
          <p className="text-xs text-slate-400">
            Last 7 Days ({rangeLabelIst}) &bull; Auto-clears after 7 days
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/leaderboard"
            className="rounded-full border border-white/12 bg-white/[0.04] px-3 py-1 text-xs font-medium text-sky-300 transition hover:bg-white/[0.08]"
          >
            Daily Ranks &rarr;
          </Link>
          <Badge variant="success" className="gap-1.5">
            <Radio className="h-3 w-3" />
            <span>1W Live</span>
          </Badge>
        </div>
      </div>

      <Tabs defaultValue="daily-players">
        <TabsList className="w-full sm:w-auto">
          <TabsTrigger value="daily-players" className="flex-1 sm:flex-initial">
            Winners ({weeklyPlayers.length})
          </TabsTrigger>
          <TabsTrigger value="champions" className="flex-1 sm:flex-initial">
            Champions ({champions.length})
          </TabsTrigger>
          <TabsTrigger value="teams" className="flex-1 sm:flex-initial">
            Teams ({teams.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="daily-players">
          <Card className="overflow-hidden border-white/[0.08] bg-[#0B1018]/95">
            <CardContent className="p-0">
              <DailyPlayerRankingsTable players={weeklyPlayers} emptyLabel={tCommon('noResults')} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="champions">
          {champions.length === 0 ? (
            <Card className="border-white/[0.08] bg-[#0B1018]/95">
              <CardContent className="py-10 text-center text-sm text-slate-400">
                {tCommon('noResults')}
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {champions.map((c) => (
                <Card key={`${c.tournament_id}-${c.team_id}`} className="border-white/[0.08] bg-[#0B1018]/95">
                  <CardHeader className="flex flex-row items-center justify-between pb-2">
                    <CardTitle className="flex items-center gap-2 text-base">
                      <Crown className="h-4 w-4 text-sky-300" />
                      <span>{c.team_name}</span>
                    </CardTitle>
                    <Badge variant="default">{c.booyahs} Booyah</Badge>
                  </CardHeader>
                  <CardContent className="text-xs text-slate-300">
                    Points: <strong className="text-emerald-300">{c.total_points}</strong>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="teams">
          <Card className="overflow-hidden border-white/[0.08] bg-[#0B1018]/95">
            <CardContent className="p-0">
              <TeamRankingsTable teams={teams} locale={locale} emptyLabel={tCommon('noResults')} />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
