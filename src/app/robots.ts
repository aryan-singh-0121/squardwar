import type { MetadataRoute } from 'next';
import { getSiteUrl } from '@/lib/seo/metadata';

export default function robots(): MetadataRoute.Robots {
  const siteUrl = getSiteUrl();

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
          '/offline',
        ],
      },
    ],
    sitemap: `${siteUrl}/sitemap.xml`,
    host: siteUrl,
  };
}
