import type { Metadata, Viewport } from 'next';
import { Space_Grotesk, Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import { Analytics } from '@vercel/analytics/next';
import { SpeedInsights } from '@vercel/speed-insights/next';
import './globals.css';

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-jakarta',
  display: 'swap',
});

const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-space-grotesk',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['500', '700'],
  variable: '--font-mono',
  display: 'swap',
  preload: false,
});

const supabasePreconnectOrigin = (() => {
  const raw = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (!raw) return null;
  try {
    return new URL(raw).origin;
  } catch {
    return null;
  }
})();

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
      className={`${plusJakartaSans.variable} ${spaceGrotesk.variable} ${jetbrainsMono.variable} dark`}
    >
      <head>
        {process.env.NODE_ENV === "development" && (
          <>
            {/* eslint-disable-next-line @next/next/no-sync-scripts */}
            <script src="https://unpkg.com/react-scan/dist/auto.global.js" crossOrigin="anonymous" />
          </>
        )}

        {supabasePreconnectOrigin && (
          <>
            <link rel="preconnect" href={supabasePreconnectOrigin} crossOrigin="anonymous" />
            <link rel="dns-prefetch" href={supabasePreconnectOrigin} />
          </>
        )}
        <link rel="dns-prefetch" href="https://challenges.cloudflare.com" />
        <link
          rel="alternate"
          type="text/plain"
          href="/llms.txt"
          title="Squad War AI Context"
        />
        <link
          rel="alternate"
          type="text/plain"
          href="/llms-full.txt"
          title="Squad War Full AI Knowledge Base"
        />
      </head>
      <body className="min-h-screen bg-[var(--ax-bg)] text-[var(--ax-text,#f8fafc)] antialiased selection:bg-amber-400/30 selection:text-white">
        {children}
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
