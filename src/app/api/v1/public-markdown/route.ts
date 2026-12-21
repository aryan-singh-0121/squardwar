/**
 * File: src/app/api/v1/public-markdown/route.ts
 * Purpose: Next.js App Router API handler serving GET/HEAD requests at /api/v1/public-markdown.
 * Exports: dynamic, GET, HEAD.
 * Key internal imports: @/lib/seo/metadata, @/lib/seo/markdown-content.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Called by client components, middleware/cron jobs, or external consumers targeting /api/v1/public-mar...
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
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
