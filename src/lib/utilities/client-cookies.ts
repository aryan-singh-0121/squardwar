'use client';

/**
 * File: src/lib/utilities/client-cookies.ts
 * Purpose: Core library utility (utilities) providing security, caching, external API, or validation primitives.
 * Exports: readClientCookie, writeClientCookie, deleteClientCookie, readJsonCookie, writeJsonCookie.
 * Imports: standard Node/Next/React primitives.
 * Client Component ('use client').
 * Scope: Shared infrastructure helper imported across proxy middleware, API handlers, and services.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

const ONE_DAY_SECONDS = 86_400;

export function readClientCookie(name: string): string | null {
  if (typeof document === 'undefined' || !name) return null;
  const prefix = `${encodeURIComponent(name)}=`;
  const parts = document.cookie.split(';');
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      try {
        return decodeURIComponent(trimmed.slice(prefix.length));
      } catch {
        return null;
      }
    }
  }
  return null;
}

export function writeClientCookie(name: string, value: string, maxAgeDays = 30): void {
  if (typeof document === 'undefined' || !name) return;
  const maxAge = Math.max(60, Math.round(maxAgeDays * ONE_DAY_SECONDS));
  const isHttps = typeof window !== 'undefined' && window.location.protocol === 'https:';
  const secureFlag = isHttps ? '; Secure' : '';
  document.cookie = `${encodeURIComponent(name)}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAge}; SameSite=Lax${secureFlag}`;
}

export function deleteClientCookie(name: string): void {
  if (typeof document === 'undefined' || !name) return;
  document.cookie = `${encodeURIComponent(name)}=; Path=/; Max-Age=0; SameSite=Lax`;
}

export function readJsonCookie<T>(name: string): T | null {
  const raw = readClientCookie(name);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function writeJsonCookie(name: string, value: unknown, maxAgeDays = 30): void {
  try {
    writeClientCookie(name, JSON.stringify(value), maxAgeDays);
  } catch {
    // Ignore serialization failure
  }
}
