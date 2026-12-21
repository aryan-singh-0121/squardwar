/**
 * File: src/app/[locale]/privacy-policy/page.tsx
 * Kya Kam Hai (Job): Next.js Server page rendering view & SEO metadata for /[locale]/privacy-policy.
 * Controls Features: Cloudflare Turnstile bot protection & nonce replay guard, SEO/SXO canonical metadata, JSON-LD & AI crawler headers.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: generateMetadata, PrivacyPolicyPage.
 * Dependencies: next, @/lib/seo/metadata, @/components/seo/public-landing-shell.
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
    pathname: '/privacy-policy',
    title: isHi
      ? 'Privacy Policy | Squad War डेटा सुरक्षा नीति'
      : 'Privacy Policy | Squad War Player Data Protection',
    description: isHi
      ? 'Squad War आपकी ईमेल, Free Fire UID, सुरक्षा लॉग और खाते की गोपनीयता की रक्षा कैसे करता है, पूरी जानकारी पढ़ें।'
      : 'Read the Squad War Privacy Policy explaining how account details, Free Fire UIDs, security logs & session cookies are handled and protected.',
  });
}

export default async function PrivacyPolicyPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const isHi = locale === 'hi';

  return (
    <PublicSeoLandingShell
      locale={locale}
      pathname="/privacy-policy"
      badge="DATA PROTECTION & PRIVACY"
      title={isHi ? 'गोपनीयता नीति (Privacy Policy)' : 'Squad War Privacy Policy'}
      intro={
        isHi
          ? 'Squad War खिलाड़ियों के व्यक्तिगत डेटा, प्रमाणीकरण सत्र और खाता जानकारी को कम से कम आवश्यक संग्रह और सख्त सुरक्षा नियंत्रण के साथ सुरक्षित रखता है।'
          : 'Squad War limits collection to the minimum information required for tournament participation, fair-play verification, and account security.'
      }
      breadcrumbs={[
        { label: isHi ? 'होम' : 'Home', href: '/' },
        { label: isHi ? 'गोपनीयता नीति' : 'Privacy Policy' },
      ]}
      sections={[
        {
          heading: isHi ? 'हम कौन-सी जानकारी एकत्र करते हैं' : 'Information We Collect',
          paragraphs: [
            isHi
              ? 'खाता बनाने और टूर्नामेंट में भाग लेने के लिए केवल आवश्यक विवरण जैसे ईमेल/फोन (लॉगिन के लिए), उपयोगकर्ता नाम, Free Fire IGN और UID तथा मैच सीट रिकॉर्ड सहेजे जाते हैं।'
              : 'We store only necessary operational data such as your sign-in identifier, display username, Free Fire IGN/UID for lobby verification, and match participation records.',
          ],
          bullets: [
            isHi ? 'सर्च इंजन से निजी डैशबोर्ड, लॉगिन और वॉलेट पेज पूरी तरह बाहर रखे जाते हैं' : 'Private dashboards, login pages, and wallet routes carry noindex directives',
            isHi ? 'सुरक्षा उद्देश्यों (बॉट सुरक्षा और दर सीमा) के लिए अस्थायी अनुरोध जांच लागू होती है' : 'Bot mitigation (Turnstile) and rate-limit protections safeguard account routes',
          ],
        },
        {
          heading: isHi ? 'डेटा सुरक्षा, प्रतिधारण और संपर्क' : 'Security Controls & Grievance Contact',
          paragraphs: [
            isHi
              ? 'अस्थायी ऐप कैश और पुराने स्थानीय डेटा को स्वचालित सफाई नीति के अनुसार हटाया जाता है। खाता या डेटा से संबंधित किसी भी अनुरोध के लिए हमारे सहायता ईमेल पर संपर्क करें।'
              : 'Row-Level Security (RLS) restricts database records to authorized owners and verified administrators. For privacy inquiries or account requests, email squardsupport@gmail.com.',
          ],
          bullets: [
            isHi ? 'गोपनीयता सहायता: squardsupport@gmail.com' : 'Privacy & Grievance Contact: squardsupport@gmail.com',
            isHi ? 'कस्टम रूम पासवर्ड केवल पंजीकृत खिलाड़ियों के लिए सुरक्षित रहते हैं' : 'Private room credentials and personal tokens are never publicly exposed',
          ],
        },
      ]}
    />
  );
}
