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
          ? 'Squad War के बारे में — स्वतंत्र फ्री फायर कस्टम एरिना'
          : 'About Squad War — Independent Free Fire Custom Arena'
      }
      intro={
        isHi
          ? 'Squad War भारतीय गेमर्स के लिए एक स्वतंत्र कम्युनिटी टूर्नामेंट प्लेटफॉर्म है, जो व्यवस्थित सोलो, डुओ और स्क्वाड कस्टम रूम प्रतियोगिताएं आयोजित करता है।'
          : 'Squad War is an independent community esports management platform built to organize transparent Solo, Duo, and Squad Free Fire custom room tournaments in India.'
      }
      breadcrumbs={[
        { label: isHi ? 'होम' : 'Home', href: '/' },
        { label: isHi ? 'हमारे बारे में' : 'About Squad War' },
      ]}
      extraSchemas={[orgSchema]}
      sections={[
        {
          heading: isHi ? 'हमारा मिशन और निष्पक्ष खेल' : 'Our Mission & Fair-Play Standards',
          paragraphs: [
            isHi
              ? 'कस्टम रूम मैचों में अक्सर फेक अकाउंट्स, स्क्रीनशॉट विवाद और अव्यवस्थित स्लॉट आवंटन की समस्या होती है। Squad War हर पंजीकृत खिलाड़ी की Free Fire UID और इम-गेम नाम को लॉबी सीट मैप से जोड़ता है।'
              : 'Custom room lobbies often suffer from unverified players, last-minute slot disputes, and unclear scoring. Squad War enforces structured UID verification, visible seat assignments, and transparent placement-plus-kill scoring rules.',
          ],
          bullets: [
            isHi ? 'स्वतंत्र प्लेटफॉर्म (Garena या Free Fire से संबद्ध नहीं)' : 'Independent platform (not affiliated with or endorsed by Garena or Free Fire)',
            isHi ? 'सत्यापित खिलाड़ी UID और सीट लॉक सिस्टम' : 'Verified player UID and 1-time locked lobby seat assignments',
            isHi ? 'एंटी-बॉट सुरक्षा और ऑडिट लॉग्ड विवाद समाधान' : 'Anti-bot protection and audit-logged result dispute resolution',
          ],
        },
        {
          heading: isHi ? 'कस्टम लॉबी सुरक्षा और गोपनीयता' : 'Lobby Security & Player Privacy',
          paragraphs: [
            isHi
              ? 'निजी मैच रूम ID, पासवर्ड और उपयोगकर्ता वॉलेट डेटा को सार्वजनिक खोज परिणामों से पूरी तरह सुरक्षित और अलग रखा जाता है।'
              : 'Private room IDs, passwords, player dashboards, and wallet records are strictly access-controlled and never exposed to public search pages.',
          ],
          bullets: [
            isHi ? 'रूम क्रेडेंशियल केवल पंजीकृत खिलाड़ियों के लिए' : 'Room credentials shared exclusively with confirmed match participants',
            isHi ? 'नियमानुसार विवाद समीक्षा और सहायता डेस्क' : 'Dedicated player support ticket & grievance desk',
          ],
        },
      ]}
    />
  );
}
