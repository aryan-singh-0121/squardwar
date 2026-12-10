import type { Metadata, Viewport } from 'next';
import {
  Oxanium,
  Orbitron,
  Outfit,
  Chakra_Petch,
  Space_Grotesk,
  JetBrains_Mono,
} from 'next/font/google';
import './globals.css';

const outfit = Outfit({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-outfit',
  display: 'swap',
});

const oxanium = Oxanium({
  subsets: ['latin'],
  weight: ['600', '700', '800'],
  variable: '--font-oxanium',
  display: 'swap',
});

const orbitron = Orbitron({
  subsets: ['latin'],
  weight: ['700'],
  variable: '--font-orbitron',
  display: 'swap',
  preload: false,
});

const chakraPetch = Chakra_Petch({
  subsets: ['latin'],
  weight: ['600', '700'],
  variable: '--font-chakra',
  display: 'swap',
  preload: false,
});

const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  weight: ['500', '700'],
  variable: '--font-space',
  display: 'swap',
  preload: false,
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['500', '700'],
  variable: '--font-mono',
  display: 'swap',
  preload: false,
});

const gscVerificationTokens = (process.env.NEXT_PUBLIC_GSC_VERIFICATION_TOKEN ?? '')
  .split(',')
  .map((token) => token.trim())
  .filter(Boolean);

export const metadata: Metadata = {
  title: {
    default: 'Squad War — Free Fire Custom Tournament Arena',
    template: '%s | Squad War',
  },
  description:
    'Squad War is an independent Free Fire custom tournament management platform for Solo, Duo, and Squad competitions.',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      { url: '/icons/favicon.svg', type: 'image/svg+xml' },
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    shortcut: '/icons/icon-192.png',
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  ...(gscVerificationTokens.length > 0
    ? {
        verification: {
          google: gscVerificationTokens.length === 1 ? gscVerificationTokens[0] : gscVerificationTokens,
        },
      }
    : {}),
};

export const viewport: Viewport = {
  themeColor: '#08090F',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      className={`${outfit.variable} ${oxanium.variable} ${orbitron.variable} ${chakraPetch.variable} ${spaceGrotesk.variable} ${jetbrainsMono.variable} dark`}
    >
      <body className="min-h-screen bg-[var(--ax-bg)] text-[var(--ax-text,#f8fafc)] antialiased selection:bg-amber-400/30 selection:text-white">
        {children}
      </body>
    </html>
  );
}
