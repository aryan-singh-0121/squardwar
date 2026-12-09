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
          ? 'अपनी पूरी 4-खिलाड़ी टीम (IGL, Rusher, Sniper, Support) के साथ Team vs Team क्लैश स्क्वाड या 12-स्क्वाड बरमूडा लॉबी में प्रतिस्पर्धा करें।'
          : 'Enter organized 4v4 Clash Squad matchups or full-map 48-player Squad tournaments featuring Your Side vs Enemy Side seat visibility.'
      }
      sections={[
        {
          heading: isHi ? 'Team vs Team (Your Side / Enemy Side) सिस्टम' : 'Ally Side vs Enemy Side Lobby Preview',
          paragraphs: [
            isHi
              ? 'Squad War की कस्टम रूम सीट मैप प्रणाली खिलाड़ियों को मैच शुरू होने से पहले ही अपनी टीम और विपक्षी टीम की लाइनअप देखने की सुविधा देती है।'
              : 'Squad War custom room rosters clearly show verified squad lineups on Team A and Team B before the match launches, avoiding confusion in the Free Fire lobby.',
          ],
          bullets: [
            isHi ? '1-Pay फुल टीम टिकट से पूरा 4-खिलाड़ी रोस्टर एक साथ कन्फर्म होता है' : 'Full-team registration supports all 4 squad members in one coordinated slot',
            isHi ? 'स्क्वाड कप्तान अपने रोस्टर डैशबोर्ड से टीम के UID संभाल सकते हैं' : 'Captains can manage saved team rosters inside the Team Builder',
          ],
        },
        {
          heading: isHi ? 'स्क्वाड टूर्नामेंट अंक प्रणाली और अनुशासन' : 'Competitive Squad Scoring & Rules',
          paragraphs: [
            isHi
              ? 'फुल-मैप मैचों में प्लेसमेंट + किल पॉइंट्स और क्लैश स्क्वाड में राउंड जीत के आधार पर रैंकिंग तय होती है।'
              : 'Full-map Squad lobbies use placement + kill matrices, while 4v4 Clash Squad brackets use verified round and elimination rules.',
          ],
          bullets: [
            isHi ? 'सभी 4 खिलाड़ियों की UID पहले से दर्ज और सत्यापित होनी चाहिए' : 'All 4 player UIDs must be locked before registration closes',
            isHi ? 'किसी भी तकनीकी रोक के लिए एडमिन पॉज़ व रिज़न लॉग उपलब्ध रहता है' : 'Transparent admin match controls and verified winners archive',
          ],
        },
      ]}
    />
  );
}
