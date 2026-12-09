import { revalidateTag } from 'next/cache';

export const CACHE_TAGS = {
  tournaments: 'public-tournaments',
  siteSettings: 'site-settings',
} as const;

export function revalidatePublicTag(tag: string) {
  if (process.env.VITEST) return;
  try {
    revalidateTag(tag, 'default');
  } catch {
    // Ignore outside Next.js request context
  }
}
