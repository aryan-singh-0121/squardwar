import type { Metadata } from 'next';
import { buildPageMetadata } from '@/lib/seo/metadata';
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
    pathname: '/faq',
    title: isHi
      ? 'Free Fire Tournament FAQs | Squad War प्रश्नोत्तर'
      : 'Free Fire Tournament FAQs | Squad War Help',
    description: isHi
      ? 'Squad War पर कस्टम रूम, Free Fire UID सत्यापन, लॉबी सीट चयन, नियम, रूम ID और स्कोरिंग से जुड़े आम सवालों के जवाब।'
      : 'Answers to common questions about Free Fire custom room tournaments, UID checks, seat selection, fair-play rules, and scoring on Squad War.',
  });
}

export default async function FaqPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const isHi = locale === 'hi';

  const faqItems = isHi
    ? [
        {
          q: 'क्या Squad War Garena Free Fire से आधिकारिक रूप से जुड़ा है?',
          a: 'नहीं। Squad War एक स्वतंत्र कम्युनिटी टूर्नामेंट मैनेजमेंट प्लेटफॉर्म है और यह Garena या Free Fire से संबद्ध या प्रायोजित नहीं है।',
        },
        {
          q: 'मुझे कस्टम रूम ID और पासवर्ड कब मिलेगा?',
          a: 'पुष्टि किए गए खिलाड़ियों को मैच शुरू होने से लगभग 15–20 मिनट पहले केवल उनके डैशबोर्ड और टिकट सेक्शन में रूम विवरण दिखाया जाता है।',
        },
        {
          q: 'अगर मैं कस्टम रूम में अपनी चुनी हुई सीट के अलावा किसी और स्लॉट में बैठ जाऊं तो क्या होगा?',
          a: 'मैच शुरू होने से पहले रूम एडमिन सीट मैप मिलाते हैं। गलत स्लॉट या बिना पंजीकृत UID होने पर खिलाड़ी को लॉबी से हटाया जा सकता है।',
        },
        {
          q: 'टूर्नामेंट के अंक कैसे गिने जाते हैं?',
          a: 'हर टूर्नामेंट पेज पर रैंक प्लेसमेंट पॉइंट्स और प्रति किल अंक साफ लिखे होते हैं। मैच के बाद आधिकारिक स्कोर और विवाद समीक्षा प्रकाशित की जाती है।',
        },
      ]
    : [
        {
          q: 'Is Squad War affiliated with Garena or Free Fire?',
          a: 'No. Squad War is an independent community tournament platform and is not affiliated with, endorsed by, or sponsored by Garena or Free Fire.',
        },
        {
          q: 'When are Custom Room ID and Password shared with players?',
          a: 'Verified Room ID and Password credentials are released strictly to confirmed match participants approximately 15 to 20 minutes before start time inside your dashboard.',
        },
        {
          q: 'Why must I sit in the exact seat selected on Squad War?',
          a: 'Room hosts verify each seat number against registered Free Fire UIDs. Sitting in an unassigned seat or joining with an unregistered UID can lead to removal from the custom lobby.',
        },
        {
          q: 'How are tournament points and tie-breakers calculated?',
          a: 'Each tournament lists its exact placement matrix and kill point value on the event page. Official results and disputes are reviewed through the platform console.',
        },
      ];

  const faqSchema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqItems.map((item) => ({
      '@type': 'Question',
      name: item.q,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.a,
      },
    })),
  };

  return (
    <PublicSeoLandingShell
      locale={locale}
      pathname="/faq"
      badge="FREQUENTLY ASKED QUESTIONS"
      title={isHi ? 'Squad War टूर्नामेंट FAQs' : 'Squad War Free Fire Tournament FAQs'}
      intro={
        isHi
          ? 'कस्टम रूम एंट्री, UID नियम, लॉबी सीटें, स्कोरिंग और विवाद समाधान से जुड़े सबसे अधिक पूछे जाने वाले प्रश्न।'
          : 'Clear answers on custom room lobbies, UID checks, seat selection, fair-play rules, and tournament scoring on Squad War.'
      }
      breadcrumbs={[
        { label: isHi ? 'होम' : 'Home', href: '/' },
        { label: 'FAQs' },
      ]}
      extraSchemas={[faqSchema]}
      sections={faqItems.map((item) => ({
        heading: item.q,
        paragraphs: [item.a],
      }))}
    />
  );
}
