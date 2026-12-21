/**
 * File: src/app/api/v1/public-markdown/route.ts
 * Kya Kam Hai (Job): Backend API route (GET/HEAD) handling /api/v1/public-markdown requests.
 * Controls Features: SEO/SXO canonical metadata, JSON-LD & AI crawler headers.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: dynamic, GET, HEAD.
 * Dependencies: next/server, @/lib/seo/metadata, @/lib/seo/markdown-content.
 * Runtime Scope: Server/Edge Runtime with Zod/auth guards | Squad War Platform.
 */

import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { resolveRequestSiteUrl } from '@/lib/seo/metadata';
import { buildMarkdownForPublicPath } from '@/lib/seo/markdown-content';

export const dynamic = 'force-dynamic';

function buildHeaders(status: 200 | 404): Record<string, string> {
  const cdnPolicy =
    status === 200
      ? 'public, s-maxage=120, stale-while-revalidate=600'
      : 'public, s-maxage=60';
  return {
    'Content-Type': 'text/markdown; charset=utf-8',
    Vary: 'Host, Accept',
    'Cache-Control':
      status === 200
        ? 'public, max-age=30, s-maxage=120, stale-while-revalidate=600'
        : 'public, s-maxage=60',
    'CDN-Cache-Control': cdnPolicy,
    'Vercel-CDN-Cache-Control': cdnPolicy,
    'X-Robots-Tag': status === 404 ? 'noindex, nofollow' : 'index, follow',
  };
}

export async function GET(request: NextRequest) {
  const siteUrl = resolveRequestSiteUrl(
    request.headers.get('x-forwarded-host') ?? request.headers.get('host'),
    request.headers.get('x-forwarded-proto')
  );
  const pathname = request.nextUrl.searchParams.get('path') || '/';
  const { status, markdown } = await buildMarkdownForPublicPath(pathname, siteUrl);
  return new NextResponse(markdown, {
    status,
    headers: buildHeaders(status),
  });
}

export async function HEAD(request: NextRequest) {
  const siteUrl = resolveRequestSiteUrl(
    request.headers.get('x-forwarded-host') ?? request.headers.get('host'),
    request.headers.get('x-forwarded-proto')
  );
  const pathname = request.nextUrl.searchParams.get('path') || '/';
  const { status } = await buildMarkdownForPublicPath(pathname, siteUrl);
  return new NextResponse(null, {
    status,
    headers: buildHeaders(status),
  });
}
