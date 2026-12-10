import type { MetadataRoute } from 'next';
import { headers } from 'next/headers';
import { getSiteUrl, resolveRequestSiteUrl } from '@/lib/seo/metadata';

export const dynamic = 'force-dynamic';

export default async function robots(): Promise<MetadataRoute.Robots> {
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

  return {
    rules: [
      {
        userAgent: '*',
        allow: [
          '/en',
          '/hi',
          '/en/tournaments',
          '/hi/tournaments',
          '/en/solo-tournaments',
          '/hi/solo-tournaments',
          '/en/duo-tournaments',
          '/hi/duo-tournaments',
          '/en/squad-tournaments',
          '/hi/squad-tournaments',
          '/en/how-to-join',
          '/hi/how-to-join',
          '/en/about',
          '/hi/about',
          '/en/faq',
          '/hi/faq',
          '/en/leaderboard',
          '/hi/leaderboard',
          '/en/winners',
          '/hi/winners',
          '/en/rules',
          '/hi/rules',
          '/en/contact',
          '/hi/contact',
          '/en/privacy-policy',
          '/hi/privacy-policy',
          '/en/terms',
          '/hi/terms',
        ],
        disallow: [
          '/api/',
          '/auth/',
          '/admin',
          '/ffadmin',
          '/en/admin',
          '/hi/admin',
          '/en/ffadmin',
          '/hi/ffadmin',
          '/en/dashboard',
          '/hi/dashboard',
          '/en/login',
          '/hi/login',
          '/en/register',
          '/hi/register',
          '/en/forgot-password',
          '/hi/forgot-password',
          '/en/reset-password',
          '/hi/reset-password',
          '/en/mfa',
          '/hi/mfa',
          '/en/maintenance',
          '/hi/maintenance',
          '/offline',
        ],
      },
    ],
    sitemap: `${siteUrl}/sitemap.xml`,
    host: siteUrl,
  };
}
