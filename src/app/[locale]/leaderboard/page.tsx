/**
 * File: src/app/[locale]/leaderboard/page.tsx
 * Purpose: Next.js Server Page component rendering route /[locale]/leaderboard.
 * Exports: revalidate, generateMetadata, LeaderboardPage.
 * JSON-LD: CollectionPage, BreadcrumbList, ListItem, ItemList.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Rendered inside [locale] layout with ISR revalidation.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Radio } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { getDailyAllPlayersLeaderboard, getGlobalLeaderboards } from '@/features/results/service';
import { buildPageMetadata, getSiteUrl } from '@/lib/seo/metadata';
import { JsonLd } from '@/components/seo/json-ld';
import { Card, CardContent } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { RealtimeLeaderboardListener } from '@/components/tournament/realtime-leaderboard';
import { DailyPlayerRankingsTable, TeamRankingsTable } from '@/components/tournament/rankings-tables';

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
    getDailyAllPlayersLeaderboard(50),
    getGlobalLeaderboards(),
  ]);

  const siteUrl = getSiteUrl();

  return (
    <div className="mx-auto max-w-5xl px-3 py-4 sm:px-6 sm:py-8 lg:px-8">
      <JsonLd
        data={[
          {
            '@context': 'https://schema.org',
            '@type': 'CollectionPage',
            name: 'Daily Player Rankings',
            url: `${siteUrl}/${locale}/leaderboard`,
            description: `Daily verified Free Fire custom tournament player rankings on Squad War (${dateLabelIst}).`,
          },
          {
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Home', item: `${siteUrl}/${locale}` },
              { '@type': 'ListItem', position: 2, name: tNav('leaderboard'), item: `${siteUrl}/${locale}/leaderboard` },
            ],
          },
          ...(dailyPlayers.length > 0
            ? [
                {
                  '@context': 'https://schema.org',
                  '@type': 'ItemList',
                  name: 'Daily Player Standings',
                  numberOfItems: dailyPlayers.length,
                  itemListElement: dailyPlayers.slice(0, 15).map((p, idx) => ({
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
            Daily Rankings
          </h1>
          <p className="text-xs text-slate-400">{dateLabelIst} &bull; Resets 12 AM IST</p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/winners"
            className="rounded-full border border-white/12 bg-white/[0.04] px-3 py-1 text-xs font-medium text-sky-300 transition hover:bg-white/[0.08]"
          >
            7-Day Winners &rarr;
          </Link>
          <Badge variant="success" className="gap-1.5">
            <Radio className="h-3 w-3" />
            <span>Live</span>
          </Badge>
        </div>
      </div>

      <Tabs defaultValue="players">
        <TabsList className="w-full sm:w-auto">
          <TabsTrigger value="players" className="flex-1 sm:flex-initial">
            Players ({dailyPlayers.length})
          </TabsTrigger>
          <TabsTrigger value="teams" className="flex-1 sm:flex-initial">
            Teams ({teams.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="players">
          <Card className="overflow-hidden border-white/[0.08] bg-[#0B1018]/95">
            <CardContent className="p-0">
              <DailyPlayerRankingsTable players={dailyPlayers} emptyLabel={tCommon('noResults')} />
            </CardContent>
          </Card>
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
