/**
 * File: src/app/sitemap.ts
 * Purpose: Next.js special App Router route/metadata handler (sitemap.ts).
 * Exports: dynamic, sitemap.
 * DB tables: tournaments.
 * Caching: unstable_cache.
 * Scope: Served directly by Next.js App Router for crawlers, PWA, auth callbacks, or error boundaries.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import type { MetadataRoute } from 'next';
import { unstable_cache } from 'next/cache';
import { headers } from 'next/headers';
import { routing } from '@/i18n/routing';
import { createPublicSupabaseClient } from '@/lib/supabase/public';
import { CACHE_TAGS } from '@/lib/cache/tags';
import { buildLanguageAlternates, getSiteUrl, resolveRequestSiteUrl } from '@/lib/seo/metadata';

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
  return [];
}

const getCachedSitemapTournaments = unstable_cache(
  fetchSitemapTournamentsRaw,
  ['arenax-sitemap-tournaments-v1'],
  { revalidate: 360, tags: [CACHE_TAGS.tournaments] }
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

const STATIC_LAST_MODIFIED: Record<string, string> = {
  '': '2026-12-10T10:00:00.000Z',
  '/tournaments': '2026-12-10T10:00:00.000Z',
  '/solo-tournaments': '2026-12-09T18:00:00.000Z',
  '/duo-tournaments': '2026-12-09T18:00:00.000Z',
  '/squad-tournaments': '2026-12-09T18:00:00.000Z',
  '/how-to-join': '2026-12-09T18:00:00.000Z',
  '/about': '2026-12-09T18:00:00.000Z',
  '/faq': '2026-12-09T18:00:00.000Z',
  '/leaderboard': '2026-12-10T09:00:00.000Z',
  '/winners': '2026-12-10T09:00:00.000Z',
  '/rules': '2026-12-09T18:00:00.000Z',
  '/contact': '2026-12-09T18:00:00.000Z',
  '/privacy-policy': '2026-12-09T18:00:00.000Z',
  '/terms': '2026-12-09T18:00:00.000Z',
  '/licenses': '2026-12-10T09:15:00.000Z',
};

const FALLBACK_TOURNAMENT_MODIFIED = new Date('2026-12-09T18:00:00.000Z');

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  let siteUrl = getSiteUrl();
  try {
    const reqHeaders = await headers();
    siteUrl = resolveRequestSiteUrl(
      reqHeaders.get('x-forwarded-host') ?? reqHeaders.get('host'),
      reqHeaders.get('x-forwarded-proto')
    );
  } catch {
    // Fallback cleanly outside request scope (e.g. Vitest unit tests)
  }

  const entries: MetadataRoute.Sitemap = [];

  for (const pathname of PUBLIC_STATIC_PATHS) {
    const alternates = { languages: buildLanguageAlternates(pathname || '/', siteUrl) };
    const staticLastMod = new Date(STATIC_LAST_MODIFIED[pathname] ?? '2026-12-09T18:00:00.000Z');
    for (const locale of routing.locales) {
      entries.push({
        url: `${siteUrl}/${locale}${pathname}`,
        lastModified: staticLastMod,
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
    const lastModified = row.updated_at ? new Date(row.updated_at) : FALLBACK_TOURNAMENT_MODIFIED;
    const alternates = { languages: buildLanguageAlternates(pathname, siteUrl) };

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
