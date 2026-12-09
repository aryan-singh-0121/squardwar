import type { Metadata } from 'next';
import { buildPageMetadata } from '@/lib/seo/metadata';
import { ModeTournamentsLandingView } from '@/components/seo/mode-tournaments-view';

export const dynamic = 'force-dynamic';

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
          ? 'बिना टीममेट के अपनी व्यक्तिगत गनस्किल, रोटेशन और एंड-ज़ोन रणनीति आज़माएं। हर खिलाड़ी अपनी Free Fire UID से एक एकल लॉबी सीट चुनता है।'
          : 'Test your individual aim, drop strategy, and late-zone decision making in single-player custom Free Fire lobbies with locked seats and transparent scoring.'
      }
      sections={[
        {
          heading: isHi ? 'सोलो टूर्नामेंट स्कोरिंग और नियम' : 'How Solo Scoring Works',
          paragraphs: [
            isHi
              ? 'प्रत्येक सोलो कस्टम रूम में कुल अंक आपके मैच प्लेसमेंट (Booyah! रैंक) और एलिमिनेशन (Kills) के योग से तय होते हैं।'
              : 'Solo standings combine placement points earned by surviving into top positions with elimination points scored per verified kill.',
          ],
          bullets: [
            isHi ? 'कोई टीमिंग नहीं: सोलो मैच में अन्य खिलाड़ियों के साथ टीमिंग करने पर अयोग्य घोषित किया जाएगा।' : 'Zero Teaming Policy: Cross-teaming in solo matches results in immediate disqualification.',
            isHi ? 'सही Free Fire UID अनिवार्य: रूम सीट पर दर्ज UID से मेल न खाने पर किक किया जा सकता है।' : 'Exact UID Match Required: In-lobby UID must match your registered seat entry.',
          ],
        },
        {
          heading: isHi ? 'बेहतर सोलो प्रदर्शन के टिप्स' : 'Solo Match Preparation Checklist',
          paragraphs: [
            isHi
              ? 'कस्टम रूम शुरू होने से 15 मिनट पहले लॉबी में आएं और अपनी लोडआउट व नेटवर्क स्थिरता जांच लें।'
              : 'Join the lobby 10–15 minutes before match lock, double-check weapon loadout settings, and verify your selected seat number.',
          ],
          bullets: [
            isHi ? 'एमुलेटर / हैक सख्त वर्जित हैं (केवल मोबाइल फेयर प्ले)' : 'Strictly fair mobile play; hacks, scripts, or banned third-party overlays are prohibited',
            isHi ? 'मैच समाप्त होने के बाद आधिकारिक परिणाम तालिका डैशबोर्ड पर देखें' : 'Official scores and disputes are logged transparently in tournament standings',
          ],
        },
      ]}
    />
  );
}
