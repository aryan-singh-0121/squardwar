/**
 * File: src/app/[locale]/solo-tournaments/page.tsx
 * Kya Kam Hai (Job): Next.js Server page rendering view & SEO metadata for /[locale]/solo-tournaments.
 * Controls Features: SEO/SXO canonical metadata, JSON-LD & AI crawler headers.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: revalidate, generateMetadata, SoloTournamentsPage.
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
    pathname: '/solo-tournaments',
    title: isHi
      ? 'Free Fire Solo Tournaments India | सोलो कस्टम मैच'
      : 'Free Fire Solo Tournaments India | Custom Rooms',
    description: isHi
      ? 'भारत में फ्री फायर सोलो कस्टम रूम टूर्नामेंट में शामिल हों। हर किल और रैंक के लिए स्पष्ट स्कोरिंग, सत्यापित UID सीटें और निष्पक्ष नियम।'
      : 'Compete in Free Fire Solo custom room tournaments in India on Squad War. Clear kill & placement points, locked lobby seats & verified UID entry.',
  });
}

export default async function SoloTournamentsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const isHi = locale === 'hi';

  return (
    <ModeTournamentsLandingView
      locale={locale}
      mode="solo"
      pathname="/solo-tournaments"
      badge="SOLO • 1V48 CUSTOM LOBBY"
      breadcrumbLabel={isHi ? 'सोलो टूर्नामेंट' : 'Solo Tournaments'}
      title={
        isHi
          ? 'फ्री फायर सोलो टूर्नामेंट (भारत) — कस्टम रूम एरिना'
          : 'Free Fire Solo Custom Room Tournaments in India'
      }
      intro={
        isHi
          ? 'सोलो कस्टम लॉबी में उतरें — लॉक्ड सीटें और पारदर्शी स्कोरिंग।'
          : 'Solo custom Free Fire rooms with locked seats and clear scoring.'
      }
      sections={[
        {
          heading: isHi ? 'स्कोरिंग व नियम' : 'Scoring & Rules',
          paragraphs: [
            isHi
              ? 'अंक रैंक प्लेसमेंट और प्रति किल से गिने जाते हैं।'
              : 'Points count both placement rank and verified kills.',
          ],
          bullets: [
            isHi ? 'सोलो में टीमिंग करने पर अयोग्य घोषित किया जाएगा।' : 'No cross-teaming in solo matches.',
            isHi ? 'पंजीकृत Free Fire UID से ही रूम में जुड़ें।' : 'Join with your registered Free Fire UID only.',
          ],
        },
        {
          heading: isHi ? 'मैच चेकलिस्ट' : 'Match Checklist',
          paragraphs: [
            isHi
              ? 'शुरू होने से 10–15 मिनट पहले अपनी सीट व लोडआउट जांच लें।'
              : 'Join the room 10–15 minutes early in your booked seat.',
          ],
          bullets: [
            isHi ? 'एमुलेटर और हैक सख्त वर्जित हैं।' : 'Mobile fair play only — zero hacks or scripts.',
            isHi ? 'परिणाम और विवाद डैशबोर्ड में देखें।' : 'Official scores post to standings.',
          ],
        },
      ]}
    />
  );
}
