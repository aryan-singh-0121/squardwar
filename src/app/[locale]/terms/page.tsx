/**
 * File: src/app/[locale]/terms/page.tsx
 * Purpose: Next.js Server Page component rendering route /[locale]/terms.
 * Exports: generateMetadata, TermsPage.
 * Key internal imports: @/lib/seo/metadata, @/components/seo/public-landing-shell.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Rendered inside [locale] layout with Next.js App Router streaming.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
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
    pathname: '/terms',
    title: isHi
      ? 'Terms & Conditions | Squad War नियम और शर्तें'
      : 'Terms & Conditions | Squad War Arena Rules India',
    description: isHi
      ? 'Squad War उपयोग की शर्तें, खिलाड़ी पात्रता, एंटी-चीट नियम, टोकन नीति और विवाद निवारण प्रक्रिया पढ़ें।'
      : 'Review Squad War Terms & Conditions covering player eligibility, anti-cheat rules, room discipline, account compliance & dispute policies.',
  });
}

export default async function TermsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const isHi = locale === 'hi';

  return (
    <PublicSeoLandingShell
      locale={locale}
      pathname="/terms"
      badge="PLATFORM TERMS & COMPLIANCE"
      title={isHi ? 'नियम और शर्तें (Terms & Conditions)' : 'Squad War Terms & Conditions'}
      intro={
        isHi
          ? 'Squad War का उपयोग करके आप हमारे फेयर-प्ले आचार संहिता, आयु और कानूनी अनुपालन शर्तों तथा टूर्नामेंट अनुशासन नियमों से सहमत होते हैं।'
          : 'By accessing or registering on Squad War, you agree to abide by our fair-play conduct rules, eligibility requirements, and platform terms.'
      }
      breadcrumbs={[
        { label: isHi ? 'होम' : 'Home', href: '/' },
        { label: isHi ? 'नियम और शर्तें' : 'Terms & Conditions' },
      ]}
      sections={[
        {
          heading: isHi ? 'खाता पात्रता और फेयर प्ले आचार संहिता' : 'Eligibility & Anti-Cheat Conduct',
          paragraphs: [
            isHi
              ? 'केवल वास्तविक और सत्यापित खिलाड़ी अपने स्वयं के Free Fire खाते (UID) से भाग ले सकते हैं। हैक, मॉड APK, अनधिकृत मैक्रो, या क्रॉस-टीमिंग पर स्थायी प्रतिबंध लगाया जा सकता है।'
              : 'Participants must register with their authentic Free Fire UID. Any use of modified game clients, third-party aim tools, bots, or collusion leads to disqualification.',
          ],
          bullets: [
            isHi ? 'अन्य खिलाड़ियों के प्रति सम्मानजनक व्यवहार अनिवार्य है' : 'Toxic harassment, fake screenshots, or duplicate bot accounts are prohibited',
            isHi ? 'एडमिन को नियम उल्लंघन पर खाता रोकने या निलंबित करने का अधिकार है' : 'Administrators maintain audit-logged moderation and suspension controls',
          ],
        },
        {
          heading: isHi ? 'कस्टम रूम और भुगतान/टोकन अनुपालन' : 'Room Discipline & Regulatory Compliance',
          paragraphs: [
            isHi
              ? 'रियल-मनी भुगतान या नकद निकासी सुविधाएं केवल लागू भारतीय कानूनों और स्वीकृत भुगतान प्रदाता मंजूरी के अधीन ही सक्रिय होती हैं। मैच स्थगित होने पर सूचना कारण सहित जारी की जाती है।'
              : 'Real-currency features remain disabled unless compliant with applicable Indian regulations and written payment-provider approval. Match pauses or cancellations include transparent notices.',
          ],
          bullets: [
            isHi ? 'किसी भी परिणाम विवाद की रिपोर्ट सपोर्ट टिकट से की जा सकती है' : 'Submit match disputes through official Dashboard Support before result lock',
            isHi ? 'प्लेटफॉर्म संपर्क: squardsupport@gmail.com' : 'Official Support: squardsupport@gmail.com',
          ],
        },
      ]}
    />
  );
}
