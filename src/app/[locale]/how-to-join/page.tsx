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
          ? 'सोलो, डुओ या स्क्वाड कस्टम मैच जॉइन करने के लिए बस चार आसान चरण पूरे करें — फ्री एंट्री या टोकन टूर्नामेंट चुनें, सीट लॉक करें और समय पर रूम में उतरें।'
          : 'Follow four clear steps to enter any upcoming Solo, Duo, or Squad Free Fire lobby on Squad War—from verifying your account to receiving custom room details.'
      }
      breadcrumbs={[
        { label: isHi ? 'होम' : 'Home', href: '/' },
        { label: isHi ? 'कैसे जुड़ें' : 'How to Join' },
      ]}
      extraSchemas={[articleSchema]}
      sections={[
        {
          heading: isHi ? 'चरण 1 और 2: अकाउंट बनाना और UID सेटअप' : 'Step 1 & 2: Account Setup & Free Fire UID',
          paragraphs: [
            isHi
              ? 'अपने ईमेल और पासवर्ड या 6-अंकीय ईमेल OTP से साइन इन करें, फिर प्रोफाइल में अपना सही Free Fire IGN और संख्यात्मक UID दर्ज करें।'
              : 'Create your Squad War account using Password or 6-digit Email OTP verification, then enter your exact in-game nickname (IGN) and numeric Free Fire UID.',
          ],
          bullets: [
            isHi ? 'नए अकाउंट पर वेलकम बोनस टोकन उपलब्ध नियमों के अनुसार मिलते हैं' : 'Always verify your exact Free Fire UID before submitting any entry',
            isHi ? 'टीम इवेंट्स के लिए डैशबोर्ड में अपना डुओ या स्क्वाड रोस्टर सेव करें' : 'Save your Duo or Squad teammates once in Dashboard -> Teams for faster entry',
          ],
        },
        {
          heading: isHi ? 'चरण 3 और 4: सीट चुनना और रूम ID पाना' : 'Step 3 & 4: Seat Selection & Custom Room Access',
          paragraphs: [
            isHi
              ? 'किसी टूर्नामेंट पेज पर जाकर खाली सीट चुनें। आपका कस्टम रूम ID और पासवर्ड केवल आपकी पुष्टि की गई प्रविष्टि के बाद मैच के निर्धारित समय से पहले जारी किया जाता है।'
              : 'Open any open tournament page, pick an available slot in the interactive lobby seat map, and confirm entry. Private Room ID and Password appear only to confirmed players before match start.',
          ],
          bullets: [
            isHi ? 'मैच से 15–20 मिनट पहले लॉबी सीट मैप पर अपनी साइड चेक करें' : 'Check Your Side vs Enemy Side seat positions 15 minutes before start time',
            isHi ? 'गलत सीट पर बैठने या बिना पंजीकृत UID से आने पर रूम एडमिन किक कर सकता है' : 'Enter only the exact seat slot confirmed on your tournament ticket',
          ],
        },
      ]}
    />
  );
}
