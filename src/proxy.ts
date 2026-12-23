/**
 * File: src/proxy.ts
 * Kya Kam Hai (Job): Edge request proxy enforcing CSP, Cloudflare origin guard, API rate limits, X-Robots-Tag & auth.
 * Controls Features: Room seat booking, Team A/B selection & seat switching, Fixed-email 6-digit OTP emails (SMTP/Resend), Distributed rate limiting & Cloudflare D1 tracking.
 * Additional Controls: Super-Admin & Staff-Admin RBAC access control, SEO/SXO canonical metadata, JSON-LD & AI crawler headers, UPI QR top-up / withdrawal processing & proof flow.
 * Exports: proxy, config.
 * Endpoints: /api/v1/auth/session-summary, /api/v1/auth/mfa-status, /api/v1/registrations/quick-entry, /api/v1/registrations/switch-seat (+22 more).
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import createMiddleware from 'next-intl/middleware';
import { NextResponse, type NextRequest } from 'next/server';
import { routing } from './i18n/routing';
import { updateSupabaseSession } from './lib/supabase/middleware';
import {
  hashRateLimitKey,
  resolveCloudflareContext,
  verifyCloudflareOriginRequest,
} from './lib/security/cloudflare';
import { checkSharedRateLimit } from './lib/utilities/rate-limit';
import { buildContentSecurityPolicy } from './lib/security/csp';
import { isStaffAllowedAdminPath } from '@/lib/permissions/roles';

const intlMiddleware = createMiddleware(routing);

const PROTECTED_PLAYER_PREFIXES = ['/dashboard'];
const PROTECTED_ADMIN_PREFIXES = ['/admin'];

function base64UrlToUint8Array(base64Url: string): Uint8Array {
  const padded = base64Url.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (base64Url.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function verifyFfadminCookieEdge(token: string | undefined | null): Promise<{
  valid: boolean;
  role?: 'super_admin' | 'staff_admin';
}> {
  if (!token) return { valid: false };
  const parts = token.split('.');
  if (parts.length !== 2) return { valid: false };
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return { valid: false };

  const rawSecret = process.env.FFADMIN_SESSION_SECRET?.trim() ?? '';

  const isPlaceholder =
    !rawSecret ||
    rawSecret === 'change-me-ffadmin-secret' ||
    rawSecret === 'arenax-ffadmin-local-signing-secret-change-in-prod';

  if (process.env.NODE_ENV === 'production' && !process.env.VITEST && isPlaceholder) {
    return { valid: false };
  }

  const secret = rawSecret || 'arenax-ffadmin-local-signing-secret-change-in-prod';

  try {
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      'raw',
      encoder.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify']
    );

    const sigBytes = base64UrlToUint8Array(sigB64);
    const validSig = await crypto.subtle.verify(
      'HMAC',
      key,
      sigBytes.buffer as ArrayBuffer,
      encoder.encode(payloadB64)
    );
    if (!validSig) return { valid: false };

    const payloadJson = new TextDecoder().decode(base64UrlToUint8Array(payloadB64));
    const parsed = JSON.parse(payloadJson) as {
      sub?: string;
      role?: 'super_admin' | 'staff_admin';
      exp?: number;
    };
    const valid = parsed.sub === 'ffadmin' && typeof parsed.exp === 'number' && Date.now() <= parsed.exp;
    if (!valid) return { valid: false };
    return {
      valid: true,
      role: parsed.role === 'staff_admin' ? 'staff_admin' : 'super_admin',
    };
  } catch {
    return { valid: false };
  }
}

function stripLocale(pathname: string): { locale: string; rest: string } {
  const match = pathname.match(/^\/(en|hi)(\/.*|$)/);
  if (match) {
    return { locale: match[1], rest: match[2] || '/' };
  }
  return { locale: 'en', rest: pathname };
}

function getApiRatePolicy(
  pathname: string,
  method = 'GET'
): { bucket: string; max: number; windowMs: number; failClosed?: boolean } | null {
  const upperMethod = method.toUpperCase();
  const isReadMethod = upperMethod === 'GET' || upperMethod === 'HEAD';

  if (
    (pathname === '/api/v1/auth/session-summary' || pathname === '/api/v1/auth/mfa-status') &&
    isReadMethod
  ) {
    return null;
  }

  // Routes that enforce dedicated per-user + IP shared rate limits inside their handlers
  // skip the duplicate remote rate-limit check in proxy.ts.
  if (
    upperMethod === 'POST' &&
    (pathname === '/api/v1/registrations/quick-entry' ||
      pathname === '/api/v1/registrations/switch-seat' ||
      pathname === '/api/v1/wallet' ||
      pathname === '/api/v1/wallet/topup' ||
      pathname === '/api/v1/auth/register' ||
      pathname === '/api/v1/auth/password-reset/otp' ||
      pathname === '/api/v1/tournaments/report' ||
      pathname === '/api/v1/disputes' ||
      pathname === '/api/v1/uploads' ||
      pathname === '/api/v1/security/turnstile/verify')
  ) {
    return null;
  }
  if (pathname === '/api/v1/security/turnstile/verify' && isReadMethod) {
    return null;
  }
  if (pathname.startsWith('/api/v1/matches/') && pathname.endsWith('/room')) {
    return null;
  }

  if (pathname.startsWith('/api/v1/ffadmin/')) return { bucket: 'api_ffadmin', max: 20, windowMs: 60_000, failClosed: true };
  if (pathname.startsWith('/api/v1/staff-admin/')) return { bucket: 'api_staffadmin', max: 20, windowMs: 60_000, failClosed: true };
  if (pathname.startsWith('/api/v1/admin/')) {
    return isReadMethod ? null : { bucket: 'api_admin', max: 90, windowMs: 60_000 };
  }
  if (pathname.startsWith('/api/v1/auth/')) return { bucket: 'api_auth', max: 25, windowMs: 60_000, failClosed: true };
  if (pathname.startsWith('/api/v1/security/')) return { bucket: 'api_sec', max: 30, windowMs: 60_000, failClosed: true };
  if (pathname.startsWith('/api/v1/payments/')) return { bucket: 'api_pay', max: 30, windowMs: 60_000, failClosed: true };
  if (pathname.startsWith('/api/v1/wallet')) {
    return isReadMethod ? null : { bucket: 'api_wallet', max: 45, windowMs: 60_000, failClosed: true };
  }
  if (pathname.startsWith('/api/v1/registrations')) {
    return isReadMethod ? null : { bucket: 'api_reg', max: 30, windowMs: 60_000, failClosed: true };
  }
  if (pathname.startsWith('/api/v1/matches/')) return { bucket: 'api_matches', max: 30, windowMs: 60_000 };
  if (pathname.startsWith('/api/v1/freefire/')) {
    // Handler enforces per-user/IP shared rate limit; skip double external check on GET
    return isReadMethod ? null : { bucket: 'api_freefire', max: 20, windowMs: 60_000 };
  }
  if (pathname.startsWith('/api/v1/teams')) return isReadMethod ? null : { bucket: 'api_teams', max: 30, windowMs: 60_000 };
  if (pathname.startsWith('/api/v1/tournaments/report')) {
    return isReadMethod ? null : { bucket: 'api_report', max: 15, windowMs: 60_000 };
  }
  if (pathname.startsWith('/api/v1/disputes')) return isReadMethod ? null : { bucket: 'api_disputes', max: 20, windowMs: 60_000 };
  if (pathname.startsWith('/api/v1/support/')) return isReadMethod ? null : { bucket: 'api_support', max: 20, windowMs: 60_000 };
  if (pathname.startsWith('/api/v1/uploads')) return { bucket: 'api_uploads', max: 20, windowMs: 60_000, failClosed: true };
  if (pathname.startsWith('/api/v1/profile')) return isReadMethod ? null : { bucket: 'api_profile', max: 35, windowMs: 60_000 };
  return null;
}

function parseAcceptQuality(paramStr: string | undefined): number {
  if (!paramStr) return 1;
  const qMatch = paramStr.match(/;\s*q=([0-9.]+)/i);
  if (!qMatch) return 1;
  const parsed = Number.parseFloat(qMatch[1]);
  return Number.isFinite(parsed) ? parsed : 1;
}

function prefersMarkdownOverHtml(acceptHeader: string): boolean {
  if (!acceptHeader || !acceptHeader.toLowerCase().includes('text/markdown')) return false;
  let markdownQ = -1;
  let htmlQ = -1;
  for (const part of acceptHeader.split(',')) {
    const trimmed = part.trim().toLowerCase();
    if (!trimmed) continue;
    const [mediaType, ...params] = trimmed.split(';');
    const q = parseAcceptQuality(params.join(';'));
    const normalized = mediaType.trim();
    if (normalized === 'text/markdown') {
      markdownQ = Math.max(markdownQ, q);
    } else if (normalized === 'text/html') {
      htmlQ = Math.max(htmlQ, q);
    }
  }
  return markdownQ > 0 && markdownQ >= htmlQ;
}

function appendVaryHeader(response: NextResponse, token: string) {
  const existing = response.headers.get('Vary');
  if (!existing) {
    response.headers.set('Vary', token);
    return;
  }
  const parts = existing
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (!parts.some((p) => p.toLowerCase() === token.toLowerCase())) {
    parts.push(token);
    response.headers.set('Vary', parts.join(', '));
  }
}

function generateCspNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function isDynamicNonceCspRoute(pathname: string, method = 'GET'): boolean {
  const upperMethod = method.toUpperCase();
  const isReadOnlyPublicApi =
    (upperMethod === 'GET' || upperMethod === 'HEAD') &&
    (pathname === '/api/v1/tournaments' || pathname === '/api/v1/public-markdown');
  if (isReadOnlyPublicApi) return false;

  return (
    pathname.startsWith('/api/') ||
    pathname.startsWith('/auth/') ||
    pathname.includes('/admin') ||
    pathname.includes('/ffadmin') ||
    pathname.includes('/staff-admin') ||
    pathname.includes('/dashboard') ||
    pathname.includes('/settings') ||
    pathname.includes('/login') ||
    pathname.includes('/register') ||
    pathname.includes('/mfa') ||
    pathname.includes('/maintenance')
  );
}

function applySecurityMetadataHeaders(
  response: NextResponse,
  pathname: string,
  cfRay: string | null,
  cspValue?: string,
  options?: { isAuthenticatedOrSetCookie?: boolean; method?: string }
) {
  if (cfRay) {
    response.headers.set('X-CF-Ray-Ref', cfRay);
  }
  if (cspValue) {
    response.headers.set('Content-Security-Policy', cspValue);
  }

  const preserveRoutePublicCache =
    pathname === '/llms.txt' ||
    pathname === '/llms-full.txt' ||
    pathname.startsWith('/.well-known/') ||
    pathname === '/api/v1/analytics/ga4-init' ||
    pathname === '/api/v1/public-markdown' ||
    pathname === '/robots.txt' ||
    pathname === '/sitemap.xml';

  const normalizedMethod = (options?.method ?? 'GET').toUpperCase();
  const isPublicJsonFeed =
    pathname === '/api/v1/tournaments' &&
    (normalizedMethod === 'GET' || normalizedMethod === 'HEAD');

  const isPrivateOrAuthRoute =
    pathname.includes('/admin') ||
    pathname.includes('/ffadmin') ||
    pathname.includes('/staff-admin') ||
    pathname.includes('/dashboard') ||
    pathname.includes('/settings') ||
    pathname.includes('/login') ||
    pathname.includes('/register') ||
    pathname.includes('/forgot-password') ||
    pathname.includes('/reset-password') ||
    pathname.includes('/mfa') ||
    pathname.startsWith('/auth/') ||
    (pathname.startsWith('/api/') && pathname !== '/api/v1/public-markdown' && !isPublicJsonFeed);

  if (isPrivateOrAuthRoute) {
    response.headers.set('X-Robots-Tag', 'noindex, nofollow');
    if (!preserveRoutePublicCache && !isPublicJsonFeed) {
      response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    }
  } else {
    const normalizedPublicPath = pathname.replace(/^\/(en|hi)(?=\/|$)/, '') || '/';
    const isRedirectResponse = response.status >= 300 && response.status < 400;
    const isSemiStaticPublicRoute =
      /^\/(rules|how-to-join|about|faq|contact|privacy-policy|terms|licenses)$/.test(
        normalizedPublicPath
      );
    const isLivePublicCatalogRoute =
      /^\/(tournaments(\/[^/]+)?|winners|leaderboard|solo-tournaments|duo-tournaments|squad-tournaments)?$/.test(
        normalizedPublicPath
      );
    const isLocalizedEntry = /^\/(en|hi)(\/|$)/.test(pathname);
    const hasCookieMutationOrAuth =
      Boolean(options?.isAuthenticatedOrSetCookie) || response.headers.has('set-cookie');

    if (preserveRoutePublicCache || isPublicJsonFeed) {
      // Preserve explicit route Cache-Control & CDN-Cache-Control on machine-readable SEO / llms / feed assets
    } else if (!isRedirectResponse && isLocalizedEntry && isSemiStaticPublicRoute && !hasCookieMutationOrAuth) {
      response.headers.set(
        'Cache-Control',
        'public, max-age=60, s-maxage=300, stale-while-revalidate=600'
      );
    } else if (!isRedirectResponse && isLocalizedEntry && isLivePublicCatalogRoute && !hasCookieMutationOrAuth) {
      response.headers.set(
        'Cache-Control',
        'public, max-age=0, s-maxage=60, stale-while-revalidate=300'
      );
    } else {
      // Keep authenticated, Set-Cookie, maintenance, and redirect responses private
      response.headers.set('Cache-Control', 'private, no-cache, max-age=0, must-revalidate');
    }
    response.headers.set(
      'X-Robots-Tag',
      'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1'
    );
    response.headers.set('X-AI-Crawler-Policy', 'allow');
    appendVaryHeader(response, 'Accept');
    response.headers.append('Link', '</llms.txt>; rel="alternate"; type="text/markdown"');
    response.headers.append('Link', '</llms-full.txt>; rel="alternate"; type="text/markdown"');
  }
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname === '/api/health') {
    const response = NextResponse.next();
    response.headers.set('X-Robots-Tag', 'noindex, nofollow');
    response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    return response;
  }

  const cf = resolveCloudflareContext(request.headers);
  const originCheck = verifyCloudflareOriginRequest(request.headers, request.headers.get('host'));
  if (!originCheck.allowed) {
    return NextResponse.json(
      { error: originCheck.reason ?? 'Request blocked by Cloudflare security policy' },
      { status: 403 }
    );
  }

  const cspNonce = isDynamicNonceCspRoute(pathname, request.method) ? generateCspNonce() : undefined;
  const cspValue = buildContentSecurityPolicy(cspNonce);
  if (cspNonce) {
    request.headers.set('content-security-policy', cspValue);
    request.headers.set('x-nonce', cspNonce);
  }

  if (pathname.startsWith('/api/')) {
    const policy = getApiRatePolicy(pathname, request.method);
    if (policy) {
      const rateKey = await hashRateLimitKey(policy.bucket, cf.ip);
      const rl = await checkSharedRateLimit(rateKey, policy.max, policy.windowMs, {
        failClosed: policy.failClosed,
      });
      if (!rl.allowed) {
        return NextResponse.json(
          { error: `Rate limit exceeded. Retry in ${rl.retryAfterSeconds}s.` },
          {
            status: 429,
            headers: {
              'Retry-After': String(rl.retryAfterSeconds),
              'X-RateLimit-Remaining': '0',
              'X-RateLimit-Store': rl.backend ?? 'shared',
            },
          }
        );
      }
    }
  }

  if (pathname === '/auth/callback') {
    const response = NextResponse.next();
    applySecurityMetadataHeaders(response, pathname, cf.cfRay, cspValue);
    return response;
  }

  if (
    pathname.startsWith('/api/') ||
    pathname.startsWith('/_next/') ||
    pathname.startsWith('/auth/') ||
    pathname === '/offline' ||
    pathname === '/sw.js' ||
    pathname === '/manifest.webmanifest' ||
    pathname.startsWith('/.well-known/') ||
    pathname === '/llms.txt' ||
    pathname === '/llms-full.txt' ||
    pathname === '/robots.txt' ||
    pathname === '/sitemap.xml' ||
    pathname === '/google8008b6226c39aa3d.html'
  ) {
    const response = NextResponse.next();
    const isStatelessPublicEndpoint =
      pathname === '/api/health' ||
      (pathname === '/api/v1/tournaments' && request.method === 'GET') ||
      pathname === '/llms.txt' ||
      pathname === '/llms-full.txt' ||
      pathname === '/robots.txt' ||
      pathname === '/sitemap.xml' ||
      pathname.startsWith('/.well-known/');

    if (!isStatelessPublicEndpoint) {
      await updateSupabaseSession(request, response);
    }
    applySecurityMetadataHeaders(response, pathname, cf.cfRay, cspValue, {
      method: request.method,
      isAuthenticatedOrSetCookie:
        !isStatelessPublicEndpoint &&
        (response.headers.has('set-cookie') ||
          request.cookies
            .getAll()
            .some((c) => c.name.startsWith('sb-') || c.name === 'arenax_ffadmin_session')),
    });
    return response;
  }

  const acceptHeader = request.headers.get('accept') ?? '';
  if (
    (request.method === 'GET' || request.method === 'HEAD') &&
    prefersMarkdownOverHtml(acceptHeader)
  ) {
    const rewriteUrl = request.nextUrl.clone();
    rewriteUrl.pathname = '/api/v1/public-markdown';
    rewriteUrl.search = '';
    rewriteUrl.searchParams.set('path', pathname);
    const response = NextResponse.rewrite(rewriteUrl);
    if (cf.cfRay) {
      response.headers.set('X-CF-Ray-Ref', cf.cfRay);
    }
    response.headers.set('Vary', 'Accept');
    response.headers.set('X-AI-Crawler-Policy', 'allow');
    response.headers.set('X-Robots-Tag', 'index, follow');
    return response;
  }

  // Permanent 308 redirect from bare root "/" to canonical English arena "/en"
  if (pathname === '/') {
    const url = request.nextUrl.clone();
    url.pathname = '/en';
    const response = NextResponse.redirect(url, { status: 308 });
    applySecurityMetadataHeaders(response, '/en', cf.cfRay, buildContentSecurityPolicy());
    return response;
  }

  // Redirect bare /ffadmin, /admin, /login, /register to default locale routes
  if (pathname === '/ffadmin' || pathname.startsWith('/ffadmin/')) {
    const url = request.nextUrl.clone();
    url.pathname = `/en${pathname}`;
    return NextResponse.redirect(url);
  }
  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    const url = request.nextUrl.clone();
    url.pathname = `/en${pathname}`;
    return NextResponse.redirect(url);
  }
  if (
    pathname === '/login' ||
    pathname === '/register' ||
    pathname === '/forgot-password' ||
    pathname === '/reset-password'
  ) {
    const url = request.nextUrl.clone();
    url.pathname = `/en${pathname}`;
    return NextResponse.redirect(url);
  }

  const { locale, rest } = stripLocale(pathname);
  const isPlayerProtected = PROTECTED_PLAYER_PREFIXES.some((p) => rest.startsWith(p));
  const isAdminProtected = PROTECTED_ADMIN_PREFIXES.some((p) => rest.startsWith(p));
  const isStatelessPublicPage =
    rest === '/' ||
    /^\/(rules|how-to-join|about|faq|contact|privacy-policy|terms|licenses|winners|leaderboard|solo-tournaments|duo-tournaments|squad-tournaments)$/.test(
      rest
    ) ||
    /^\/tournaments(\/[^/]+)?$/.test(rest);
  if (isAdminProtected) {
    request.headers.set('x-ax-pathname', pathname);
  }
  const response = intlMiddleware(request);
  const { user } = isStatelessPublicPage
    ? { user: null }
    : await updateSupabaseSession(request, response);
  const ffadminCookie = request.cookies.get('arenax_ffadmin_session')?.value;
  const ffadminState = isAdminProtected ? await verifyFfadminCookieEdge(ffadminCookie) : { valid: false };

  if ((rest === '/login' || rest === '/register') && user && !request.nextUrl.searchParams.get('error')) {
    const rawNext = request.nextUrl.searchParams.get('next');
    const strippedNext = rawNext ? rawNext.split('?')[0] : '';
    const isLobbyNext =
      Boolean(strippedNext) &&
      (/^\/(?:en|hi)\/tournaments\/[^/]+/.test(strippedNext) || /^\/tournaments\/[^/]+/.test(strippedNext));
    const safeNext = isLobbyNext && rawNext ? rawNext : `/${locale}`;
    const dashUrl = request.nextUrl.clone();
    dashUrl.pathname = safeNext.split('?')[0];
    dashUrl.search = safeNext.includes('?') ? `?${safeNext.split('?').slice(1).join('?')}` : '';
    return NextResponse.redirect(dashUrl);
  }

  if (isPlayerProtected && !user) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = `/${locale}/login`;
    return NextResponse.redirect(loginUrl);
  }

  if (isAdminProtected && !user && !ffadminState.valid) {
    const ffadminUrl = request.nextUrl.clone();
    ffadminUrl.pathname = `/${locale}/ffadmin`;
    return NextResponse.redirect(ffadminUrl);
  }

  if (isAdminProtected && ffadminState.valid && ffadminState.role === 'staff_admin') {
    const adminSubPath = rest.slice('/admin'.length);
    if (!isStaffAllowedAdminPath(adminSubPath)) {
      const staffHome = request.nextUrl.clone();
      staffHome.pathname = `/${locale}/admin`;
      staffHome.searchParams.set('restricted', 'staff');
      return NextResponse.redirect(staffHome);
    }
  }

  const hasAuthCookie = request.cookies
    .getAll()
    .some((c) => c.name.startsWith('sb-') || c.name === 'arenax_ffadmin_session');
  const queryRef = request.nextUrl.searchParams.get('ref')?.trim().toUpperCase();
  const setsReferralCookie = Boolean(queryRef && /^[A-Z0-9_-]{4,32}$/.test(queryRef));
  if (queryRef && /^[A-Z0-9_-]{4,32}$/.test(queryRef)) {
    response.cookies.set('ax_pending_ref', queryRef, {
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      httpOnly: false,
    });
  }
  applySecurityMetadataHeaders(response, pathname, cf.cfRay, cspValue, {
    method: request.method,
    isAuthenticatedOrSetCookie:
      Boolean(user) || hasAuthCookie || setsReferralCookie || response.headers.has('set-cookie'),
  });
  return response;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|robots\\.txt|sitemap\\.xml|llms\\.txt|llms-full\\.txt|google8008b6226c39aa3d\\.html|\\.well-known/|icons/|images/|logo/|offline|sw\\.js|manifest\\.webmanifest).*)',
  ],
};
