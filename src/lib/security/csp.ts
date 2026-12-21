/**
 * File: src/lib/security/csp.ts
 * Kya Kam Hai (Job): Infrastructure library (security/csp) shared across middleware, APIs & SSR.
 * Controls Features: local component/helper behavior.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: buildContentSecurityPolicy, buildStrictStaticAssetCsp.
 * Dependencies: Node/Web standard APIs.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

const umamiOrigin = (() => {
  const raw = process.env.NEXT_PUBLIC_UMAMI_SCRIPT_URL?.trim();
  if (!raw) return 'https://cloud.umami.is';
  try {
    return new URL(raw).origin;
  } catch {
    return 'https://cloud.umami.is';
  }
})();

const isHttpsDeployment = process.env.VERCEL === '1' || process.env.ENFORCE_HTTPS === 'true';
const devScriptDirectives =
  process.env.NODE_ENV === 'development' ? " 'unsafe-eval' https://unpkg.com" : '';

/**
 * Generates Content-Security-Policy header directives.
 * On dynamic SSR routes a per-request cryptographic nonce is injected (`'nonce-...' 'strict-dynamic'`),
 * removing `'unsafe-inline'` from `script-src`.
 */
export function buildContentSecurityPolicy(nonce?: string): string {
  const scriptSrc = nonce
    ? `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${devScriptDirectives} https://challenges.cloudflare.com https://static.cloudflareinsights.com https://www.googletagmanager.com ${umamiOrigin}`
    : `script-src 'self' 'unsafe-inline'${devScriptDirectives} https://challenges.cloudflare.com https://static.cloudflareinsights.com https://www.googletagmanager.com ${umamiOrigin}`;

  return [
    "default-src 'self'",
    scriptSrc,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data: https://fonts.gstatic.com",
    `connect-src 'self' https://*.supabase.co wss://*.supabase.co https://challenges.cloudflare.com https://cloudflareinsights.com https://www.google-analytics.com https://region1.google-analytics.com ${umamiOrigin}`,
    "frame-src 'self' https://challenges.cloudflare.com",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'",
    ...(isHttpsDeployment ? ['upgrade-insecure-requests'] : []),
  ].join('; ');
}

/**
 * Strict static-resource CSP without `'unsafe-inline'` for non-HTML files
 * (service worker, manifest, sitemaps, verification files, static images).
 */
export function buildStrictStaticAssetCsp(): string {
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'",
    ...(isHttpsDeployment ? ['upgrade-insecure-requests'] : []),
  ].join('; ');
}
