/**
 * File: src/components/seo/mode-tournaments-view.tsx
 * Kya Kam Hai (Job): SEO/SXO UI component (mode-tournaments-view) emitting JSON-LD schemas, breadcrumbs & mode landing views.
 * Controls Features: @/i18n/navigation, @/features/tournaments/service, @/components/tournament/tournament-card.
 * Additional Controls: @/components/seo/public-landing-shell, @/lib/seo/metadata.
 * Exports: ModeTournamentsLandingView.
 * Schemas: CollectionPage, ItemList, ListItem.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { ArrowRight, Trophy } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { listPublicTournaments } from '@/features/tournaments/service';
import { TournamentCard } from '@/components/tournament/tournament-card';
import { PublicSeoLandingShell, type SeoSectionBlock } from '@/components/seo/public-landing-shell';
import { getSiteUrl } from '@/lib/seo/metadata';

export async function ModeTournamentsLandingView({
  locale,
  mode,
  pathname,
  badge,
  title,
  intro,
  breadcrumbLabel,
  sections,
}: {
  locale: string;
  mode: 'solo' | 'duo' | 'squad';
  pathname: string;
  badge: string;
  title: string;
  intro: string;
  breadcrumbLabel: string;
  sections: SeoSectionBlock[];
}) {
  const { items } = await listPublicTournaments({ mode, pageSize: 12, activeOnly: true });
  const siteUrl = getSiteUrl();
  const safeLocale = locale === 'hi' ? 'hi' : 'en';
  const extraSchemas: Array<Record<string, unknown>> = [
    {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: title,
      description: intro,
      url: `${siteUrl}/${safeLocale}${pathname}`,
    },
    ...(items.length > 0
      ? [
          {
            '@context': 'https://schema.org',
            '@type': 'ItemList',
            name: `${breadcrumbLabel} — Squad War`,
            itemListElement: items.map((item, idx) => ({
              '@type': 'ListItem',
              position: idx + 1,
              name: safeLocale === 'hi' ? item.title_hi || item.title_en : item.title_en,
              url: `${siteUrl}/${safeLocale}/tournaments/${item.slug}`,
            })),
          },
        ]
      : []),
  ];

  return (
    <PublicSeoLandingShell
      locale={locale}
      pathname={pathname}
      badge={badge}
      title={title}
      intro={intro}
      breadcrumbs={[
        { label: locale === 'hi' ? 'होम' : 'Home', href: '/' },
        { label: locale === 'hi' ? 'टूर्नामेंट' : 'Tournaments', href: '/tournaments' },
        { label: breadcrumbLabel },
      ]}
      sections={sections}
      extraSchemas={extraSchemas}
    >
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 font-display text-2xl font-bold text-white">
            <Trophy className="h-5 w-5 text-amber-400" />
            <span>
              {locale === 'hi'
                ? `सक्रिय ${breadcrumbLabel} लॉबी (${items.length})`
                : `Active ${breadcrumbLabel} Lobbies (${items.length})`}
            </span>
          </h2>
          <Link
            href="/tournaments"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-cyan-300 hover:underline"
          >
            <span>{locale === 'hi' ? 'सभी टूर्नामेंट देखें' : 'Browse All Tournaments'}</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        {items.length > 0 ? (
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {items.map((tournament) => (
              <TournamentCard key={tournament.id} tournament={tournament} />
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-slate-800 bg-slate-950/75 p-6 text-sm text-slate-300">
            {locale === 'hi'
              ? 'इस मोड में अभी कोई सक्रिय लॉबी नहीं है। सभी टूर्नामेंट देखें।'
              : 'No active lobbies in this mode right now.'}
          </div>
        )}
      </section>
    </PublicSeoLandingShell>
  );
}
