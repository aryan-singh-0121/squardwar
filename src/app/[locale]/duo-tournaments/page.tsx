/**
 * File: src/app/[locale]/duo-tournaments/page.tsx
 * Kya Kam Hai (Job): Next.js Server page rendering view & SEO metadata for /[locale]/duo-tournaments.
 * Controls Features: SEO/SXO canonical metadata, JSON-LD & AI crawler headers.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: revalidate, generateMetadata, DuoTournamentsPage.
 * Dependencies: next, @/lib/seo/metadata, @/components/seo/mode-tournaments-view.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import type { Metadata } from 'next';
import { buildPageMetadata } from '@/lib/seo/metadata';
import { ModeTournamentsLandingView } from '@/components/seo/mode-tournaments-view';

export const revalidate = 120;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const isHi = locale === 'hi';
  return buildPageMetadata({
    locale,
    pathname: '/duo-tournaments',
    title: isHi
      ? 'Free Fire Duo Tournaments India | डुओ कस्टम मैच'
      : 'Free Fire Duo Tournaments India | Partner Lobbies',
    description: isHi
      ? 'अपने डुओ पार्टनर के साथ फ्री फायर डुओ कस्टम रूम टूर्नामेंट खेलें। समन्वित टीम सीट आवंटन, लाइव लीडरबोर्ड और निष्पक्ष नियम।'
      : 'Play Free Fire Duo custom room tournaments in India on Squad War. Register your 2-player pair, choose partner lobby seats & climb standings.',
  });
}

export default async function DuoTournamentsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const isHi = locale === 'hi';

  return (
    <ModeTournamentsLandingView
      locale={locale}
      mode="duo"
      pathname="/duo-tournaments"
      badge="DUO • 2-PLAYER TEAM LOBBY"
      breadcrumbLabel={isHi ? 'डुओ टूर्नामेंट' : 'Duo Tournaments'}
      title={
        isHi
          ? 'फ्री फायर डुओ टूर्नामेंट — 2-खिलाड़ी कस्टम रूम'
          : 'Free Fire Duo Custom Room Tournaments in India'
      }
      intro={
        isHi
          ? 'पार्टनर के साथ 2v2 और डुओ बैटल रॉयल कस्टम लॉबी खेलें।'
          : '2-player Free Fire custom rooms with coordinated seats and fair scoring.'
      }
      sections={[
        {
          heading: isHi ? 'सीट व पार्टनर सत्यापन' : 'Duo Seats & UIDs',
          paragraphs: [
            isHi
              ? 'दोनों खिलाड़ियों की सही Free Fire UID लॉबी सीट से जुड़ी होनी चाहिए।'
              : 'Both players need accurate Free Fire UIDs linked to the team seat.',
          ],
          bullets: [
            isHi ? 'शुरू होने से पहले अपनी निर्धारित सीट पर बैठें।' : 'Take your assigned duo seat before launch.',
            isHi ? 'क्लैश स्क्वाड व BR डुओ दोनों प्रारूप उपलब्ध हैं।' : 'Supports 2v2 Clash Squad & Duo BR.',
          ],
        },
        {
          heading: isHi ? 'डुओ नियम' : 'Duo Rules',
          paragraphs: [
            isHi
              ? 'बिना पंजीकृत सब्सटीट्यूट या अकाउंट शेयरिंग पर टीम अयोग्य होगी।'
              : 'Unregistered subs or account sharing cause disqualification.',
          ],
          bullets: [
            isHi ? 'रूम ID केवल कन्फर्म पार्टनर्स को दिखेगी।' : 'Room IDs unlock only for joined players.',
            isHi ? 'स्कोर विवाद डैशबोर्ड से दर्ज करें।' : 'File match disputes in Dashboard.',
          ],
        },
      ]}
    />
  );
}
