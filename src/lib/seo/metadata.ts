import type { Metadata } from 'next';
import { routing } from '@/i18n/routing';

const DEFAULT_FALLBACK_SITE_URL = 'https://squadwar.in';

export function getSiteUrl(): string {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!raw) return DEFAULT_FALLBACK_SITE_URL;
  try {
    return new URL(raw).origin;
  } catch {
    return DEFAULT_FALLBACK_SITE_URL;
  }
}

export function getMetadataBase(): URL {
  return new URL(getSiteUrl());
}

export function buildCanonicalPath(locale: string, pathname: string): string {
  const safeLocale = routing.locales.includes(locale as 'en' | 'hi') ? locale : routing.defaultLocale;
  const normalized = pathname.startsWith('/') ? pathname : `/${pathname}`;
  return normalized === '/' ? `/${safeLocale}` : `/${safeLocale}${normalized}`;
}

export function buildLanguageAlternates(pathname: string): Record<string, string> {
  const siteUrl = getSiteUrl();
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
