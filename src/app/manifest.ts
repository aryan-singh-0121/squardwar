/**
 * File: src/app/manifest.ts
 * Purpose: Next.js special App Router route/metadata handler (manifest.ts).
 * Exports: manifest.
 * Imports: next.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Served directly by Next.js App Router for crawlers, PWA, auth callbacks, or error boundaries.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Squad War — Free Fire Custom Tournaments',
    short_name: 'Squad War',
    description: 'Free Fire Custom Tournaments — Compete. Dominate. Independent Free Fire custom tournament platform.',
    start_url: '/en',
    display: 'standalone',
    background_color: '#08090F',
    theme_color: '#00D2FF',
    orientation: 'any',
    icons: [
      {
        src: '/icons/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'maskable',
      },
      {
        src: '/icons/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
