/**
 * File: src/lib/seo/metadata.ts
 * Kya Kam Hai (Job): Infrastructure library (seo/metadata) shared across middleware, APIs & SSR.
 * Controls Features: SEO/SXO canonical metadata, JSON-LD & AI crawler headers.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: getSiteUrl, resolveRequestSiteUrl, buildLanguageAlternates, PageSeoOptions, buildPageMetadata.
 * Dependencies: next, @/i18n/routing.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import type { Metadata } from 'next';
import { routing } from '@/i18n/routing';

const DEFAULT_FALLBACK_SITE_URL = 'https://squadwar.in';

const ALLOWED_PUBLIC_HOSTS = new Set<string>([
  'squad-war-wheat.vercel.app',
  'squardwar.vercel.app',
  'squadwar.vercel.app',
  'squardwar.aryanrajppm.workers.dev',
  'squadwar.in',
  'www.squadwar.in',
]);

export function getSiteUrl(): string {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!raw) return DEFAULT_FALLBACK_SITE_URL;
  try {
    return new URL(raw).origin;
  } catch {
    return DEFAULT_FALLBACK_SITE_URL;
  }
}

function isTrustedSquadWarAliasHost(hostname: string): boolean {
  if (ALLOWED_PUBLIC_HOSTS.has(hostname)) return true;
  if (hostname.endsWith('.vercel.app')) {
    return (
      hostname.includes('squadwar') ||
      hostname.includes('squardwar') ||
      hostname.includes('squad-war')
    );
  }
  if (
    hostname.endsWith('.workers.dev') ||
    hostname.endsWith('.up.railway.app') ||
    hostname.endsWith('.onrender.com')
  ) {
    return hostname.includes('squadwar') || hostname.includes('squardwar');
  }
  return false;
}

/**
 * Resolves the active public origin for per-host endpoints like /robots.txt and /sitemap.xml
 * against an explicit Squad War host allowlist to prevent Host-header injection while allowing
 * verified aliases (e.g. squadwar.vercel.app, squadwar-india.vercel.app & squardwar.vercel.app)
 * to serve same-host sitemaps.
 */
export function resolveRequestSiteUrl(
  hostHeader?: string | null,
  protoHeader?: string | null
): string {
  const canonicalSiteUrl = getSiteUrl();
  if (!hostHeader) return canonicalSiteUrl;

  const rawHost = hostHeader.split(',')[0]?.trim().toLowerCase() ?? '';
  const hostname = rawHost.split(':')[0] ?? '';
  if (!hostname) return canonicalSiteUrl;

  let canonicalHostname = '';
  try {
    canonicalHostname = new URL(canonicalSiteUrl).hostname.toLowerCase();
  } catch {
    canonicalHostname = '';
  }

  if (hostname === 'localhost' || hostname === '127.0.0.1') {
    const scheme = protoHeader?.split(',')[0]?.trim() === 'https' ? 'https' : 'http';
    return `${scheme}://${rawHost}`;
  }

  if (isTrustedSquadWarAliasHost(hostname) || (canonicalHostname && hostname === canonicalHostname)) {
    const scheme = protoHeader?.split(',')[0]?.trim() === 'http' ? 'http' : 'https';
    return `${scheme}://${hostname}`;
  }

  return canonicalSiteUrl;
}

function getMetadataBase(): URL {
  return new URL(getSiteUrl());
}

function buildCanonicalPath(locale: string, pathname: string): string {
  const safeLocale = routing.locales.includes(locale as 'en' | 'hi') ? locale : routing.defaultLocale;
  const normalized = pathname.startsWith('/') ? pathname : `/${pathname}`;
  return normalized === '/' ? `/${safeLocale}` : `/${safeLocale}${normalized}`;
}

export function buildLanguageAlternates(pathname: string, baseSiteUrl?: string): Record<string, string> {
  const siteUrl = baseSiteUrl || getSiteUrl();
  const normalized = pathname.startsWith('/') ? pathname : `/${pathname}`;
  const suffix = normalized === '/' ? '' : normalized;
  return {
    en: `${siteUrl}/en${suffix}`,
    hi: `${siteUrl}/hi${suffix}`,
    'x-default': `${siteUrl}/en${suffix}`,
  };
}

export interface PageSeoOptions {
  locale: string;
  pathname: string;
  title: string;
  description: string;
  image?: string | null;
  noindex?: boolean;
  type?: 'website' | 'article';
}

export function buildPageMetadata({
  locale,
  pathname,
  title,
  description,
  image,
  noindex = false,
  type = 'website',
}: PageSeoOptions): Metadata {
  const siteUrl = getSiteUrl();
  const canonicalPath = buildCanonicalPath(locale, pathname);
  const canonicalUrl = `${siteUrl}${canonicalPath}`;
  const rawImage = image?.trim() || '/images/hero-arena-bg.webp';
  const resolvedImage = rawImage.startsWith('http') ? rawImage : `${siteUrl}${rawImage.startsWith('/') ? '' : '/'}${rawImage}`;

  return {
    metadataBase: getMetadataBase(),
    title,
    description,
    alternates: noindex
      ? { canonical: canonicalUrl }
      : {
          canonical: canonicalUrl,
          languages: buildLanguageAlternates(pathname),
        },
    robots: noindex
      ? { index: false, follow: false, nocache: true }
      : {
          index: true,
          follow: true,
          googleBot: {
            index: true,
            follow: true,
            'max-image-preview': 'large',
            'max-snippet': -1,
            'max-video-preview': -1,
          },
        },
    openGraph: {
      title,
      description,
      url: canonicalUrl,
      siteName: 'Squad War',
      locale: locale === 'hi' ? 'hi_IN' : 'en_IN',
      type,
      images: [
        {
          url: resolvedImage,
          alt: title,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [resolvedImage],
    },
  };
}
