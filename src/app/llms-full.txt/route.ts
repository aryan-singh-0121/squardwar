/**
 * File: src/app/llms-full.txt/route.ts
 * Kya Kam Hai (Job): App Router metadata/PWA/auth route handler (route).
 * Controls Features: SEO/SXO canonical metadata, JSON-LD & AI crawler headers.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: dynamic, GET, HEAD.
 * Dependencies: next/server, @/lib/seo/metadata, @/lib/seo/markdown-content.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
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
