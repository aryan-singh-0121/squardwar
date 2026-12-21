/**
 * File: src/lib/utilities/sanitize.ts
 * Purpose: Core library utility (utilities) providing security, caching, external API, or validation primitives.
 * Exports: stripUnsafeHtml, sanitizeHexColor, sanitizeSafeUrl, sanitizeRedirectPath, resolvePostLoginDe...
 * Imports: standard Node/Next/React primitives.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Shared infrastructure helper imported across proxy middleware, API handlers, and services.
 * Existing note: Sanitizes CMS user-supplied text and validates safe URLs colors to prevent scr...
 */

export function stripUnsafeHtml(input: string): string {
  return input
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/javascript:/gi, '')
    .replace(/on\w+\s*=/gi, '')
    .trim();
}

export function sanitizeHexColor(color: string, fallback = '#00D2FF'): string {
  return /^#[0-9a-fA-F]{6}$/.test(color.trim()) ? color.trim() : fallback;
}

export function sanitizeSafeUrl(url: string | null | undefined): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export function sanitizeRedirectPath(nextPath: string | null | undefined, fallback = '/en/dashboard'): string {
  if (!nextPath) return fallback;
  const trimmed = nextPath.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return fallback;
  }
  return trimmed;
}

/**
 * Ensures players always land on the Home page after login unless they are explicitly
 * returning to a specific tournament match page or an admin view.
 */
export function resolvePostLoginDestination(
  rawNext: string | null | undefined,
  locale: string,
  isAdmin = false
): string {
  const safeLocale = locale === 'hi' ? 'hi' : 'en';
  const defaultDestination = isAdmin ? `/${safeLocale}/admin` : `/${safeLocale}`;
  const safe = sanitizeRedirectPath(rawNext, defaultDestination);
  if (!rawNext || safe === defaultDestination) return defaultDestination;

  const stripped = safe.split('?')[0] ?? safe;
  const isSpecificLobby =
    /^\/(?:en|hi)\/tournaments\/[^/]+/.test(stripped) || /^\/tournaments\/[^/]+/.test(stripped);
  const isAdminTarget =
    isAdmin && (/^\/(?:en|hi)\/admin(?:\/|$)/.test(stripped) || /^\/admin(?:\/|$)/.test(stripped));

  if (isSpecificLobby || isAdminTarget) {
    return safe;
  }
  return defaultDestination;
}
