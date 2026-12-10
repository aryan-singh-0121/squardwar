import type { MetadataRoute } from 'next';
import { unstable_cache } from 'next/cache';
import { routing } from '@/i18n/routing';
import { createPublicSupabaseClient } from '@/lib/supabase/public';
import { CACHE_TAGS } from '@/lib/cache/tags';
import { CURATED_ARENAX_TOURNAMENTS } from '@/features/tournaments/catalog';
import { buildLanguageAlternates, getSiteUrl } from '@/lib/seo/metadata';

export const dynamic = 'force-dynamic';

async function fetchSitemapTournamentsRaw(): Promise<Array<{ slug: string; updated_at?: string | null }>> {
  const supabase = createPublicSupabaseClient();
  if (supabase) {
    const { data, error } = await supabase
      .from('tournaments')
      .select('slug, updated_at')
      .neq('status', 'draft')
      .order('updated_at', { ascending: false })
      .limit(200);
    if (!error) {
      return data ?? [];
    }
  }
  return CURATED_ARENAX_TOURNAMENTS.map((t) => ({
    slug: t.slug,
    updated_at: t.updated_at,
  }));
}

const getCachedSitemapTournaments = unstable_cache(
  fetchSitemapTournamentsRaw,
  ['arenax-sitemap-tournaments-v1'],
  { revalidate: 60, tags: [CACHE_TAGS.tournaments] }
);

const PUBLIC_STATIC_PATHS = [
  '',
  '/tournaments',
  '/solo-tournaments',
  '/duo-tournaments',
  '/squad-tournaments',
  '/how-to-join',
  '/about',
  '/faq',
  '/leaderboard',
  '/winners',
  '/rules',
  '/contact',
  '/privacy-policy',
  '/terms',
  '/licenses',
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = getSiteUrl();
  const now = new Date();

  const entries: MetadataRoute.Sitemap = [];

  for (const pathname of PUBLIC_STATIC_PATHS) {
    const alternates = { languages: buildLanguageAlternates(pathname || '/') };
    for (const locale of routing.locales) {
      entries.push({
        url: `${siteUrl}/${locale}${pathname}`,
        lastModified: now,
        changeFrequency: pathname === '' || pathname === '/tournaments' ? 'hourly' : 'daily',
        priority: pathname === '' ? 1.0 : pathname === '/tournaments' ? 0.9 : 0.7,
        alternates,
      });
    }
  }

  const tournamentRows = process.env.VITEST
    ? await fetchSitemapTournamentsRaw()
    : await getCachedSitemapTournaments();

  for (const row of tournamentRows) {
    const pathname = `/tournaments/${row.slug}`;
    const lastModified = row.updated_at ? new Date(row.updated_at) : now;
    const alternates = { languages: buildLanguageAlternates(pathname) };

    for (const locale of routing.locales) {
      entries.push({
        url: `${siteUrl}/${locale}${pathname}`,
        lastModified,
        changeFrequency: 'hourly',
        priority: 0.85,
        alternates,
      });
    }
  }

  return entries;
}
