/**
 * File: workers/squadwar-edge/src/media-key.ts
 * Kya Kam Hai (Job): Cloudflare Edge Worker module (media-key) powered by D1 SQLite & R2 public bucket.
 * Controls Features: local component/helper behavior.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: sanitizeMediaKey.
 * Dependencies: Node/Web standard APIs.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

const ALLOWED_MEDIA_PREFIXES = new Set([
  'avatars',
  'team-logos',
  'homepage-media',
  'tournament-banners',
  'match-assets',
]);

export function sanitizeMediaKey(rawPath: string): string | null {
  const trimmed = decodeURIComponent(rawPath).replace(/^\/+|\/+$/g, '');
  if (!trimmed || trimmed.length > 220 || trimmed.includes('..') || trimmed.includes('\\')) {
    return null;
  }
  const parts = trimmed.split('/').filter(Boolean);
  if (parts.length < 2 || !ALLOWED_MEDIA_PREFIXES.has(parts[0])) {
    return null;
  }
  if (!/^[a-zA-Z0-9._/-]+\.(png|jpg|jpeg|webp|gif)$/i.test(trimmed)) {
    return null;
  }
  return trimmed;
}
