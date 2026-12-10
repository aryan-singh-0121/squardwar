import createMiddleware from 'next-intl/middleware';
import { NextResponse, type NextRequest } from 'next/server';
import { routing } from './i18n/routing';
import { updateSupabaseSession } from './lib/supabase/middleware';
import {
  resolveCloudflareContext,
  verifyCloudflareOriginRequest,
} from './lib/security/cloudflare';
import { checkRateLimit } from './lib/utilities/rate-limit';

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

async function verifyFfadminCookieEdge(token: string | undefined | null): Promise<boolean> {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return false;

  const rawSecret =
    process.env.FFADMIN_SESSION_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    '';

  const isPlaceholder =
    !rawSecret ||
    rawSecret === 'change-me-ffadmin-secret' ||
    rawSecret === 'arenax-ffadmin-local-signing-secret-change-in-prod';

  if (process.env.NODE_ENV === 'production' && isPlaceholder) {
    return false;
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
    if (!validSig) return false;

    const payloadJson = new TextDecoder().decode(base64UrlToUint8Array(payloadB64));
    const parsed = JSON.parse(payloadJson) as { sub?: string; exp?: number };
    return parsed.sub === 'ffadmin' && typeof parsed.exp === 'number' && Date.now() <= parsed.exp;
  } catch {
    return false;
  }
}

function stripLocale(pathname: string): { locale: string; rest: string } {
  const match = pathname.match(/^\/(en|hi)(\/.*|$)/);
  if (match) {
    return { locale: match[1], rest: match[2] || '/' };
  }
  return { locale: 'en', rest: pathname };
}

function getApiRatePolicy(pathname: string): { bucket: string; max: number; windowMs: number } | null {
  if (pathname.startsWith('/api/v1/ffadmin/')) return { bucket: 'api_ffadmin', max: 20, windowMs: 60_000 };
  if (pathname.startsWith('/api/v1/auth/')) return { bucket: 'api_auth', max: 25, windowMs: 60_000 };
  if (pathname.startsWith('/api/v1/security/')) return { bucket: 'api_sec', max: 30, windowMs: 60_000 };
  if (pathname.startsWith('/api/v1/payments/')) return { bucket: 'api_pay', max: 30, windowMs: 60_000 };
  if (pathname.startsWith('/api/v1/wallet')) return { bucket: 'api_wallet', max: 45, windowMs: 60_000 };
  return null;
}

function applySecurityMetadataHeaders(response: NextResponse, pathname: string, cfRay: string | null) {
  if (cfRay) {
    response.headers.set('X-CF-Ray-Ref', cfRay);
  }
  const isPrivateOrAuthRoute =
    pathname.includes('/admin') ||
    pathname.includes('/ffadmin') ||
    pathname.includes('/dashboard') ||
    pathname.includes('/login') ||
    pathname.includes('/register') ||
    pathname.includes('/forgot-password') ||
    pathname.includes('/reset-password') ||
    pathname.includes('/mfa') ||
    pathname.startsWith('/auth/') ||
    pathname.startsWith('/api/');

  if (isPrivateOrAuthRoute) {
    response.headers.set('X-Robots-Tag', 'noindex, nofollow');
    if (!pathname.startsWith('/api/v1/tournaments')) {
      response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    }
  }
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const cf = resolveCloudflareContext(request.headers);
  const originCheck = verifyCloudflareOriginRequest(request.headers, request.headers.get('host'));
  if (!originCheck.allowed) {
    return NextResponse.json(
      { error: originCheck.reason ?? 'Request blocked by Cloudflare security policy' },
      { status: 403 }
    );
  }

  if (pathname.startsWith('/api/')) {
    const policy = getApiRatePolicy(pathname);
    if (policy) {
      const rl = checkRateLimit(`${policy.bucket}:${cf.ip}`, policy.max, policy.windowMs);
      if (!rl.allowed) {
        return NextResponse.json(
          { error: `Rate limit exceeded. Retry in ${rl.retryAfterSeconds}s.` },
          {
            status: 429,
            headers: {
              'Retry-After': String(rl.retryAfterSeconds),
              'X-RateLimit-Remaining': '0',
            },
          }
        );
      }
    }
  }

  if (
    pathname.startsWith('/api/') ||
    pathname.startsWith('/_next/') ||
    pathname.startsWith('/auth/') ||
    pathname === '/offline' ||
    pathname === '/sw.js' ||
    pathname === '/manifest.webmanifest'
  ) {
    const response = NextResponse.next();
    await updateSupabaseSession(request, response);
    applySecurityMetadataHeaders(response, pathname, cf.cfRay);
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

  request.headers.set('x-ax-pathname', pathname);
  const response = intlMiddleware(request);
  const { user } = await updateSupabaseSession(request, response);

  const { locale, rest } = stripLocale(pathname);
  const isPlayerProtected = PROTECTED_PLAYER_PREFIXES.some((p) => rest.startsWith(p));
  const isAdminProtected = PROTECTED_ADMIN_PREFIXES.some((p) => rest.startsWith(p));
  const ffadminCookie = request.cookies.get('arenax_ffadmin_session')?.value;
  const hasFfadminCookie = isAdminProtected ? await verifyFfadminCookieEdge(ffadminCookie) : false;

  if (isPlayerProtected && !user) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = `/${locale}/login`;
    loginUrl.searchParams.set('next', pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (isAdminProtected && !user && !hasFfadminCookie) {
    const ffadminUrl = request.nextUrl.clone();
    ffadminUrl.pathname = `/${locale}/ffadmin`;
    return NextResponse.redirect(ffadminUrl);
  }

  applySecurityMetadataHeaders(response, pathname, cf.cfRay);
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|robots\\.txt|sitemap\\.xml|google8008b6226c39aa3d\\.html|icons/|images/|logo/|offline|sw\\.js|manifest\\.webmanifest).*)'],
};
