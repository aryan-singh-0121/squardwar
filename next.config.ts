import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

const umamiOrigin = (() => {
  const raw = process.env.NEXT_PUBLIC_UMAMI_SCRIPT_URL?.trim();
  if (!raw) return 'https://cloud.umami.is';
  try {
    return new URL(raw).origin;
  } catch {
    return 'https://cloud.umami.is';
  }
})();

const isHttpsDeployment = process.env.VERCEL === '1' || process.env.ENFORCE_HTTPS === 'true';

const devScriptDirectives = process.env.NODE_ENV === 'development' ? " 'unsafe-eval' https://unpkg.com" : '';

const cspHeader = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${devScriptDirectives} https://challenges.cloudflare.com https://static.cloudflareinsights.com https://www.googletagmanager.com ${umamiOrigin}`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data: https://fonts.gstatic.com",
  `connect-src 'self' https://*.supabase.co wss://*.supabase.co https://challenges.cloudflare.com https://cloudflareinsights.com https://www.google-analytics.com https://region1.google-analytics.com ${umamiOrigin}`,
  "frame-src 'self' https://challenges.cloudflare.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
  ...(isHttpsDeployment ? ['upgrade-insecure-requests'] : []),
].join('; ');

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-DNS-Prefetch-Control', value: 'on' },
  { key: 'X-Permitted-Cross-Domain-Policies', value: 'none' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
  ...(isHttpsDeployment
    ? [{ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' }]
    : []),
  { key: 'Content-Security-Policy', value: cspHeader },
];

const nextConfig: NextConfig = {
  compress: true,
  poweredByHeader: false,
  experimental: {
    inlineCss: true,
    staleTimes: {
      dynamic: 150,
      static: 300,
    },
    optimizePackageImports: [
      'lucide-react',
      'framer-motion',
      '@radix-ui/react-tabs',
      'sonner',
    ],
  },
  images: {
    formats: ['image/avif', 'image/webp'],
    minimumCacheTTL: 2678400,
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**.supabase.co',
      },
    ],
  },
  async redirects() {
    return [
      { source: '/about-us', destination: '/en/about', permanent: true },
      { source: '/faqs', destination: '/en/faq', permanent: true },
      { source: '/privacy', destination: '/en/privacy-policy', permanent: true },
      { source: '/terms-and-conditions', destination: '/en/terms', permanent: true },
    ];
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: securityHeaders,
      },
      {
        source: '/(en|hi)',
        headers: [
          { key: 'Cache-Control', value: 'private, no-cache, max-age=0, must-revalidate' },
        ],
      },
      {
        source: '/(en|hi)/(tournaments|winners|leaderboard|rules|how-to-join|about|faq|contact|privacy-policy|terms|licenses|solo-tournaments|duo-tournaments|squad-tournaments)/:path*',
        headers: [
          { key: 'Cache-Control', value: 'private, no-cache, max-age=0, must-revalidate' },
        ],
      },
      {
        source: '/(en|hi)/(tournaments|winners|leaderboard|rules|how-to-join|about|faq|contact|privacy-policy|terms|licenses|solo-tournaments|duo-tournaments|squad-tournaments)',
        headers: [
          { key: 'Cache-Control', value: 'private, no-cache, max-age=0, must-revalidate' },
        ],
      },
      {
        source: '/(images|icons|logo)/:path*',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
        ],
      },
      {
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=0, must-revalidate' },
        ],
      },
      {
        source: '/manifest.webmanifest',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=3600' },
        ],
      },
      {
        source: '/.well-known/assetlinks.json',
        headers: [
          { key: 'Content-Type', value: 'application/json; charset=utf-8' },
          { key: 'Cache-Control', value: 'public, max-age=3600' },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
};

export default withNextIntl(nextConfig);
