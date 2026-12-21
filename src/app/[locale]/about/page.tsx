/**
 * File: src/app/[locale]/about/page.tsx
 * Purpose: Next.js Server Page component rendering route /[locale]/about.
 * Exports: generateMetadata, AboutPage.
 * JSON-LD: Organization.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Rendered inside [locale] layout with Next.js App Router streaming.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import type { Metadata } from 'next';
import { buildPageMetadata, getSiteUrl } from '@/lib/seo/metadata';
import { PublicSeoLandingShell } from '@/components/seo/public-landing-shell';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const isHi = locale === 'hi';
  return buildPageMetadata({
    locale,
    pathname: '/about',
    title: isHi
      ? 'About Squad War | भारत का फ्री फायर टूर्नामेंट प्लेटफॉर्म'
      : 'About Squad War | Independent Free Fire Arena India',
    description: isHi
      ? 'Squad War कैसे सुरक्षित सोलो, डुओ और स्क्वाड फ्री फायर कस्टम रूम टूर्नामेंट, एंटी-चीट UID लॉबी और निष्पक्ष स्कोरिंग प्रदान करता है, जानें।'
      : 'Learn how Squad War runs verified Free Fire Solo, Duo & Squad custom room tournaments in India with UID lobby checks and fair scoring.',
    type: 'article',
  });
}

export default async function AboutPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const isHi = locale === 'hi';
  const siteUrl = getSiteUrl();

  const orgSchema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'Squad War',
    url: siteUrl,
    logo: `${siteUrl}/icons/icon-512.png`,
    email: 'squardsupport@gmail.com',
  };

  return (
    <PublicSeoLandingShell
      locale={locale}
      pathname="/about"
      badge={isHi ? 'SQUAD WAR PLATFORM' : 'ABOUT SQUAD WAR'}
      title={
        isHi
          ? 'Squad War — स्वतंत्र फ्री फायर कस्टम एरिना'
          : 'About Squad War'
      }
      intro={
        isHi
          ? 'सोलो, डुओ और स्क्वाड फ्री फायर कस्टम टूर्नामेंट के लिए स्वतंत्र कम्युनिटी प्लेटफॉर्म।'
          : 'Independent Indian community platform for Solo, Duo & Squad Free Fire custom tournaments.'
      }
      breadcrumbs={[
        { label: isHi ? 'होम' : 'Home', href: '/' },
        { label: isHi ? 'हमारे बारे में' : 'About' },
      ]}
      extraSchemas={[orgSchema]}
      sections={[
        {
          heading: isHi ? 'मिशन और फेयर प्ले' : 'Fair Play & Verified Lobbies',
          paragraphs: [
            isHi
              ? 'हर खिलाड़ी की UID, लॉबी सीट और अंक पूरी पारदर्शिता से सत्यापित किए जाते हैं।'
              : 'Verified UIDs, clear seat locks, and transparent kill + placement scoring.',
          ],
          bullets: [
            isHi ? 'स्वतंत्र प्लेटफॉर्म (Garena या Free Fire से संबद्ध नहीं)' : 'Independent platform (not affiliated with, endorsed, or sponsored by Garena or Free Fire)',
            isHi ? 'सत्यापित UID और लॉक्ड सीटें' : 'Verified player UID & locked lobby seats',
            isHi ? 'एंटी-बॉट सुरक्षा और विवाद समीक्षा' : 'Anti-cheat & dispute review support',
          ],
        },
        {
          heading: isHi ? 'रूम सुरक्षा और गोपनीयता' : 'Privacy & Room Security',
          paragraphs: [
            isHi
              ? 'निजी रूम ID व पासवर्ड केवल पंजीकृत खिलाड़ियों को दिखते हैं।'
              : 'Private Room IDs, passwords, and wallets are strictly access-controlled.',
          ],
          bullets: [
            isHi ? 'रूम क्रेडेंशियल केवल जॉइन खिलाड़ियों के लिए' : 'Room details shown only to joined players',
            isHi ? 'डैशबोर्ड सहायता व शिकायत डेस्क' : 'In-app support & grievance desk',
          ],
        },
      ]}
    />
  );
}
