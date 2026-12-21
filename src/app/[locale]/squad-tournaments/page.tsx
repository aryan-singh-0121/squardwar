/**
 * File: src/app/[locale]/squad-tournaments/page.tsx
 * Kya Kam Hai (Job): Next.js Server page rendering view & SEO metadata for /[locale]/squad-tournaments.
 * Controls Features: SEO/SXO canonical metadata, JSON-LD & AI crawler headers.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: revalidate, generateMetadata, SquadTournamentsPage.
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
    pathname: '/squad-tournaments',
    title: isHi
      ? 'Free Fire Squad Tournaments India | 4v4 & फुल मैप'
      : 'Free Fire Squad Tournaments India | 4v4 Custom Rooms',
    description: isHi
      ? 'अपने 4-खिलाड़ी स्क्वाड के साथ फ्री फायर स्क्वाड कस्टम रूम और क्लैश स्क्वाड 4v4 टूर्नामेंट में खेलें। टीम बनाम टीम स्लॉट और लाइव अंक तालिका।'
      : 'Register your 4-player team for Free Fire Squad & Clash Squad 4v4 custom room tournaments on Squad War. Ally vs Enemy room view & official scoring.',
  });
}

export default async function SquadTournamentsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const isHi = locale === 'hi';

  return (
    <ModeTournamentsLandingView
      locale={locale}
      mode="squad"
      pathname="/squad-tournaments"
      badge="SQUAD • 4-PLAYER & 4V4 CLASH SQUAD"
      breadcrumbLabel={isHi ? 'स्क्वाड टूर्नामेंट' : 'Squad Tournaments'}
      title={
        isHi
          ? 'फ्री फायर स्क्वाड टूर्नामेंट — 4v4 और फुल-मैप कस्टम रूम'
          : 'Free Fire Squad & 4v4 Custom Tournaments in India'
      }
      intro={
        isHi
          ? '4v4 क्लैश स्क्वाड और 48-प्लेयर स्क्वाड कस्टम रूम प्रतियोगिताएं।'
          : '4v4 Clash Squad & 48P Squad custom Free Fire tournaments.'
      }
      sections={[
        {
          heading: isHi ? 'Team vs Team स्लॉट' : 'Side A vs Side B Slots',
          paragraphs: [
            isHi
              ? 'मैच से पहले ही अपनी टीम और विपक्षी साइड की सीट लाइनअप देखें।'
              : 'See Side A and Side B lineups before kickoff.',
          ],
          bullets: [
            isHi ? '1-पेमेंट टिकट से पूरी 4-खिलाड़ी टीम जुड़ती है।' : 'Full 4-player squad confirmed in one entry.',
            isHi ? 'टीम बिल्डर में अपना रोस्टर सेव करें।' : 'Save rosters in Team Builder.',
          ],
        },
        {
          heading: isHi ? 'स्क्वाड अंक व नियम' : 'Squad Scoring & Rules',
          paragraphs: [
            isHi
              ? 'फुल मैप में प्लेसमेंट + किल और 4v4 में राउंड जीत से स्कोर तय होता है।'
              : 'Rank + kills for BR; round wins for 4v4 Clash Squad.',
          ],
          bullets: [
            isHi ? 'सभी 4 खिलाड़ियों की UID लॉक होनी चाहिए।' : 'All 4 UIDs locked before registration ends.',
            isHi ? 'सत्यापित विजेता व एडमिन लॉग पारदर्शी रहते हैं।' : 'Verified winners & dispute support.',
          ],
        },
      ]}
    />
  );
}
