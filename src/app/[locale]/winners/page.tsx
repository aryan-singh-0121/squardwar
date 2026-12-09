import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Crown, Flame } from 'lucide-react';
import { getPlatformPublicTelemetry } from '@/features/tournaments/service';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { ARENAX_CHARACTERS } from '@/lib/utilities/posters';
import { buildPageMetadata, getSiteUrl } from '@/lib/seo/metadata';
import { JsonLd } from '@/components/seo/json-ld';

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
    pathname: '/winners',
    title: isHi
      ? 'टूर्नामेंट विजेता और बूयाह चैंपियंस'
      : 'Tournament Winners & Booyah Hall of Fame',
    description: isHi
      ? 'Squad War फ्री फायर कस्टम टूर्नामेंट के सत्यापित विजेता, बूयाह चैंपियन और टॉप स्क्वाड हॉल ऑफ फेम देखें।'
      : 'Celebrate verified Squad War Free Fire custom tournament champions, Booyah leaders, and Hall of Fame winners across every map and season.',
  });
}

export default async function WinnersPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const tNav = await getTranslations('nav');
  const tCommon = await getTranslations('common');
  const { champions } = await getPlatformPublicTelemetry();
  const siteUrl = getSiteUrl();

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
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
      <div className="ax-ff-frame ax-ff-ember-glow relative mb-8 overflow-hidden rounded-2xl">
        <img
          src="/images/posters/booyah-grand-finals.svg"
          alt="Booyah Grand Finals Champions"
          className="h-56 w-full object-cover opacity-55 sm:h-64"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#08090F] via-[#08090F]/80 to-transparent" />
        <div className="absolute inset-0 flex flex-wrap items-center justify-between gap-4 p-6 sm:p-8">
          <div>
            <div className="mb-1.5 flex items-center gap-2 text-amber-400">
              <Flame className="h-4 w-4" />
              <span className="font-mono text-xs font-bold uppercase tracking-widest">
                HALL OF BOOYAH! CHAMPIONS
              </span>
            </div>
            <h1 className="ax-booyah-text font-display text-3xl font-bold sm:text-5xl">
              {tNav('winners')}
            </h1>
            <p className="mt-2 max-w-xl text-sm text-slate-300">
              Verified champions and Booyah leaders across ArenaX custom tournaments.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <img
              src={ARENAX_CHARACTERS.queen}
              alt="Booyah Queen"
              width={64}
              height={64}
              className="h-16 w-16 rounded-2xl border-2 border-amber-400 bg-slate-950 object-cover shadow-2xl"
            />
            <img
              src={ARENAX_CHARACTERS.captain}
              alt="Squad Captain"
              width={64}
              height={64}
              className="h-16 w-16 rounded-2xl border-2 border-orange-500 bg-slate-950 object-cover shadow-2xl"
            />
          </div>
        </div>
      </div>

      {champions.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-slate-400">
            {tCommon('noResults')}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {champions.map((c) => (
            <Card key={`${c.tournament_id}-${c.team_id}`} className="ax-glow-border">
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle className="flex items-center gap-2">
                  <Crown className="h-5 w-5 text-amber-400" />
                  <span>{c.team_name}</span>
                </CardTitle>
                <Badge variant="purple">{c.booyahs} Booyah</Badge>
              </CardHeader>
              <CardContent className="text-sm text-slate-300">
                Total Verified Points: <strong className="text-cyan-300">{c.total_points}</strong>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
