export const ALLOWED_MEDIA_PREFIXES = new Set([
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
