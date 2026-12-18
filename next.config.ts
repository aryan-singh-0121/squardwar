import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';
import { buildContentSecurityPolicy } from './src/lib/security/csp';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

const isHttpsDeployment = process.env.VERCEL === '1' || process.env.ENFORCE_HTTPS === 'true';

const fallbackStaticCsp = buildContentSecurityPolicy();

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
        source: '/(offline|sw\\.js|manifest\\.webmanifest|robots\\.txt|sitemap\\.xml|google.*\\.html)',
        headers: [{ key: 'Content-Security-Policy', value: fallbackStaticCsp }],
      },
      {
        source: '/(en|hi)',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=0, s-maxage=60, stale-while-revalidate=300' },
        ],
      },
      {
        source: '/(en|hi)/(tournaments|winners|leaderboard|solo-tournaments|duo-tournaments|squad-tournaments)',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=0, s-maxage=60, stale-while-revalidate=300' },
        ],
      },
      {
        source: '/(en|hi)/(rules|how-to-join|about|faq|contact|privacy-policy|terms|licenses)',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=60, s-maxage=300, stale-while-revalidate=600' },
        ],
      },
      {
        source: '/(en|hi)/tournaments/:path*',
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
