/**
 * File: src/app/llms-full.txt/route.ts
 * Purpose: Next.js special App Router route/metadata handler (route.ts).
 * Exports: dynamic, GET, HEAD.
 * Key internal imports: @/lib/seo/metadata, @/lib/seo/markdown-content.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Served directly by Next.js App Router for crawlers, PWA, auth callbacks, or error boundaries.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { resolveRequestSiteUrl } from '@/lib/seo/metadata';
import { buildLlmsFullTxt } from '@/lib/seo/markdown-content';

export const dynamic = 'force-dynamic';

const HEADERS = {
  'Content-Type': 'text/markdown; charset=utf-8',
  'Cache-Control': 'public, max-age=30, s-maxage=120, stale-while-revalidate=600',
  'CDN-Cache-Control': 'public, s-maxage=120, stale-while-revalidate=600',
  'Vercel-CDN-Cache-Control': 'public, s-maxage=120, stale-while-revalidate=600',
  'X-Robots-Tag': 'index, follow',
  Vary: 'Host, Accept',
};

export async function GET(request: NextRequest) {
  const siteUrl = resolveRequestSiteUrl(
    request.headers.get('x-forwarded-host') ?? request.headers.get('host'),
    request.headers.get('x-forwarded-proto')
  );
  const body = await buildLlmsFullTxt(siteUrl);
  return new NextResponse(body, { status: 200, headers: HEADERS });
}

export async function HEAD() {
  return new NextResponse(null, { status: 200, headers: HEADERS });
}
