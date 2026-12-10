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
    pathname: '/licenses',
    title: isHi
      ? 'Licenses, Security & Compliance | Squad War'
      : 'Licenses, Security & Compliance | Squad War',
    description: isHi
      ? 'Squad War की ओपन-सोर्स सॉफ्टवेयर लाइसेंस, Android App APK वेरिफिकेशन और कानूनी अनुपालन जानकारी देखें।'
      : 'Inspect Squad War open-source software licenses, platform compliance disclosures, and signed Android app verification details.',
  });
}

export default async function LicensesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const isHi = locale === 'hi';

  return (
    <PublicSeoLandingShell
      locale={locale}
      pathname="/licenses"
      badge="LICENSES • SECURITY • COMPLIANCE"
      title={isHi ? 'लाइसेंस, सुरक्षा और अनुपालन (Licenses & Security)' : 'Platform Licenses, Security & Compliance'}
      intro={
        isHi
          ? 'Squad War सुरक्षा नीति, स्वतंत्र टूर्नामेंट अनुपालन विवरण, सत्यापित Android APK फ़िंगरप्रिंट और थर्ड-पार्टी ओपन-सोर्स लाइसेंस पारदर्शिता।'
          : 'Transparent platform compliance disclosures, Android APK verification details, and open-source software license attributions used by Squad War.'
      }
      breadcrumbs={[
        { label: isHi ? 'होम' : 'Home', href: '/' },
        { label: isHi ? 'लाइसेंस और सुरक्षा' : 'Licenses & Security' },
      ]}
      sections={[
        {
          heading: isHi ? 'कानूनी अनुपालन और ब्रांड अस्वीकरण' : 'Legal Compliance & Independent Organizer Status',
          paragraphs: [
            isHi
              ? 'Squad War एक स्वतंत्र टूर्नामेंट प्रबंधन प्लेटफ़ॉर्म है। हम Garena International या Free Fire से संबद्ध, प्रायोजित या समर्थित नहीं हैं। सभी वास्तविक-INR लेनदेन और निकासी वैधानिक मंजूरी व भुगतान-प्रदाता अनुमोदन तक नियंत्रित रहती हैं।'
              : 'Squad War is an independent custom tournament organizer and is NOT affiliated with or endorsed by Garena International or Free Fire. Paid INR top-ups and cashable withdrawals stay gated unless required Indian gaming law clearances and written merchant approvals are active.',
          ],
          bullets: [
            'Promotion & Regulation of Online Gaming Act, 2025 compliance gate active (NEXT_PUBLIC_REAL_INR_ENABLED=false by default)',
            'Mandatory 18+ account eligibility & fair-play anti-cheat enforcement',
            'Immutable Postgres wallet ledger with server-side RPC authorization & strict RLS isolation',
          ],
        },
        {
          heading: isHi ? 'सुरक्षा और Android App (APK) सत्यापन' : 'Web & Android Security Architecture',
          paragraphs: [
            isHi
              ? 'वेब और Android ऐप दोनों केवल HTTPS (TLS) कनेक्शन का उपयोग करते हैं। क्लीयरटेक्स्ट HTTP ट्रैफ़िक, अनधिकृत फाइल एक्सेस और रिप्ले हमलों को ब्लॉक किया गया है।'
              : 'Both the web application and Android wrapper app (`in.squadwar.app`) enforce strict HTTPS (`cleartextTrafficPermitted=false`), Content Security Policy headers, Cloudflare Turnstile anti-bot protection, and Digital Asset Links verification.',
          ],
          bullets: [
            'Android Package ID: in.squadwar.app (minSdk 23 Android 6.0+ -> targetSdk 35 Android 15)',
            'Release APK Certificate SHA-256: E2:3E:2C:56:7F:0B:54:E4:D4:15:6E:F2:94:CD:4D:AC:CB:16:82:05:5A:80:A8:7D:44:CE:0D:CE:2E:7A:6E:17',
            'Digital Asset Links published at /.well-known/assetlinks.json',
          ],
        },
        {
          heading: isHi ? 'ओपन-सोर्स सॉफ्टवेयर लाइसेंस (OSS Attributions)' : 'Open-Source Software Attributions',
          paragraphs: [
            isHi
              ? 'Squad War निम्नलिखित ओपन-सोर्स पैकेजों का उनके संबंधित MIT, Apache-2.0, ISC, MIT-0 और MPL-2.0 लाइसेंस के अंतर्गत उपयोग करता है:'
              : 'Squad War incorporates verified open-source libraries under their respective licenses:',
          ],
          bullets: [
            'MIT License: Next.js (16.5.0), React & React DOM (19.3.1), Radix UI primitives, Supabase JS & SSR, Framer Motion / Motion, Lucide (ISC), Zod, QRCode, Sonner, clsx, tailwind-merge, next-intl',
            'Apache-2.0 License: class-variance-authority (0.7.1)',
            'MIT-0 License: Nodemailer (10.6.5)',
            'MPL-2.0 License: web-push (3.6.7)',
          ],
        },
      ]}
    />
  );
}
