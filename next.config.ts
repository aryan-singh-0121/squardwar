/**
 * File: next.config.ts
 * Purpose: Tooling & framework configuration file (next.config.ts) controlling build/test/lint behavior.
 * Exports: default export.
 * Imports: next, next-intl/plugin, ./src/lib/security/csp.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Loaded automatically by Next.js, Vitest, Playwright, or ESLint CLI.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';
import { buildStrictStaticAssetCsp } from './src/lib/security/csp';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

const isHttpsDeployment = process.env.VERCEL === '1' || process.env.ENFORCE_HTTPS === 'true';

const strictStaticAssetCsp = buildStrictStaticAssetCsp();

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
    staleTimes: {
      dynamic: 150,
      static: 300,
    },
    optimizePackageImports: [
      'lucide-react',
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
        source: '/(sw\\.js|manifest\\.webmanifest|robots\\.txt|sitemap\\.xml|google.*\\.html|\\.well-known/.*)',
        headers: [{ key: 'Content-Security-Policy', value: strictStaticAssetCsp }],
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
