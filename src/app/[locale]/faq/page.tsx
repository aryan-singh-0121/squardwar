/**
 * File: src/app/[locale]/faq/page.tsx
 * Kya Kam Hai (Job): Next.js Server page rendering view & SEO metadata for /[locale]/faq.
 * Controls Features: SEO/SXO canonical metadata, JSON-LD & AI crawler headers.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: generateMetadata, FaqPage.
 * Schemas: FAQPage, Question, Answer.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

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
          a: 'नहीं। Squad War एक स्वतंत्र कम्युनिटी टूर्नामेंट प्लेटफॉर्म है।',
        },
        {
          q: 'मुझे कस्टम रूम ID और पासवर्ड कब मिलेगा?',
          a: 'मैच से लगभग 15–20 मिनट पहले डैशबोर्ड टिकट सेक्शन में रूम विवरण दिखता है।',
        },
        {
          q: 'अगर मैं गलत सीट पर बैठ जाऊं तो क्या होगा?',
          a: 'एडमिन केवल पंजीकृत सीट व UID मिलाते हैं; गलत स्लॉट पर किक किया जा सकता है।',
        },
        {
          q: 'टूर्नामेंट के अंक कैसे गिने जाते हैं?',
          a: 'हर टूर्नामेंट पेज पर प्लेसमेंट और प्रति किल अंक साफ लिखे होते हैं।',
        },
      ]
    : [
        {
          q: 'Is Squad War affiliated with Garena or Free Fire?',
          a: 'No. Squad War is an independent platform, not affiliated with or sponsored by Garena.',
        },
        {
          q: 'When are Room ID and Password shared?',
          a: 'They unlock inside Match Tickets & the room page ~15–20 minutes before kickoff.',
        },
        {
          q: 'Must I join my booked lobby seat?',
          a: 'Yes. Hosts check seats against registered UIDs and may remove mismatched players.',
        },
        {
          q: 'How are tournament points calculated?',
          a: 'Each tournament lists its rank placement and kill points.',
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
          ? 'कस्टम रूम एंट्री, UID, सीट व स्कोरिंग से जुड़े आम सवाल।'
          : 'Quick answers on rooms, UIDs, seats, and scoring.'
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
