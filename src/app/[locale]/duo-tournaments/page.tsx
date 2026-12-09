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
          ? 'अपने भरोसेमंद पार्टनर के साथ 2v2 या 24-टीम बैटल रॉयल कस्टम लॉबी में उतरें। दोनों खिलाड़ियों के UID रिकॉर्ड सीट मैप में सुरक्षित रूप से जुड़े रहते हैं।'
          : 'Team up with your duo partner in competitive 2-player Free Fire custom rooms with coordinated seat pairing, clear rules, and official standings.'
      }
      sections={[
        {
          heading: isHi ? 'डुओ लॉबी और पार्टनर समन्वय' : 'Duo Slot & Partner Verification',
          paragraphs: [
            isHi
              ? 'डुओ टूर्नामेंट में दोनों खिलाड़ियों की Free Fire UID पंजीकृत होना आवश्यक है ताकि कस्टम रूम में केवल सही पार्टनर प्रवेश कर सकें।'
              : 'Both duo teammates must have accurate Free Fire IGN and UID records assigned so room hosts can verify your exact pair in custom lobby slots.',
          ],
          bullets: [
            isHi ? 'दोनों खिलाड़ियों का मैच से पहले एक ही लॉबी स्लॉट में बैठना जरूरी है' : 'Both duo members must occupy their assigned lobby pair before room start',
            isHi ? 'वॉइस कम्युनिकेशन और सपोर्टर रोल के साथ क्लैश स्क्वाड व BR फॉर्मेट' : 'Supports both Battle Royale and Clash Squad Duo room formats',
          ],
        },
        {
          heading: isHi ? 'डुओ रूम के लिए नियम और चेतावनी' : 'Duo Match Rules & Fair Play',
          paragraphs: [
            isHi
              ? 'यदि मैच के दौरान किसी गैर-पंजीकृत सब्सटीट्यूट को लाया जाता है तो टीम अयोग्य मानी जाएगी।'
              : 'Unregistered substitute players or account sharing during active matches will result in point deduction or disqualification.',
          ],
          bullets: [
            isHi ? 'रूम ID और पासवर्ड केवल कन्फर्म पार्टनर्स को दिखाई देता है' : 'Room credentials unlock only for verified participants before match time',
            isHi ? 'किसी भी स्क्रीनशॉट विवाद के लिए डिस्प्यूट सिस्टम उपलब्ध है' : 'Post-match result disputes can be submitted with match evidence',
          ],
        },
      ]}
    />
  );
}
