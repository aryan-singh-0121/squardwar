/**
 * File: src/app/[locale]/how-to-join/page.tsx
 * Kya Kam Hai (Job): Next.js Server page rendering view & SEO metadata for /[locale]/how-to-join.
 * Controls Features: SEO/SXO canonical metadata, JSON-LD & AI crawler headers.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: generateMetadata, HowToJoinPage.
 * Schemas: Article, Organization, ImageObject.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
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
    pathname: '/how-to-join',
    title: isHi
      ? 'How to Join Free Fire Tournament | Squad War गाइड'
      : 'How to Join a Free Fire Tournament on Squad War',
    description: isHi
      ? 'Squad War पर फ्री फायर कस्टम टूर्नामेंट में कैसे शामिल हों: अकाउंट बनाएं, UID दर्ज करें, सीट चुनें और मैच से पहले रूम ID प्राप्त करें।'
      : 'Step-by-step guide to join Free Fire tournaments on Squad War: register, verify your UID, select your custom room seat & receive lobby credentials.',
    type: 'article',
  });
}

export default async function HowToJoinPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const isHi = locale === 'hi';
  const siteUrl = getSiteUrl();

  const articleSchema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: isHi
      ? 'फ्री फायर कस्टम टूर्नामेंट में शामिल होने की पूरी गाइड'
      : 'How to Join a Free Fire Custom Tournament on Squad War',
    author: {
      '@type': 'Organization',
      name: 'Squad War',
    },
    publisher: {
      '@type': 'Organization',
      name: 'Squad War',
      logo: {
        '@type': 'ImageObject',
        url: `${siteUrl}/icons/icon-512.png`,
      },
    },
    mainEntityOfPage: `${siteUrl}/${locale === 'hi' ? 'hi' : 'en'}/how-to-join`,
  };

  return (
    <PublicSeoLandingShell
      locale={locale}
      pathname="/how-to-join"
      badge={isHi ? 'PLAYER ONBOARDING GUIDE' : 'STEP-BY-STEP GUIDE'}
      title={
        isHi
          ? 'फ्री फायर कस्टम टूर्नामेंट में कैसे शामिल हों'
          : 'How to Join a Free Fire Custom Tournament on Squad War'
      }
      intro={
        isHi
          ? '4 आसान चरणों में सोलो, डुओ या स्क्वाड कस्टम मैच जॉइन करें।'
          : '4 quick steps to enter any Solo, Duo, or Squad match.'
      }
      breadcrumbs={[
        { label: isHi ? 'होम' : 'Home', href: '/' },
        { label: isHi ? 'कैसे जुड़ें' : 'How to Join' },
      ]}
      extraSchemas={[articleSchema]}
      sections={[
        {
          heading: isHi ? '1–2. अकाउंट और Free Fire UID' : 'Steps 1 & 2: Account & FF UID',
          paragraphs: [
            isHi
              ? 'साइन इन करें और अपनी सही Free Fire UID सेव करें।'
              : 'Sign in and verify your numeric Free Fire UID once.',
          ],
          bullets: [
            isHi ? 'नए अकाउंट नियम अनुसार बोनस/टोकन लागू' : 'Double-check your UID before joining',
            isHi ? 'डुओ/स्क्वाड रोस्टर डैशबोर्ड में सेव करें' : 'Save teammates in Dashboard -> Teams',
          ],
        },
        {
          heading: isHi ? '3–4. सीट चुनें और रूम ID पाएं' : 'Steps 3 & 4: Pick Seat & Room ID',
          paragraphs: [
            isHi
              ? 'लॉबी से खाली सीट चुनें और जॉइन करें। मैच से पहले रूम ID व पासवर्ड मिल जाएगा।'
              : 'Pick an open seat and confirm. Room ID & Password unlock before match start.',
          ],
          bullets: [
            isHi ? 'मैच से पहले अपनी सीट चेक करें' : 'Join your exact booked seat slot',
            isHi ? 'गलत सीट या बिना पंजीकृत UID पर किक हो सकते हैं' : 'Room details appear in Match Tickets & room page',
          ],
        },
      ]}
    />
  );
}
